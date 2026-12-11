import { strict as assert } from 'node:assert';
import { test, afterEach } from 'node:test';
import { notificationApi } from '../src/services/notificationApi.ts';
import { saveSession, clearSession } from '../src/lib/authStorage.ts';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; clearSession(); });
test('notification API uses the agreed routes, filters and bearer authorization', async () => {
  saveSession({ accessToken: 'access', user: null });
  const requests: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), init: init ?? {} });
    if (String(input).endsWith('/read-all')) return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ items: [], page: { totalElements: 0 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  await notificationApi.list(1, false, 5);
  await notificationApi.markRead('id');
  await notificationApi.markAllRead();
  await notificationApi.updateSettings(30);
  assert.match(requests[0].url, /page=1.*size=5.*read=false/);
  assert.equal(new Headers(requests[0].init.headers).get('Authorization'), 'Bearer access');
  assert.equal(requests[1].url, '/api/v1/notifications/id/read'); assert.equal(requests[1].init.method, 'PATCH');
  assert.equal(requests[2].url, '/api/v1/notifications/read-all'); assert.equal(requests[2].init.method, 'PATCH');
  assert.equal(requests[3].url, '/api/v1/system/settings'); assert.equal(requests[3].init.body, '{"reminderMinutesBefore":30}');
});
