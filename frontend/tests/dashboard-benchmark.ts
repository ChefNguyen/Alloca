import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { login } from '../src/services/authApi.ts';
import { getBookingStatusCounts, listBookings } from '../src/services/bookingApi.ts';
import { getCurrentAvailability } from '../src/services/resourceApi.ts';

// Runs only after booking-live-smoke has set up its disposable fixture.
const base = 'http://127.0.0.1:18083';
assert.equal(process.env.ALLOCA_SMOKE_BASE_URL, base);
const accounts = ['booking-smoke-owner', 'booking-smoke-admin', 'smoke-manager', 'smoke-member', 'smoke-other'];

if (isMainThread) {
  // Each worker has its own frontend session, exactly as in separate clients.
  const samples = await Promise.all(accounts.map(username => new Promise<number[]>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: username });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', code => { if (code) reject(new Error('Benchmark worker exited ' + code)); });
  })));
  const times = samples.flat().sort((a, b) => a - b);
  const percentile = (p: number) => times[Math.ceil(p * times.length) - 1].toFixed(1);
  console.log(`PASS: ${accounts.length} users, 60s, ${times.length} reads, p50 ${percentile(.5)} ms, p95 ${percentile(.95)} ms, max ${percentile(1)} ms`);
} else {
  const nativeFetch = globalThis.fetch;
  globalThis.fetch = (path, init = {}) => nativeFetch(new URL(String(path), base), {
    ...init, signal: AbortSignal.timeout(10000),
    headers: { ...Object.fromEntries(new Headers(init.headers)), Origin: 'http://localhost:5173' },
  });
  const session = await login(workerData, 'Only-Smoke-123!');
  assert.equal(session.user?.username, workerData);
  const samples: number[] = [];
  const end = performance.now() + 60_000;
  const measure = async <T>(read: () => Promise<T>) => {
    const start = performance.now();
    const data = await read();
    samples.push(performance.now() - start);
    return data;
  };
  while (performance.now() < end) {
    const [list, totals, availability] = await Promise.all([
      measure(() => listBookings({ size: 10 })),
      measure(() => getBookingStatusCounts({})),
      measure(getCurrentAvailability),
    ]);
    assert.equal(totals.CONFIRMED + totals.COMPLETED + totals.CANCELLED, list.page.totalElements);
    assert.ok(availability.length > 0);
    await pause(500);
  }
  parentPort!.postMessage(samples);
}
