/** «نسيت كلمة السر؟»: recovery page and the one-time codes view. */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecoveryCodes } from '../components/admin/RecoveryCodes';
import RecoverPage from '../pages/RecoverPage';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => vi.unstubAllGlobals());

async function fill(user: ReturnType<typeof userEvent.setup>, pass: string, repeat = pass) {
  await user.type(screen.getByLabelText('اسم المستخدم'), 'student');
  await user.type(screen.getByLabelText('رمز الاسترجاع'), 'k7qm-3xpd');
  await user.type(screen.getByLabelText(/كلمة السر الجديدة/), pass);
  await user.type(screen.getByLabelText('أعد كلمة السر'), repeat);
  await user.click(screen.getByRole('button', { name: 'غيّر كلمة السر' }));
}

describe('forgot password page', () => {
  it('changes the password with a recovery code', async () => {
    const sent: unknown[] = [];
    mockFetch((url, init) => {
      if (url.endsWith('/api/auth/admin-recover')) { sent.push(JSON.parse(String(init?.body))); return { body: { ok: true, codes_left: 2 } }; }
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(<RecoverPage />, { route: '/admin/recover' });
    await fill(user, 'New-Password-2026');
    expect(await screen.findByText(/تغيّرت كلمة السر/)).toBeInTheDocument();
    expect(screen.getByText(/ضلّ معك 2 من رموز الاسترجاع/)).toBeInTheDocument();
    expect(sent).toEqual([{ username: 'student', code: 'k7qm-3xpd', new_password: 'New-Password-2026' }]);
  });

  it('checks the new password before sending and shows a wrong-code answer', async () => {
    const calls = mockFetch(() => ({ status: 401, body: { detail: 'اسم المستخدم أو رمز الاسترجاع غير صحيح' } }));
    const user = userEvent.setup();
    renderWithProviders(<RecoverPage />, { route: '/admin/recover' });
    await fill(user, 'short');
    expect(screen.getByRole('alert')).toHaveTextContent('10 أحرف');
    expect(calls).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText(/كلمة السر الجديدة/));
    await user.clear(screen.getByLabelText('أعد كلمة السر'));
    await user.type(screen.getByLabelText(/كلمة السر الجديدة/), 'Long-Enough-2026');
    await user.type(screen.getByLabelText('أعد كلمة السر'), 'Long-Enough-2026');
    await user.click(screen.getByRole('button', { name: 'غيّر كلمة السر' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('رمز الاسترجاع غير صحيح');
  });
});

describe('recovery codes view', () => {
  it('shows the codes and continues only after "I saved them"', async () => {
    const done = vi.fn();
    const user = userEvent.setup();
    const codes = ['AAAA-BBBB', 'CCCC-DDDD', 'EEEE-FFFF', 'GGGG-HHHH', 'JJJJ-KKKK', 'MMMM-NNNN', 'PPPP-QQQQ', 'RRRR-SSSS'];
    renderWithProviders(<RecoveryCodes codes={codes} username="student" ar onDone={done} />);
    for (const c of codes) expect(screen.getByText(c)).toBeInTheDocument();
    const go = screen.getByRole('button', { name: 'متابعة' });
    expect(go).toBeDisabled();
    await user.click(screen.getByLabelText('حفظت الرموز بمكان آمن'));
    await user.click(go);
    expect(done).toHaveBeenCalledOnce();
  });
});
