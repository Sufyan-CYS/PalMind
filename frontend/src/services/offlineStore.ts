/**
 * IndexedDB persistence for offline-first behaviour.
 *  - `cache`  : last successful GET responses (per user), so pages still open offline.
 *  - `outbox` : POST requests made while the server was unreachable, replayed later in order.
 * Data survives closing the browser. This is a client-side cache/queue only - the system of
 * record is always the SQLite database behind the FastAPI server.
 */
const DB_NAME = 'palmind';
const DB_VERSION = 1;

export interface OutboxItem {
  id?: number;
  path: string;
  method: string;
  body: unknown;
  createdAt: number;
  owner: string;
  label: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export async function cachePut(key: string, data: unknown): Promise<void> {
  try {
    await run('cache', 'readwrite', (s) => s.put({ key, data, savedAt: Date.now() }));
  } catch {
    /* caching is best-effort */
  }
}

export async function cacheGet<T>(key: string): Promise<{ data: T; savedAt: number } | null> {
  try {
    const row = await run<{ data: T; savedAt: number } | undefined>('cache', 'readonly', (s) => s.get(key));
    return row ?? null;
  } catch {
    return null;
  }
}

export async function cacheClear(): Promise<void> {
  try {
    await run('cache', 'readwrite', (s) => s.clear());
  } catch {
    /* ignore */
  }
}

export async function outboxAdd(item: Omit<OutboxItem, 'id'>): Promise<number> {
  return run<IDBValidKey>('outbox', 'readwrite', (s) => s.add(item)) as Promise<number>;
}

export async function outboxAll(): Promise<OutboxItem[]> {
  try {
    return await run<OutboxItem[]>('outbox', 'readonly', (s) => s.getAll());
  } catch {
    return [];
  }
}

export async function outboxDelete(id: number): Promise<void> {
  await run('outbox', 'readwrite', (s) => s.delete(id));
}
