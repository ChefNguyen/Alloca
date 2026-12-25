import test from 'node:test';
import assert from 'node:assert/strict';
import { demonstrate } from './demo-booking-proof.mjs';

const body = { resourceId: 'lotus', startTime: '2030-01-01T02:00:00Z', purpose: 'demo' };
function fixture({ double = false, timeout = false, invalid = false } = {}) {
  const keys = new Set(), cancelled = new Set();
  const send = async (path, user, data, key) => {
    if (path.startsWith('/bookings?')) return { status: 200, data: { items: [
      { ...body, id: 'A', resource: { id: 'lotus' } },
      { ...body, id: 'unrelated', resource: { id: 'lotus' }, purpose: 'other' },
    ] } };
    if (path.endsWith('/cancel')) {
      assert.equal(path, '/bookings/' + user + '/cancel');
      const replay = cancelled.has(key);
      cancelled.add(key);
      return { status: 204, replay };
    }
    if (path.endsWith('/history')) return { data: [{ newStatus: 'CONFIRMED' }, { newStatus: 'CANCELLED' }] };
    if (user === 'B' && !double) {
      assert.ok(!keys.has(key));
      return { status: 409, data: { code: 'BOOKING_TIME_CONFLICT' } };
    }
    if (timeout) throw Error('timeout');
    if (data.purpose !== body.purpose) return { status: 422, data: { code: 'IDEMPOTENCY_KEY_REUSED' } };
    const replay = keys.has(key);
    keys.add(key);
    return { status: 201, replay: replay && !invalid, data: { id: user } };
  };
  return { execute: () => demonstrate(['A', 'B'], body, send, () => {}), cancelled };
}

test('one winner, key replay, mismatch and cancellation replay', async () => {
  const f = fixture();
  await f.execute();
  assert.equal(f.cancelled.size, 1);
});
test('cleans up both unexpected winners', async () => {
  const f = fixture({ double: true });
  await assert.rejects(f.execute, /Số yêu cầu/);
  assert.equal(f.cancelled.size, 2);
});
test('a broken replay does not leave a reservation', async () => {
  const f = fixture({ invalid: true });
  await assert.rejects(f.execute, /phát lại/);
  assert.equal(f.cancelled.size, 1);
});
test('recovers only the tagged booking when a response is lost', async () => {
  const f = fixture({ timeout: true });
  await assert.rejects(f.execute, /phản hồi/);
  assert.equal(f.cancelled.size, 1);
});
