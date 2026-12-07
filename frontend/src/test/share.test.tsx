/** «شارك مع الصف»: the desktop app shows a toggle and a QR code with the Wi-Fi address. */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import AdminTools from '../features/admin/AdminTools';
import { mockFetch, renderWithProviders } from './helpers';

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,QR') } }));
afterEach(() => vi.unstubAllGlobals());

function setup(available: boolean) {
  let sharing = false;
  const posts: unknown[] = [];
  mockFetch((url, init) => {
    if (url.endsWith('/api/admin/share') && init?.method === 'POST') {
      const on = JSON.parse(String(init.body)).on as boolean;
      posts.push(on);
      sharing = on;
    }
    if (url.endsWith('/api/admin/share'))
      return { body: { available, sharing, port: 8711, urls: sharing ? ['http://192.168.1.20:8711'] : [] } };
    if (url.endsWith('/api/admin/server-info')) return { body: { urls: ['http://192.168.1.20:8000'] } };
    if (url.endsWith('/api/admin/backups')) return { body: { backups: [], last_auto: null, every_hours: 24, keep: 14, folder: 'x' } };
    if (url.includes('/api/admin/backups/usb')) return { body: [] };
    if (url.endsWith('/api/auth/me')) return { status: 401, body: {} };
    return { body: [] };
  });
  renderWithProviders(<AuthProvider><AdminTools /></AuthProvider>);
  return posts;
}

describe('share with the class', () => {
  it('desktop app: switches sharing on, shows the address and QR, and off again', async () => {
    const posts = setup(true);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /شارك مع الصف/ }));
    expect(await screen.findByText('http://192.168.1.20:8711')).toBeInTheDocument();
    expect(screen.getByAltText('http://192.168.1.20:8711')).toHaveAttribute('src', 'data:image/png;base64,QR');
    await user.click(screen.getByRole('button', { name: /أوقف المشاركة/ }));
    expect(screen.queryByText('http://192.168.1.20:8711')).not.toBeInTheDocument();
    expect(posts).toEqual([true, false]);
  });

  it('classroom server: shows its network address as before, no toggle', async () => {
    setup(false);
    expect(await screen.findByText(/وصّل أجهزة الطلاب/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /شارك مع الصف/ })).not.toBeInTheDocument();
  });
});
