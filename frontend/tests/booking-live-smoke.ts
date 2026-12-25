import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { apiRequest, apiRequestRaw, ApiError } from '../src/lib/api.ts';
import { analyticsApi } from '../src/services/analyticsApi.ts';
import {
  checkZoneMapIntervalAvailability, getCurrentAvailability, createDepartment, createResource, createZone, deleteResource,
  deleteZoneFloorMap, getResource, getSchedules, getZoneMapDailyAvailability, listResources,
  replaceSchedules, updateDepartment, updateResource, updateResourceStatus, updateZone, uploadZoneFloorMap,
} from '../src/services/resourceApi.ts';
import type { DayOfWeek } from '../src/types/api.ts';
import { login } from '../src/services/authApi.ts';
import { loadSession } from '../src/lib/authStorage.ts';
import { businessDate, dateAfter } from '../src/lib/bookingTime.ts';
import { createBooking, generateIdempotencyKey, getBookingStatusCounts, listBookings, getBooking, getBookingHistory, getAvailability, cancelBooking, searchBookingResources } from '../src/services/bookingApi.ts';
import { notificationApi } from '../src/services/notificationApi.ts';

// Run only through scripts/test-booking-live.ps1, which owns the isolated database/server.
const base = process.env.ALLOCA_SMOKE_BASE_URL;
if (!base || !['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('A loopback test server is required.');
const nativeFetch = globalThis.fetch;
globalThis.fetch = (path, init = {}) => nativeFetch(new URL(String(path), base), {
  ...init, headers: { ...Object.fromEntries(new Headers(init.headers)), Origin: 'http://localhost:5173' },
});

await login('booking-smoke-owner', 'Only-Smoke-123!');
const ownerId = loadSession()?.user?.id;
assert.equal(ownerId, '00000000-0000-0000-0000-000000000101');
const checkHealth = async () => {
  const result = await apiRequest<{ status: string }>('/actuator/health');
  assert.equal(result.status, 'UP');
};
await checkHealth();
const resources = await searchBookingResources('Live smoke');
assert.equal(resources.items.length, 1);
const resourceId = resources.items[0].id;
const free = await getAvailability(resourceId, dateAfter(businessDate(), 1));
assert.ok(free.availableSlots.length > 0);
const slot = free.availableSlots[0];
const createKey = generateIdempotencyKey();
const saved = await createBooking({ resourceId, startTime: slot.startTime, endTime: slot.endTime, purpose: 'Live frontend API smoke' }, createKey);
assert.equal(saved.status, 'CONFIRMED');
assert.equal(saved.user.id, ownerId);
assert.equal(saved.createdBy.id, ownerId);
// Live HTTP Idempotency-Key replay + mismatch (422) verification
const replayRes = await apiRequestRaw('/api/v1/bookings', {
  method: 'POST',
  headers: { 'Idempotency-Key': createKey },
  body: JSON.stringify({ resourceId, userId: ownerId, startTime: slot.startTime, endTime: slot.endTime, purpose: '  Live frontend API smoke  ' }),
});
assert.equal(replayRes.status, 201);
assert.equal(replayRes.headers.get('Idempotency-Replayed'), 'true');
assert.equal(replayRes.headers.get('Location'), `/api/v1/bookings/${saved.id}`);
const replayedBody = (await replayRes.json()) as { id: string; status: string };
assert.equal(replayedBody.id, saved.id);
assert.equal(replayedBody.status, 'CONFIRMED');
await assert.rejects(
  createBooking({ resourceId, startTime: slot.startTime, endTime: slot.endTime, purpose: 'Different payload' }, createKey),
  (error: unknown) => error instanceof ApiError && error.status === 422 && error.code === 'IDEMPOTENCY_KEY_REUSED',
);
const confirmation = await notificationApi.list(0, false);
assert.equal(confirmation.page.totalElements, 1);
assert.equal(confirmation.items[0].type, 'BOOKING_CONFIRMED');
assert.equal((await notificationApi.markRead(confirmation.items[0].id)).isRead, true);
assert.equal((await notificationApi.list(0, false)).page.totalElements, 0);
await assert.rejects(notificationApi.getSettings(), (error: any) => error.status === 403);
const listed = await listBookings({ userId: ownerId, size: 10 });
assert.equal(listed.page.totalElements, 1);
assert.equal(listed.items[0].id, saved.id);
assert.deepEqual(await getBookingStatusCounts({ userId: ownerId }), { CONFIRMED: 1, COMPLETED: 0, CANCELLED: 0 });
const details = await getBooking(saved.id);
assert.equal(details.statusHistory.length, 1);
assert.equal(details.statusHistory[0].newStatus, 'CONFIRMED');
const cancelKey = generateIdempotencyKey();
await cancelBooking(saved.id, 'Live smoke finished', cancelKey);
const cancelReplayRes = await apiRequestRaw(`/api/v1/bookings/${saved.id}/cancel`, {
  method: 'POST',
  headers: { 'Idempotency-Key': cancelKey },
  body: JSON.stringify({ reason: '  Live smoke finished  ' }),
});
assert.equal(cancelReplayRes.status, 204);
assert.equal(cancelReplayRes.headers.get('Idempotency-Replayed'), 'true');
assert.equal((await getBooking(saved.id)).status, 'CANCELLED');
assert.deepEqual(await getBookingStatusCounts({ userId: ownerId }), { CONFIRMED: 0, COMPLETED: 0, CANCELLED: 1 });
const history = await getBookingHistory(saved.id);
assert.equal(history.length, 2);
assert.equal(history[1].newStatus, 'CANCELLED');
assert.equal(history[1].reason, 'Live smoke finished');
const cancelled = await listBookings({ userId: ownerId, status: 'CANCELLED' });
assert.equal(cancelled.page.totalElements, 1);
const availableAgain = await getAvailability(resourceId, free.date);
assert.ok(availableAgain.availableSlots.some(value => value.startTime === slot.startTime));
const cancellation = await notificationApi.list(0, false);
assert.equal(cancellation.page.totalElements, 1);
assert.equal(cancellation.items[0].type, 'BOOKING_CANCELLED');
assert.match(cancellation.items[0].message, /Live smoke finished/);
await notificationApi.markAllRead();
assert.equal((await notificationApi.list(0, false)).page.totalElements, 0);
await login('booking-smoke-admin', 'Only-Smoke-123!');
assert.equal((await notificationApi.getSettings()).reminderMinutesBefore, 15);
assert.equal((await notificationApi.updateSettings(30)).reminderMinutesBefore, 30);
assert.equal((await notificationApi.getSettings()).reminderMinutesBefore, 30);
console.log('PASS: frontend modules -> isolated HTTP/JWT/PostgreSQL: booking, notifications, read/read-all, settings and scope.');

const statusIs = (status: number) => (error: unknown) => error instanceof ApiError && error.status === status;
const spec = await apiRequest<{
  paths: Record<string, Record<string, { tags: string[]; summary: string }>>;
}>('/v3/api-docs');
for (const [path, method] of [
  ['/api/v1/notifications', 'get'], ['/api/v1/notifications/{notificationId}/read', 'patch'],
  ['/api/v1/notifications/read-all', 'patch'], ['/api/v1/system/settings', 'get'], ['/api/v1/system/settings', 'patch'],
]) {
  const operation = spec.paths[path][method];
  assert.ok(operation.tags.includes('Notifications') && operation.summary.trim(), method + ' ' + path);
}
console.log('PASS: OpenAPI tags and summaries for all five notification/settings endpoints.');
await assert.rejects(notificationApi.updateSettings(1440.9), statusIs(400));
assert.equal((await notificationApi.getSettings()).reminderMinutesBefore, 30);
await assert.rejects(analyticsApi.getAlerts({ page: -1 }), statusIs(400));
await assert.rejects(analyticsApi.getAlerts({ size: 101 }), statusIs(400));

const dept = await createDepartment('Engineering');
const other = await createDepartment('Finance');
const createAccount = (username: string, role: string, departmentId: string) =>
  apiRequest<{ id: string }>('/api/v1/users', { method: 'POST', body: JSON.stringify({
    username, role, departmentId, email: username + '@example.invalid', fullName: username, password: 'Only-Smoke-123!',
  }) });
const manager = await createAccount('smoke-manager', 'MANAGER', dept.id);
const employee = await createAccount('smoke-member', 'EMPLOYEE', dept.id);
const outsider = await createAccount('smoke-other', 'EMPLOYEE', other.id);
const zone = await createZone({ name: 'Lab', floor: '2', building: 'Test' });
const room = await createResource({
  name: 'Concurrency Lab', type: 'ROOM', status: 'AVAILABLE', capacity: 5, zoneId: zone.id,
  departmentId: dept.id, description: null, utilizationThreshold: 33.33,
});
const tomorrow = free.date;
const dayOfWeek = new Date(tomorrow + 'T12:00:00Z')
  .toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toUpperCase() as DayOfWeek;
await replaceSchedules(room.id, [{ dayOfWeek, startTime: '08:00', endTime: '10:00' }]);
const page = () => listResources({ zoneId: zone.id });
assert.equal((await page()).items[0].zone?.name, 'Lab');
await updateZone(zone.id, { name: 'East', floor: '2', building: 'Test' });
assert.equal((await page()).items[0].zone?.name, 'East');
await updateDepartment(dept.id, 'Design');
assert.equal((await page()).items[0].department?.name, 'Design');
const png = await readFile(new URL('../../backend/scripts/rds-demo-maps/bamboo.png', import.meta.url));
const map = await uploadZoneFloorMap(zone.id, new File([png], 'map.png', { type: 'image/png' }));
assert.ok(map.floorMapUrl);
await assert.rejects(updateResource(room.id, { mapPosition: { x: 2147483647, y: 0, width: 1, height: 1 } }), statusIs(400));
await updateResource(room.id, { mapPosition: { x: 5, y: 10, width: 20, height: 20 } });
const marker = async () => (await getZoneMapDailyAvailability(zone.id, tomorrow)).markers[0];
assert.equal((await marker()).availability, 'AVAILABLE');
assert.equal((await page()).items[0].mapPosition?.x, 5);
const slots = (await getAvailability(room.id, tomorrow)).availableSlots;
assert.equal(slots.length, 4);
const input = { resourceId: room.id, ...slots[0] };
const report = { resourceId: room.id, departmentId: dept.id, from: tomorrow, to: dateAfter(tomorrow, 1) };

await login('smoke-manager', 'Only-Smoke-123!');
await assert.rejects(createBooking({ ...input, userId: outsider.id }), statusIs(403));
await assert.rejects(analyticsApi.getUtilization({ ...report, departmentId: other.id }), statusIs(403));
const attempts = await Promise.allSettled(Array.from({ length: 20 }, () => createBooking({ ...input, userId: employee.id })));
const winners = attempts.filter(result => result.status === 'fulfilled');
assert.equal(winners.length, 1);
assert.equal(attempts.filter(result => result.status === 'rejected' && statusIs(409)(result.reason)).length, 19);
const winner = winners[0].value;
assert.equal(winner.createdBy.id, manager.id);
assert.equal(winner.user.id, employee.id);
assert.equal((await listBookings({ resourceId: room.id })).page.totalElements, 1);
assert.equal((await notificationApi.list(0)).page.totalElements, 1);
assert.equal((await marker()).availability, 'PARTIALLY_AVAILABLE');
assert.equal((await checkZoneMapIntervalAvailability(zone.id, input.startTime, input.endTime)).markers[0].available, false);
assert.equal((await checkZoneMapIntervalAvailability(zone.id, slots[1].startTime, slots[1].endTime)).markers[0].available, true);
assert.equal((await analyticsApi.getUtilization(report)).metrics[0].utilizationPercent, 25);
console.log('PASS: 20 concurrent HTTP requests -> one booking, 19 conflicts, one manager notification.');

await login('smoke-other', 'Only-Smoke-123!');
await assert.rejects(getBooking(winner.id), statusIs(403));
await assert.rejects(cancelBooking(winner.id), statusIs(403));
assert.equal((await listBookings({ resourceId: room.id })).page.totalElements, 0);
await login('smoke-member', 'Only-Smoke-123!');
assert.equal((await notificationApi.list(0)).page.totalElements, 1);
assert.equal((await getBooking(winner.id)).status, 'CONFIRMED');
await assert.rejects(analyticsApi.getUtilization(report), statusIs(403));

await login('booking-smoke-admin', 'Only-Smoke-123!');
await assert.rejects(replaceSchedules(room.id, [{ dayOfWeek, startTime: '09:00', endTime: '10:00' }]), statusIs(409));
assert.equal((await getSchedules(room.id))[0].startTime, '08:00:00');
const mismatch = { ...report, departmentId: other.id };
assert.equal((await analyticsApi.getUtilization(mismatch)).metrics.length, 0);
assert.equal((await analyticsApi.getBookingTrends(mismatch)).points[0].confirmedCount, 0);
assert.equal((await analyticsApi.getBookingTrends(report)).points[0].confirmedCount, 1);
assert.doesNotMatch(await (await analyticsApi.exportUtilizationCsv(mismatch)).blob.text(), /Concurrency Lab/);
assert.match(await (await analyticsApi.exportUtilizationCsv(report)).blob.text(), /Concurrency Lab/);
await updateResourceStatus(room.id, 'SUSPENDED');
assert.equal((await getCurrentAvailability()).find(item => item.resourceId === room.id)?.state, 'SUSPENDED');
assert.equal((await marker()).availability, 'UNAVAILABLE_SUSPENDED');
await assert.rejects(deleteResource(room.id), statusIs(409));
await cancelBooking(winner.id, 'End of test');
assert.equal((await analyticsApi.getUtilization(report)).metrics[0].scheduledMinutes, 0);
await page();
await deleteZoneFloorMap(zone.id);
assert.equal((await page()).items[0].mapPosition, null);
await deleteResource(room.id);
await assert.rejects(getResource(room.id), statusIs(404));
assert.ok(!(await getCurrentAvailability()).some(item => item.resourceId === room.id));
await checkHealth();
assert.equal((await getBookingHistory(winner.id)).length, 2);
console.log('PASS: department scope, schedules, map, reports/CSV, suspension, cancellation and soft deletion.');
