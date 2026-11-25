import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { I18nProvider, type Lang } from '../i18n/I18nContext';

export function renderWithProviders(ui: ReactElement, { route = '/', lang = 'ar' as Lang } = {}) {
  return render(
    <MemoryRouter initialEntries={[route]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <I18nProvider initial={lang}>{ui}</I18nProvider>
    </MemoryRouter>,
  );
}

type Handler = (url: string, init?: RequestInit) => { status?: number; body?: unknown } | 'network-error';

/** Install a fake `fetch` that routes by URL; returns the mock for call assertions. */
export function mockFetch(handler: Handler) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const r = handler(url, init);
    if (r === 'network-error') throw new TypeError('Failed to fetch');
    const status = r.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(r.body ?? {}), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
