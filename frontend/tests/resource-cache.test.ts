import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resourceCache } from '../src/lib/resourceCache.ts';
import { listResources, listZones, listDepartments, createZone, createDepartment, updateDepartment, updateZone, deleteZoneFloorMap, updateResourceStatus } from '../src/services/resourceApi.ts';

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

test('deduplicates concurrent reads and caches zones and departments until mutated', async () => {
  let zoneReads = 0;
  let deptReads = 0;
  globalThis.fetch = async (url, init) => {
    const path = String(url);
    if (init?.method) return Response.json({ id: 'new', name: 'Created' });
    if (path.includes('/zones')) return Response.json([{ id: 'z', name: `Zone ${++zoneReads}` }]);
    if (path.includes('/departments')) return Response.json([{ id: 'd', name: `Dept ${++deptReads}` }]);
    return Response.json({ items: [] });
  };
  const [z1, z2] = await Promise.all([listZones(), listZones()]);
  assert.equal(zoneReads, 1);
  assert.equal(z1[0].name, 'Zone 1');
  assert.equal(z2[0].name, 'Zone 1');

  const [d1, d2] = await Promise.all([listDepartments(), listDepartments()]);
  assert.equal(deptReads, 1);
  assert.equal(d1[0].name, 'Dept 1');
  assert.equal(d2[0].name, 'Dept 1');

  await createZone({ name: 'B', floor: '2', building: 'Tower' });
  assert.equal((await listZones())[0].name, 'Zone 2');

  await createDepartment('Operations');
  assert.equal((await listDepartments())[0].name, 'Dept 2');
});
