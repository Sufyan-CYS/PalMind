/** «وضع توفير الطاقة»: the decision rule, the header toggle, and the teacher's class devices page. */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PowerToggle } from '../components/ui/Controls';
import { decidePowerSave, PowerProvider } from '../context/PowerContext';
import ClassDevicesPage from '../features/admin/ClassDevices';
import { deviceLabel } from '../hooks/useDeviceReport';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('power-save');
  localStorage.clear();
});

describe('power-save decision', () => {
  it('auto turns on at 30% or less when not charging; on/off are the child or teacher choice', () => {
    expect(decidePowerSave('auto', { level: 0.25, charging: false })).toBe(true);
    expect(decidePowerSave('auto', { level: 0.25, charging: true })).toBe(false);
    expect(decidePowerSave('auto', { level: 0.8, charging: false })).toBe(false);
    expect(decidePowerSave('auto', null)).toBe(false); // browser cannot read the battery
    expect(decidePowerSave('on', null)).toBe(true);
    expect(decidePowerSave('off', { level: 0.05, charging: false })).toBe(false);
  });

  it('names the kind of device only', () => {
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 13; SM-T220) AppleWebKit')).toBe('Android tablet');
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 13; Pixel) Mobile Safari')).toBe('Android phone');
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows');
  });
});

describe('power-save toggle', () => {
  it('cycles auto -> on -> off, dims the page while on, and remembers the choice', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PowerProvider><PowerToggle /></PowerProvider>);
    const btn = screen.getByRole('button', { name: /توفير الطاقة: تلقائي/ });
    expect(document.documentElement.classList.contains('power-save')).toBe(false);
    await user.click(btn);
    expect(screen.getByRole('button', { name: /توفير الطاقة: مفعّل/ })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.classList.contains('power-save')).toBe(true);
    expect(localStorage.getItem('palmind.power')).toBe('on');
    await user.click(btn);
    expect(screen.getByRole('button', { name: /توفير الطاقة: مطفي/ })).toHaveAttribute('aria-pressed', 'false');
    expect(document.documentElement.classList.contains('power-save')).toBe(false);
  });
});

describe('class devices page', () => {
  it('lists low batteries first with a hint for the teacher', async () => {
    mockFetch(() => ({ body: {
      grade: 'الصف الخامس', low_threshold: 20,
      summary: { online: 2, low: 1, power_save: 1, charging: 0 },
      devices: [
        { user_id: 1, name: 'سارة', seen: true, battery: 12, charging: false, power_save: true, device: 'Android tablet', minutes_ago: 1, online: true, low: true },
        { user_id: 2, name: 'يوسف', seen: true, battery: 80, charging: false, power_save: false, device: 'Windows', minutes_ago: 0, online: true, low: false },
        { user_id: 3, name: 'ليلى', seen: false },
      ],
    } }));
    renderWithProviders(<ClassDevicesPage />, { route: '/admin/class/devices?grade=5' });
    expect(await screen.findByText(/في أجهزة بطاريتها ضعيفة/)).toBeInTheDocument();
    const rows = screen.getAllByRole('row').slice(1).map((r) => r.textContent ?? '');
    expect(rows[0]).toContain('سارة');
    expect(rows[0]).toContain('12%');
    expect(rows[0]).toContain('🔋 مفعّل');
    expect(rows[2]).toContain('ما دخل من جهاز بعد');
  });
});
