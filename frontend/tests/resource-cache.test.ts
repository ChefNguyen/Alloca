import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resourceCache } from '../src/lib/resourceCache.ts';
import { listResources, updateDepartment, updateZone, deleteZoneFloorMap, updateResourceStatus } from '../src/services/resourceApi.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  resourceCache.invalidate();
});

for (const [name, write] of [
  ['department rename', () => updateDepartment('d', 'New')],
  ['zone rename', () => updateZone('z', { name: 'New', floor: '1', building: 'A' })],
  ['floor map removal', () => deleteZoneFloorMap('z')],
] as const) {
  test(name + ' refreshes embedded resource data immediately', async () => {
    let reads = 0;
    globalThis.fetch = async (_, init) => init?.method
      ? new Response(null, { status: 204 })
      : Response.json({ items: [{ name: ++reads === 1 ? 'before' : 'after' }] });
    await listResources();
    await listResources();
    assert.equal(reads, 1);
    await write();
    assert.equal((await listResources()).items[0].name, 'after');
  });
}

test('an older response cannot repopulate the cache after a successful write', async () => {
  const pending = Promise.withResolvers<Response>();
  globalThis.fetch = async () => pending.promise;
  const before = listResources();
  globalThis.fetch = async () => Response.json({ items: [{ status: 'SUSPENDED' }] });
  await updateResourceStatus('r', 'SUSPENDED');
  await listResources();
  pending.resolve(Response.json({ items: [{ status: 'AVAILABLE' }] }));
  await before;
  assert.equal((await listResources()).items[0].status, 'SUSPENDED');
});

test('live directory reads bypass the shared cache without replacing its contents', async () => {
  let reads = 0;
  globalThis.fetch = async () => Response.json({ items: [{ name: String(++reads) }] });
  assert.equal((await listResources()).items[0].name, '1');
  assert.equal((await listResources({}, 'no-store')).items[0].name, '2');
  assert.equal((await listResources()).items[0].name, '1');
});
