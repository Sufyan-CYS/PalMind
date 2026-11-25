/** Cartoon lesson videos: legacy scenes convert, narration drives the scenes. */
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CartoonPlayer, toCartoon, type CartoonScene } from '../features/student/cartoon/CartoonPlayer';
import { renderWithProviders } from './helpers';

afterEach(() => vi.useRealTimers());

const SCENES: CartoonScene[] = [
  { bg: 'classroom', speaker: 'owl', say_ar: 'اليوم نتعرّف على حرف الباء.', say_en: 'Today: B.', prop: { type: 'letter', value: 'ب' } },
  { bg: 'garden', speaker: 'noor', say_ar: 'وهذه بطّة.', say_en: 'A duck.', prop: { type: 'word', value: 'بَطَّة', emoji: '🦆' } },
];

describe('cartoon player', () => {
  it('converts the older emoji scene videos into cartoon scenes', () => {
    const c = toCartoon([{ icon: '🌱', text_ar: 'البذرة تنمو', text_en: 'A seed grows' }]);
    expect(c[0]).toMatchObject({ speaker: 'owl', say_ar: 'البذرة تنمو', prop: { type: 'emoji', value: '🌱' } });
  });

  it('shows the speaker, subtitles and props, and moves to the next scene after the line', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(<CartoonPlayer scenes={SCENES} title="درس الباء" />);
    expect(screen.getByText('حكيم')).toBeInTheDocument();
    expect(screen.getByText('اليوم نتعرّف على حرف الباء.')).toBeInTheDocument();
    expect(screen.getByText('ب')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /تشغيل/ }));
    // no voice provider in this test -> the timing fallback advances the scene
    await act(async () => {
      vi.advanceTimersByTime(12000);
    });
    expect(screen.getByText('وهذه بطّة.')).toBeInTheDocument();
    expect(screen.getByText('نور')).toBeInTheDocument();
    expect(screen.getByText('بَطَّة')).toBeInTheDocument();
  });
});
