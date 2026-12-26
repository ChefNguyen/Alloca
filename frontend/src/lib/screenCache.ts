import { getSessionVersion } from './authStorage';

const DEFAULT_TTL_MS = 60_000;

interface ScreenCacheEntry<T> {
  data: T;
  fetchedAt: number;
}

let cachedSessionVersion = getSessionVersion();
const store = new Map<string, ScreenCacheEntry<unknown>>();

function syncSession() {
  const current = getSessionVersion();
  if (current !== cachedSessionVersion) {
    cachedSessionVersion = current;
    store.clear();
  }
}

export const screenCache = {
  get<T>(key: string, ttlMs = DEFAULT_TTL_MS): T | undefined {
    syncSession();
    const entry = store.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.fetchedAt > ttlMs) {
      store.delete(key);
      return undefined;
    }
    return entry.data as T;
  },

  set<T>(key: string, data: T): void {
    syncSession();
    store.set(key, { data, fetchedAt: Date.now() });
  },

  invalidatePrefix(prefix: string): void {
    syncSession();
    for (const key of store.keys()) {
      if (key.startsWith(prefix)) {
        store.delete(key);
      }
    }
  },

  clear(): void {
    cachedSessionVersion = getSessionVersion();
    store.clear();
  },
};
