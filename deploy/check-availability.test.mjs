import assert from 'node:assert/strict';
import test from 'node:test';
import { checkAvailability } from './check-availability.mjs';

const ok = url => url.endsWith('/')
  ? new Response('<div id="root"></div>', { headers: { 'Content-Type': 'text/html' } })
  : Response.json({ code: 'AUTH_TOKEN_INVALID', path: '/api/v1/resources' }, { status: 401 });
const immediate = async () => {};

test('checks both routes and retries only the transient outage', async () => {
  let calls = 0;
  let api = 0;
  const results = await checkAvailability(url => {
    calls++;
    if (url.endsWith('/') && calls === 1) throw Error('offline');
    if (!url.endsWith('/')) api++;
    return ok(url);
  }, immediate);
  assert.equal(results.length, 2);
  assert.equal(calls, 3);
  assert.equal(api, 1);
});

test('rejects SPA fallback on the API and unrelated HTML on the homepage', async () => {
  await assert.rejects(checkAvailability(() => ok('/'), immediate), /resources.*200/);
  await assert.rejects(checkAvailability(url => url.endsWith('/') ? new Response('maintenance') : ok(url), immediate), /\/ failed/);
  await assert.rejects(checkAvailability(url => url.endsWith('/') ? ok(url) : Response.json({}, { status: 401 }), immediate), /resources.*401/);
});

test('reports both timeouts after bounded retries', async () => {
  let calls = 0;
  const keepAlive = setTimeout(() => {}, 2000);
  try {
    await assert.rejects(checkAvailability((_, { signal }) => new Promise((_, reject) => {
      calls++;
      signal.addEventListener('abort', () => reject(signal.reason));
    }), immediate, 5), /\/ failed after 3 attempts.*\n\/api.*failed after 3 attempts/);
    assert.equal(calls, 6);
  } finally { clearTimeout(keepAlive); }
});
