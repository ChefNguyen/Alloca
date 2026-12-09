/**
 * Lightweight in-memory cache for resource list pages.
 *
 * Goals:
 *  - Instant render when navigating back to a page (no loading flash).
 *  - Automatic stale-while-revalidate: cached data is shown immediately,
 *    a background fetch updates it silently within the same render cycle.
 *  - Invalidation after any write (create / update / delete / status-change).
 *
 * This deliberately avoids adding a heavy dependency (React Query / SWR).
 */

const TTL_MS = 60_000; // 60 seconds

interface CacheEntry<T> {
  data: T;
  fetchedAt: number; // Date.now()
}

const store = new Map<string, CacheEntry<unknown>>();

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

  isStale(key: string): boolean {
    const entry = store.get(key);
    if (!entry) return true;
    return Date.now() - entry.fetchedAt > TTL_MS;
  },

  /** Call after any write that may change the resource list. */
  invalidate(): void {
    store.clear();
  },
};
