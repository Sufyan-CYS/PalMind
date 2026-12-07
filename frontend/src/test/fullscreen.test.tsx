/** «ملء الشاشة»: the header button that fills the class screen or projector. */
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FullscreenToggle } from '../components/ui/Controls';
import { renderWithProviders } from './helpers';

let current: Element | null = null;

function fakeFullscreenApi(enabled: boolean) {
  current = null;
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, get: () => enabled });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current });
  const request = vi.fn(async () => {
    current = document.documentElement;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  const exit = vi.fn(async () => {
    current = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  Object.defineProperty(document.documentElement, 'requestFullscreen', { configurable: true, value: request });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit });
  return { request, exit };
}

afterEach(() => {
  current = null;
});

describe('full screen button', () => {
  it('enters full screen, then leaves it with the same button', async () => {
    const user = userEvent.setup();
    const { request, exit } = fakeFullscreenApi(true);
    renderWithProviders(<FullscreenToggle />);

    await user.click(screen.getByRole('button', { name: 'ملء الشاشة' }));
    expect(request).toHaveBeenCalledTimes(1);
    const leave = await screen.findByRole('button', { name: 'الخروج من ملء الشاشة' });
    expect(leave).toHaveAttribute('aria-pressed', 'true');

    await user.click(leave);
    expect(exit).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'ملء الشاشة' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('follows Esc: leaving full screen from the keyboard updates the button', async () => {
    fakeFullscreenApi(true);
    current = document.documentElement;
    renderWithProviders(<FullscreenToggle />);
    expect(screen.getByRole('button', { name: 'الخروج من ملء الشاشة' })).toBeInTheDocument();
    act(() => {
      current = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    expect(screen.getByRole('button', { name: 'ملء الشاشة' })).toBeInTheDocument();
  });

  it('is hidden where the browser has no full screen (iPhone Safari)', () => {
    fakeFullscreenApi(false);
    renderWithProviders(<FullscreenToggle />);
    expect(screen.queryByRole('button', { name: 'ملء الشاشة' })).toBeNull();
  });
});
