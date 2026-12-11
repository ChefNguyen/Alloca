import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkZoneMapIntervalAvailability,
  getZoneMapDailyAvailability,
  updateResource,
  uploadZoneFloorMap,
} from '../src/services/resourceApi.ts';
import { clearSession, saveSession } from '../src/lib/authStorage.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  clearSession();
});

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

test('uploadZoneFloorMap sends multipart FormData without forcing application/json header', async () => {
  saveSession({ accessToken: 'admin-token', user: null });
  let capturedMethod = '';
  let capturedUrl = '';
  let capturedContentType: string | null = null;
  let capturedIsFormData = false;

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedMethod = init?.method ?? 'GET';
    capturedContentType = new Headers(init?.headers).get('Content-Type');
    capturedIsFormData = init?.body instanceof FormData;
    return json({ id: 'z1', name: 'West', floor: '3', building: 'A', floorMapUrl: '/img.png', floorMapWidth: 1000, floorMapHeight: 600 });
  };

  const file = new File([new Uint8Array([137, 80, 78, 71])], 'map.png', { type: 'image/png' });
  const zone = await uploadZoneFloorMap('z1', file);

  assert.equal(capturedMethod, 'PUT');
  assert.equal(capturedUrl, '/api/v1/zones/z1/floor-map');
  assert.equal(capturedContentType, null);
  assert.equal(capturedIsFormData, true);
  assert.equal(zone.floorMapWidth, 1000);
});

test('updateResource sends pixel mapPosition payload cleanly', async () => {
  saveSession({ accessToken: 'admin-token', user: null });
  let sentBody = '';

  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/v1/resources/r1');
    assert.equal(init?.method, 'PATCH');
    sentBody = String(init?.body ?? '');
    return json({ id: 'r1', mapPosition: { x: 10, y: 20, width: 120, height: 80 } });
  };

  await updateResource('r1', { mapPosition: { x: 10, y: 20, width: 120, height: 80 } });
  assert.deepEqual(JSON.parse(sentBody), { mapPosition: { x: 10, y: 20, width: 120, height: 80 } });
});

test('getZoneMapDailyAvailability and checkZoneMapIntervalAvailability format queries cleanly', async () => {
  saveSession({ accessToken: 'emp-token', user: null });
  const urls: string[] = [];

  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return json({ zoneId: 'z1', timezone: 'Asia/Ho_Chi_Minh', markers: [] });
  };

  await getZoneMapDailyAvailability('z1', '2026-12-03');
  await checkZoneMapIntervalAvailability('z1', '2026-12-03T02:00:00.000Z', '2026-12-03T03:00:00.000Z');

  assert.equal(urls[0], '/api/v1/zones/z1/map-availability?date=2026-12-03');
  assert.equal(
    urls[1],
    '/api/v1/zones/z1/map-availability/check?startTime=2026-12-03T02%3A00%3A00.000Z&endTime=2026-12-03T03%3A00%3A00.000Z',
  );
});
