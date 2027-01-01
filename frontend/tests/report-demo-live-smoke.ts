import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { ApiError } from '../src/lib/api.ts';
import { businessDate, dateAfter, localBookingInstant } from '../src/lib/bookingTime.ts';
import { collectPages } from '../src/lib/collectPages.ts';
import { analyticsApi } from '../src/services/analyticsApi.ts';
import { login } from '../src/services/authApi.ts';
import {
  cancelBooking, createBooking, generateIdempotencyKey, getAvailability, getBooking, listBookings,
} from '../src/services/bookingApi.ts';
import { notificationApi } from '../src/services/notificationApi.ts';
import { getResource, getZoneMapDailyAvailability, listResources, listZones } from '../src/services/resourceApi.ts';
import type { BookingStatus, NotificationType } from '../src/types/api.ts';

// Run after report-demo-seed.sql. Writes are limited to tagged bookings on a seeded resource.
const origin = 'http://localhost:5173';
const backend = new URL(process.env.ALLOCA_DEMO_BASE_URL || origin);
assert.equal(backend.protocol, 'http:');
assert.ok(['127.0.0.1', 'localhost'].includes(backend.hostname), 'A local development server is required');
const nativeFetch = globalThis.fetch;
globalThis.fetch = (path, init = {}) => {
  const url = new URL(String(path), backend);
  assert.equal(url.origin, backend.origin);
  const headers = new Headers(init.headers);
  headers.set('Origin', origin);
  return nativeFetch(url, { ...init, headers, signal: AbortSignal.timeout(15000) });
};

