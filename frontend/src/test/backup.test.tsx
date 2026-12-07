/** Admin backups: status, back up now, save on a USB stick, and a confirmed restore. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { BackupBox } from '../features/admin/BackupBox';
import { mockFetch, renderWithProviders } from './helpers';

const tx = (ar: string) => ar;
const AUTO = { name: 'palmind-20261127-080000-auto.db', kind: 'auto', bytes: 2_500_000, created_at: '2026-11-27T08:00:00' };

afterEach(() => vi.unstubAllGlobals());

function setup(drives: unknown[]) {
  const calls: string[] = [];
  mockFetch((url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url.endsWith('/api/auth/me')) return { status: 401, body: { detail: 'no' } };
    if (url.endsWith('/api/admin/backups/usb') && (init?.method ?? 'GET') === 'GET') return { body: drives };
    if (url.endsWith('/api/admin/backups/usb')) return { body: { path: 'E:\\PalMind-Backups\\x.db', bytes: 10 } };
    if (url.endsWith('/api/admin/backups') && init?.method === 'POST')
      return { status: 201, body: { name: 'palmind-20261127-090000-manual.db', kind: 'manual', bytes: 2_600_000, created_at: '2026-11-27T09:00:00' } };
    if (url.endsWith('/api/admin/backups')) return { body: { backups: [AUTO], last_auto: AUTO, every_hours: 24, keep: 14, folder: 'C:\\data\\backups' } };
    if (url.endsWith('/api/admin/backups/restore')) return { body: { students: 12, safety_backup: 'palmind-20261127-090100-before-restore.db' } };
    return { body: {} };
  });
  renderWithProviders(<AuthProvider><BackupBox tx={tx} lang="ar" /></AuthProvider>);
  return calls;
}

describe('backup box', () => {
  it('shows the last automatic backup and makes one now', async () => {
    const calls = setup([]);
    expect(await screen.findByText(/آخر نسخة تلقائية/)).toBeInTheDocument();
    expect(screen.getByText(/ركّب فلاشة/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /نسخة احتياطية الآن/ }));
    expect(await screen.findByText(/انعملت نسخة احتياطية \(2.5 MB\)/)).toBeInTheDocument();
    expect(calls).toContain('POST /api/admin/backups');
  });

  it('saves a password-encrypted copy on a plugged-in USB stick', async () => {
    const calls = setup([{ path: 'E:\\', label: 'E:', free_bytes: 8e9 }]);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /الفلاشة E:/ }));
    const save = screen.getByRole('button', { name: /احفظ نسخة مشفّرة/ });
    expect(save).toBeDisabled(); // no copy without a password
    await user.type(screen.getByLabelText(/كلمة سر النسخة/), 'School-2026');
    await user.type(screen.getByLabelText('أعدها'), 'School-2026');
    await user.click(save);
    expect(await screen.findByText(/انحفظت نسخة مشفّرة على الفلاشة/)).toBeInTheDocument();
    expect(calls.filter((c) => c.startsWith('POST'))).toEqual(['POST /api/admin/backups', 'POST /api/admin/backups/usb']);
  });

  it('asks for the password of an encrypted backup before restoring', async () => {
    const calls = setup([]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    const user = userEvent.setup();
    await screen.findByText(/آخر نسخة تلقائية/);
    await user.upload(screen.getByLabelText('ملف النسخة الاحتياطية'), new File(['x'], 'old.db.enc'));
    expect(calls.some((c) => c.includes('/restore'))).toBe(false); // waits for the password
    await user.type(screen.getByLabelText('كلمة سر النسخة'), 'School-2026');
    await user.click(screen.getByRole('button', { name: /استرجع/ }));
    await vi.waitFor(() => expect(calls.some((c) => c.includes('/restore'))).toBe(true));
  });

  it('asks before restoring and does nothing when cancelled', async () => {
    const calls = setup([]);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await screen.findByText(/آخر نسخة تلقائية/);
    await userEvent.setup().upload(screen.getByLabelText('ملف النسخة الاحتياطية'), new File(['x'], 'old.db'));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('رح يستبدل كل بيانات المنصّة'));
    await waitFor(() => expect(calls.some((c) => c.includes('/restore'))).toBe(false));
  });
});
