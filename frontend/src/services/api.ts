/**
 * Thin fetch wrapper used by every feature.
 *  - Same-origin requests with the httpOnly session cookie (no token in JS storage).
 *  - CSRF header on writes (required by the backend for cookie sessions).
 *  - GET responses are cached in IndexedDB; when the server is unreachable the cached copy is used.
 *  - Queueable writes (quiz results, game scores, lab results) go to the IndexedDB outbox when
 *    offline and are replayed by `flushOutbox()` with an idempotency key (`client_ref`).
 */
import { cacheGet, cachePut, outboxAdd, outboxAll, outboxDelete } from './offlineStore';

export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
  get isOffline() {
    return this.status === 0;
  }
}

export interface QueuedResult {
  queued: true;
  client_ref: string;
}

let cacheOwner = 'anon';
/** Cached data is partitioned per logged-in user. */
export function setCacheOwner(owner: string) {
  cacheOwner = owner;
}

const listeners = new Set<() => void>();
export function onOutboxChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

export function newClientRef(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID().replace(/-/g, '');
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function messageFrom(detail: unknown, status: number): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length && typeof detail[0] === 'object') {
    const first = detail[0] as { msg?: string; loc?: unknown[] };
    return `${first.loc?.slice(-1)[0] ?? ''}: ${first.msg ?? 'invalid'}`;
  }
  return `HTTP ${status}`;
}

async function rawRequest<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError(0, 'offline');
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  if (!res.ok) {
    // proxy errors while the backend is down look like 502/503/504 -> treat as offline
    if ([502, 503, 504].includes(res.status)) throw new ApiError(0, 'offline');
    const detail = (data as { detail?: unknown })?.detail ?? data;
    throw new ApiError(res.status, messageFrom(detail, res.status), detail);
  }
  return data as T;
}

export interface GetResult<T> {
  data: T;
  fromCache: boolean;
  savedAt?: number;
}

export async function apiGet<T>(path: string, opts: { cache?: boolean } = {}): Promise<GetResult<T>> {
  const useCache = opts.cache !== false;
  const key = `${cacheOwner}:${path}`;
  try {
    const data = await rawRequest<T>(path, { method: 'GET', headers: { Accept: 'application/json' } });
    if (useCache) void cachePut(key, data);
    return { data, fromCache: false };
  } catch (err) {
    if (err instanceof ApiError && err.isOffline && useCache) {
      const cached = await cacheGet<T>(key);
      if (cached) return { data: cached.data, fromCache: true, savedAt: cached.savedAt };
    }
    throw err;
  }
}

function writeInit(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-PalMind-Client': 'web' },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

export function apiSend<T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<T> {
  return rawRequest<T>(path, writeInit(method, body));
}

/**
 * POST that survives being offline: the body gets a `client_ref` so the server can
 * de-duplicate retries. Returns the server response, or `{queued: true}` if stored for later.
 */
export async function apiPostQueueable<T>(path: string, body: Record<string, unknown>, label: string): Promise<T | QueuedResult> {
  const payload = { ...body, client_ref: (body.client_ref as string) ?? newClientRef() };
  try {
    return await rawRequest<T>(path, writeInit('POST', payload));
  } catch (err) {
    if (err instanceof ApiError && err.isOffline) {
      await outboxAdd({ path, method: 'POST', body: payload, createdAt: Date.now(), owner: cacheOwner, label });
      notify();
      return { queued: true, client_ref: payload.client_ref };
    }
    throw err;
  }
}

export function isQueued(x: unknown): x is QueuedResult {
  return typeof x === 'object' && x !== null && (x as QueuedResult).queued === true;
}

let flushing = false;
/** Replay queued writes (oldest first). Returns how many were delivered. */
export async function flushOutbox(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    const items = (await outboxAll()).filter((i) => i.owner === cacheOwner).sort((a, b) => a.createdAt - b.createdAt);
    for (const item of items) {
      try {
        await rawRequest(item.path, writeInit(item.method, item.body));
        await outboxDelete(item.id!);
        sent++;
      } catch (err) {
        if (err instanceof ApiError && err.isOffline) break; // still offline - try later
        if (err instanceof ApiError && err.status === 401) break; // wait for login
        await outboxDelete(item.id!); // permanently rejected (validation) - drop it
      }
    }
  } finally {
    flushing = false;
    if (sent) notify();
  }
  return sent;
}

export async function pendingCount(): Promise<number> {
  return (await outboxAll()).filter((i) => i.owner === cacheOwner).length;
}

export async function checkServer(): Promise<boolean> {
  try {
    await rawRequest('/api/health', { method: 'GET' });
    return true;
  } catch {
    return false;
  }
}
