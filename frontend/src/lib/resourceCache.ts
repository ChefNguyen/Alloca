/**
 * Lightweight in-memory cache with in-flight deduplication for workspace reference data
 * (resources, zones, departments).
 *
 * Goals:
 *  - Instant render when navigating back to a page (no loading flash).
 *  - Deduplicate concurrent identical reads across components.
 *  - Expire entries after 60 seconds and discard reads begun before a write.
 *  - Invalidate after any write (create / update / delete / status-change) or manual Refresh.
 */

const TTL_MS = 60_000; // 60 seconds

interface CacheEntry<T> {
  data: T;
  fetchedAt: number; // Date.now()
}

const store = new Map<string, CacheEntry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();
let generation = 0;

export const resourceCache = {
  get<T>(key: string): T | undefined {
    const entry = store.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.fetchedAt > TTL_MS) {
      store.delete(key);
      return undefined;
    }
    return entry.data as T;
  },

  set<T>(key: string, data: T): void {
    store.set(key, { data, fetchedAt: Date.now() });
  },

  getOrFetch<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) return Promise.resolve(cached);

    const requestGeneration = generation;
    const flightKey = `${requestGeneration}:${key}`;
    const existing = inFlight.get(flightKey);
    if (existing) return existing as Promise<T>;

    const promise = fetcher()
      .then((data) => {
        if (requestGeneration !== generation) {
          return this.getOrFetch(key, fetcher);
        }
        this.set(key, data);
        return data;
      })
      .finally(() => {
        inFlight.delete(flightKey);
      });

    inFlight.set(flightKey, promise);
    return promise;
  },

  get generation(): number {
    return generation;
  },

  /** Call after any write that may change cached directory or reference data. */
  invalidate(): void {
    generation++;
    store.clear();
    inFlight.clear();
  },
};