const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
const demoAccounts = new Map(Array.from(
  readme.matchAll(/\|\s+(ADMIN|MANAGER|EMPLOYEE)\s+\|\s+`(\w+)`\s+\|\s+`([^`]+)`/g),
  ([, role, username, password]) => [username, { role, password }],
));

async function signIn(username: string) {
  const account = demoAccounts.get(username);
  assert.ok(account, 'Development account is documented');
  const session = await login(username, account.password);
  assert.equal(session.user.role, account.role);
  return session.user;
}

const statusIs = (status: number) => (error: unknown) => error instanceof ApiError && error.status === status;
const today = businessDate();
const tomorrow = dateAfter(today, 1);
const roomId = 'bca110ca-0000-4000-8000-000000001001';
const marketingRoomId = 'bca110ca-0000-4000-8000-000000001005';
const fixturePrefix = 'bca110ca-0000-4000-8000-';
const period = { from: dateAfter(today, -7), to: today };
const localMidnight = (date: string) => localBookingInstant(date, '00:00');
const testTitle = 'QA smoke reservation';

async function waitForNotice(id: string, type: NotificationType) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const { items } = await notificationApi.list(0, undefined, 30);
    const notice = items.find(item => item.bookingId === id && item.type === type);
    if (notice) return notice;
    await delay(500);
  }
  assert.fail(`Missing ${type} for smoke reservation`);
}

const employee = await signIn('employee1');
const personal = await collectPages(page => listBookings({ userId: employee.id, page, size: 100 }));
assert.ok(personal.some(item => item.status === 'COMPLETED'));
assert.ok(personal.some(item => item.status === 'CANCELLED'));
assert.ok(personal.some(item => item.status === 'CONFIRMED' && businessDate(new Date(item.startTime)) >= today));
assert.ok(personal.every(item => item.user.id === employee.id));
assert.ok((await notificationApi.list(0, false)).items.length > 0);
await assert.rejects(analyticsApi.getBookingTrends(period), statusIs(403));
await assert.rejects(analyticsApi.getUtilization(period), statusIs(403));
await assert.rejects(analyticsApi.getAlerts(), statusIs(403));
await assert.rejects(notificationApi.getSettings(), statusIs(403));

const room = await getResource(roomId);
assert.equal(room.name, 'Atlas Workshop');
const availability = await getAvailability(roomId, tomorrow);
assert.equal(availability.resourceStatus, 'AVAILABLE');
assert.ok(availability.reservedSlots?.length);
const atlasReservation = (await listBookings({
  resourceId: roomId, userId: employee.id, status: 'COMPLETED', size: 1,
})).items[0];
assert.ok(atlasReservation);
assert.deepEqual((await getBooking(atlasReservation.id)).attendees.sort(), [
  'platform.review@alloca.test', 'project.coordinator@alloca.test',
]);
const slot = availability.availableSlots[0];
assert.ok(slot);

const input = { ...slot, resourceId: roomId, purpose: testTitle };
const key = generateIdempotencyKey();
const self = await createBooking(input, key);
try {
  assert.equal(self.user.id, employee.id);
  assert.equal(self.createdBy.id, employee.id);
  assert.equal(self.status, 'CONFIRMED');
  assert.equal((await createBooking(input, key)).id, self.id);
  await assert.rejects(createBooking(input), statusIs(409));
  assert.equal((await getBooking(self.id)).statusHistory[0].newStatus, 'CONFIRMED');
  const updated = await getAvailability(roomId, tomorrow);
  assert.ok(updated.reservedSlots?.some(item => item.startTime === slot.startTime));
  assert.ok(updated.availableSlots.every(item => item.startTime !== slot.startTime));
  const notice = await waitForNotice(self.id, 'BOOKING_CONFIRMED');
  assert.ok((await notificationApi.markRead(notice.id)).isRead);
} finally {
  await cancelBooking(self.id, 'QA flow complete', generateIdempotencyKey());
}
assert.deepEqual((await getBooking(self.id)).statusHistory.map(event => event.newStatus), ['CONFIRMED', 'CANCELLED']);
assert.ok((await getAvailability(roomId, tomorrow)).availableSlots.some(item => item.startTime === slot.startTime));
await waitForNotice(self.id, 'BOOKING_CANCELLED');
console.log('PASS employee: Schedule -> booking -> personal history -> notification -> cancellation; Analytics denied');

const otherEmployee = await signIn('employee2');
await assert.rejects(getBooking(self.id), statusIs(403));

const manager = await signIn('manager1');
const department = manager.department?.id;
assert.ok(department && otherEmployee.department && department !== otherEmployee.department.id);
assert.equal((await analyticsApi.getAlerts()).items.filter(item => item.status === 'OPEN').length, 1);
const scoped = await analyticsApi.getUtilization(period);
assert.ok(scoped.metrics.length > 0);
assert.ok(scoped.metrics.every(metric => metric.resource.department?.id === department));
await assert.rejects(analyticsApi.getUtilization({ ...period, departmentId: otherEmployee.department.id }), statusIs(403));
await assert.rejects(createBooking({ ...input, userId: otherEmployee.id }), statusIs(403));

const delegated = await createBooking({ ...input, userId: employee.id }, generateIdempotencyKey());
try {
  assert.equal(delegated.createdBy.id, manager.id);
  assert.equal(delegated.user.id, employee.id);
  assert.ok((await listBookings({ resourceId: roomId, status: 'CONFIRMED', userId: employee.id, size: 100 }))
    .items.some(item => item.id === delegated.id));
  await signIn('employee1');
  assert.equal((await getBooking(delegated.id)).createdBy.id, manager.id);
  await waitForNotice(delegated.id, 'BOOKING_CONFIRMED');
} finally {
  await signIn('manager1');
  await cancelBooking(delegated.id, 'QA flow complete', generateIdempotencyKey());
}
console.log('PASS manager: same-department delegation, employee visibility, own-department reports, cross-department denial');

const admin = await signIn('admin');
const [catalog, zones] = await Promise.all([listResources({ size: 100 }), listZones()]);
const demoResources = catalog.items.filter(item => item.id.startsWith(fixturePrefix));
assert.equal(demoResources.length, 22);
assert.ok(demoResources.every(item => item.description && item.capacity > 0 && item.department && item.utilizationThreshold != null));
assert.equal(zones.filter(item => item.id.startsWith(fixturePrefix)).length, 4);
const studio = zones.find(zone => zone.name === 'Studio Wing' && zone.id.startsWith(fixturePrefix));
assert.ok(studio);
assert.equal(studio.floorMapUrl, '/demo-maps/studio-wing.png');
assert.equal(studio.floorMapWidth, 960);
assert.equal(studio.floorMapHeight, 590);
const map = await getZoneMapDailyAvailability(studio.id, tomorrow);
assert.equal(map.markers.length, 4);
for (const [offset, expected] of [[1, 'PARTIALLY_AVAILABLE'], [2, 'UNAVAILABLE'], [3, 'AVAILABLE']] as const) {
  assert.equal(map.markers.find(marker => marker.resourceId === `${fixturePrefix}00000000100${offset}`)?.availability, expected);
}
console.log('PASS Studio Wing: mapped rooms show available, partly booked, and fully booked states');
assert.ok((await notificationApi.getSettings()).reminderMinutesBefore > 0);
assert.ok((await analyticsApi.getAlerts()).items.filter(item => item.status === 'OPEN').length >= 3);
assert.ok((await listBookings({ userId: admin.id, size: 1 })).page.totalElements > 0);
const marketingSlot = (await getAvailability(marketingRoomId, tomorrow)).availableSlots[0];
assert.ok(marketingSlot);
const crossDepartment = await createBooking({
  ...marketingSlot, userId: otherEmployee.id, resourceId: marketingRoomId, purpose: testTitle,
}, generateIdempotencyKey());
try {
  assert.equal(crossDepartment.createdBy.id, admin.id);
  assert.equal(crossDepartment.user.id, otherEmployee.id);
  assert.equal((await getBooking(crossDepartment.id)).resource.department?.id, otherEmployee.department.id);
} finally {
  await cancelBooking(crossDepartment.id, 'QA flow complete', generateIdempotencyKey());
}
console.log('PASS admin: four location groups, catalog administration access, cross-department booking and cancellation');

const to = localMidnight(today);
const history = await collectPages(page => listBookings({
  from: localMidnight(dateAfter(today, -90)), to, page, size: 100,
}));
const statuses = ['CONFIRMED', 'COMPLETED', 'CANCELLED'] satisfies BookingStatus[];
const starts = history.map(booking => ({ booking, start: Date.parse(booking.startTime), end: Date.parse(booking.endTime),
  date: businessDate(new Date(booking.startTime)) }));

for (const days of [7, 30, 90]) {
  const query = { from: dateAfter(today, -days), to: today };
  const [trend, utilization, csv] = await Promise.all([
    analyticsApi.getBookingTrends(query), analyticsApi.getUtilization(query), analyticsApi.exportUtilizationCsv(query),
  ]);
  assert.equal(trend.points.length, days);
  assert.ok(utilization.metrics.length > scoped.metrics.length);
  const resourceIds = new Set(utilization.metrics.map(item => item.resource.id));
  const selected = starts.filter(item => resourceIds.has(item.booking.resource.id));
  const relevant = selected.filter(item => item.date >= query.from && item.date < query.to);
  let total = 0;
  for (const point of trend.points) {
    const counts = statuses.map(status => relevant.filter(item => item.date === point.date && item.booking.status === status).length);
    assert.deepEqual([point.confirmedCount, point.completedCount, point.cancelledCount], counts);
    total += counts.reduce((sum, count) => sum + count, 0);
  }
  assert.ok(total > 0);
  const csvRows = (await csv.blob.text()).trimEnd().split(/\r?\n/).slice(1);
  assert.equal(csvRows.length, utilization.metrics.length);
  const startAt = Date.parse(localMidnight(query.from));
  const endAt = Date.parse(to);
  for (const metric of utilization.metrics) {
    const expectedMinutes = selected.filter(item =>
      item.booking.resource.id === metric.resource.id && item.booking.status !== 'CANCELLED',
    ).reduce((minutes, item) =>
      minutes + Math.max(0, Math.floor((Math.min(item.end, endAt) - Math.max(item.start, startAt)) / 60000)), 0);
    assert.equal(metric.scheduledMinutes, expectedMinutes);
    const row = csvRows.find(line => line.startsWith(`${query.from},${query.to},Asia/Ho_Chi_Minh,${metric.resource.id},`));
    assert.ok(row);
    assert.equal(Number(row.split(',').at(-3)), expectedMinutes);
  }
  console.log(`PASS Analytics ${days} days: ${total} bookings; ${utilization.metrics.reduce((sum, item) =>
    sum + item.scheduledMinutes, 0)} booked minutes; ${csvRows.length} CSV rows`);
}
