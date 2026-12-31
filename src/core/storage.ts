import { createStore, get, set, del } from 'idb-keyval';

/**
 * Persistent key-value storage on IndexedDB. Falls back to memory when the
 * browser blocks storage (private mode, sandboxed frames), so callers never fail.
 */
const memory = new Map<string, unknown>();
let store: ReturnType<typeof createStore> | null = null;
try {
  store = createStore('skybound', 'state');
} catch {
  store = null;
}

/** Storage must never block start-up, even if the browser never answers. */
const withTimeout = <T>(p: Promise<T>, ms = 1500): Promise<T> =>
  Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('storage timeout')), ms))]);

export const storage = {
  async load<T>(key: string, fallback: T): Promise<T> {
    try {
      if (store) return ((await withTimeout(get<T>(key, store))) ?? fallback) as T;
    } catch { /* fall through to memory */ }
    return (memory.get(key) as T | undefined) ?? fallback;
  },
  async save(key: string, value: unknown): Promise<void> {
    memory.set(key, value);
    try {
      if (store) await set(key, value, store);
    } catch { /* memory copy is enough */ }
  },
  async remove(key: string): Promise<void> {
    memory.delete(key);
    try {
      if (store) await del(key, store);
    } catch { /* nothing to do */ }
  },
};
