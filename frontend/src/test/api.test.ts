/** API integration layer: caching, offline fallback, outbox queue and replay. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiGet, apiPostQueueable, apiSend, flushOutbox, isQueued, pendingCount, setCacheOwner } from '../services/api';
import { mockFetch } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('api layer', () => {
  it('GET caches data and serves it when the server is unreachable', async () => {
    setCacheOwner('u-cache');
    mockFetch(() => ({ body: [{ id: 1, name_ar: 'الرياضيات' }] }));
    const online = await apiGet<{ id: number }[]>('/api/subjects');
    expect(online.fromCache).toBe(false);

    mockFetch(() => 'network-error');
    const offline = await apiGet<{ id: number }[]>('/api/subjects');
    expect(offline.fromCache).toBe(true);
    expect(offline.data[0].id).toBe(1);
  });

  it('cache is partitioned per user', async () => {
    setCacheOwner('u-other');
    mockFetch(() => 'network-error');
    await expect(apiGet('/api/subjects')).rejects.toMatchObject({ status: 0 });
  });

  it('writes send the CSRF header and surface server validation errors', async () => {
    const f = mockFetch(() => ({ status: 422, body: { detail: [{ loc: ['body', 'rating'], msg: 'too big' }] } }));
    await expect(apiSend('/api/feedback', 'POST', { rating: 9 })).rejects.toBeInstanceOf(ApiError);
    const init = f.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['X-PalMind-Client']).toBe('web');
    await expect(apiSend('/api/feedback', 'POST', {})).rejects.toThrow('rating: too big');
  });

  it('queues results offline and replays them with the same idempotency key', async () => {
    setCacheOwner('u-queue');
    mockFetch(() => 'network-error');
    const r = await apiPostQueueable('/api/assessments/submit', { activity_id: 3, answers: [] }, 'quiz');
    expect(isQueued(r)).toBe(true);
    expect(await pendingCount()).toBe(1);

    const sent: unknown[] = [];
    mockFetch((url, init) => {
      sent.push({ url, body: JSON.parse(String(init?.body)) });
      return { body: { result_id: 1 } };
    });
    expect(await flushOutbox()).toBe(1);
    expect(await pendingCount()).toBe(0);
    expect(sent[0]).toMatchObject({ url: '/api/assessments/submit', body: { activity_id: 3, client_ref: (r as { client_ref: string }).client_ref } });
  });

  it('treats proxy 502 as offline', async () => {
    mockFetch(() => ({ status: 502 }));
    await expect(apiSend('/api/x', 'POST')).rejects.toMatchObject({ isOffline: true });
  });
});
