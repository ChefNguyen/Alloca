import assert from 'node:assert/strict';
import test from 'node:test';
import { seedSchedule } from './demo-schedule-seed.mjs';

const start = '2027-01-03';
const now = Date.parse('2027-01-02T12:00:00Z');
const userIds = {
  alloca_demo_eng_employee: 'engineering', alloca_demo_ops_employee: 'operations', alloca_demo_ops_manager: 'manager',
};

function fixture({ closed = false, otherCampus = false, failAfter } = {}) {
  const schedules = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
    .map(dayOfWeek => ({ dayOfWeek, startTime: '09:00:00', endTime: closed ? '10:00:00' : '17:00:00' }));
  const resources = [
    ['lotusB', 'Lotus B · Project Room', 'Khu làm việc Lotus'],
    ['lotusC', 'Lotus C · Boardroom', 'Khu làm việc Lotus'],
    ['bambooA', 'Bamboo A · Workshop', 'Khu cộng tác Bamboo'],
  ].map(([id, name, zoneName]) => ({ id, name, type: 'ROOM', status: 'AVAILABLE', schedules,
    zone: { name: zoneName, building: otherCampus ? 'Different campus' : 'Alloca Demo Campus' },
  }));
  const bookings = [];
  const writes = [];
  return {
    writes, bookings,
    run: (mode, overrides = {}) => seedSchedule({
      start, days: 30, mode, now, userIds, ...overrides,
      get: async path => {
        const query = new URLSearchParams(path.split('?')[1]);
        if (path.startsWith('/resources?')) return { page: { last: true }, items: resources.filter(r => r.name === query.get('q')) };
        if (path.startsWith('/resources/')) return resources.find(r => r.id === path.split('/').at(-1));
        if (path.startsWith('/bookings?')) {
          const page = Number(query.get('page'));
          const selected = bookings.filter(booking => booking.resource.id === query.get('resourceId'));
          return { page: { last: (page + 1) * 25 >= selected.length }, items: selected.slice(page * 25, (page + 1) * 25) };
        }
        assert.fail(`Unexpected path ${path}`);
      },
      create: async row => {
        if (writes.length === failAfter) {
          failAfter = undefined;
          throw new Error('Booking API interrupted');
        }
        writes.push(row);
        bookings.push({ resource: { id: row.body.resourceId }, user: { id: userIds[row.owner] },
          status: 'CONFIRMED', ...row.body });
      },
    }),
  };
}

test('previews, applies and verifies the 30-day schedule without repeating bookings', async () => {
  const f = fixture();
  assert.equal((await f.run('plan')).missing, 92);
  assert.equal(f.writes.length, 0);
  const applied = await f.run('apply');
  assert.equal(applied.created, 92);
  assert.equal(applied.coveredDays, 30);
  assert.equal(applied.end, '2027-02-01');
  assert.equal(new Set(f.writes.map(row => row.key)).size, 92);
  assert.ok(f.writes.every(row => row.body.attendees === undefined && row.body.purpose.startsWith('[Demo Schedule 30d] ')));
  assert.ok(f.writes.filter(row => row.room === 'lotusB').every(row => !row.body.startTime.includes('T02:00:00')));
  assert.equal((await f.run('verify')).confirmed, 92);
  assert.equal((await f.run('apply')).created, 0);
});

test('resumes an interrupted batch and leaves manually cancelled reservations cancelled', async () => {
  const f = fixture({ failAfter: 2 });
  await assert.rejects(f.run('apply', { days: 2 }), /interrupted/);
  f.bookings[0].status = 'CANCELLED';
  f.bookings[1].status = 'COMPLETED';
  const result = await f.run('apply', { days: 2 });
  assert.equal(result.created, 4);
  assert.equal(result.cancelled, 1);
  assert.equal(result.completed, 1);
  assert.equal(f.writes.length, 6);
});

test('preflights fixture identity, operating hours, the booking horizon, and conflicts before any writes', async () => {
  const wrong = fixture({ otherCampus: true });
  await assert.rejects(wrong.run('apply'), /Expected one available demo room/);
  assert.equal(wrong.writes.length, 0);

  const closed = fixture({ closed: true });
  await assert.rejects(closed.run('apply'), /outside the room's operating hours/);
  assert.equal(closed.writes.length, 0);

  const early = fixture();
  await assert.rejects(early.run('apply', { now: Date.parse('2027-01-02T00:00:00Z') }), /outside the booking horizon/);
  await assert.rejects(early.run('apply', { start: '2027-02-29' }), /valid --start/);
  await assert.rejects(early.run('apply', { days: 31 }), /--days/);
  assert.equal(early.writes.length, 0);

  const conflict = fixture();
  conflict.bookings.push({ resource: { id: 'lotusB' }, user: { id: 'another-user' }, status: 'CONFIRMED',
    startTime: '2027-01-03T03:30:00Z', endTime: '2027-01-03T04:00:00Z', purpose: 'Existing meeting' });
  await assert.rejects(conflict.run('apply'), /overlaps an existing reservation/);
  assert.equal(conflict.writes.length, 0);
});
