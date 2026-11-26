/** «كوكبة الأعداد الفضائية»: pattern generation and a full play-through. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConstellationGame, makeSky, starOptions } from '../features/student/games/ConstellationGame';
import { renderWithProviders } from './helpers';

const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe('constellation sky', () => {
  it('builds a pattern with a visible neighbouring pair and hidden stars', () => {
    for (let k = 0; k < 50; k++) {
      const sky = makeSky({ start: [2, 9], steps: [3, 5], down: true }, 6, 3);
      expect(sky.values).toHaveLength(6);
      expect(sky.hidden).toHaveLength(3);
      expect(sky.values.every((v) => v >= 0)).toBe(true);
      const diffs = sky.values.slice(1).map((v, i) => v - sky.values[i]);
      expect(new Set(diffs).size).toBe(1);
      const visible = sky.values.map((_, i) => !sky.hidden.includes(i));
      expect(visible.some((v, i) => v && visible[i + 1])).toBe(true);
    }
  });

  it('doubles for geometric rules', () => {
    const sky = makeSky({ start: [3, 3], steps: [2], geometric: true }, 6, 2, seq([0.1, 0.1, 0.1, 0.3, 0.6]));
    expect(sky.values).toEqual([3, 6, 12, 24, 48, 96]);
  });

  it('offers four different choices including the answer', () => {
    const sky = makeSky({ start: [1, 1], steps: [1] }, 6, 3);
    for (const i of sky.hidden) {
      const opts = starOptions(sky, i);
      expect(new Set(opts).size).toBe(4);
      expect(opts).toContain(sky.values[i]);
    }
  });
});

describe('constellation game', () => {
  it('lights every hidden star and reports the score', async () => {
    const onFinish = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <ConstellationGame onFinish={onFinish} config={{ rules: [{ start: [1, 1], steps: [1] }], rounds: 1, hidden: 2 }} />,
    );
    expect(screen.getByText('كوكبة الأعداد الفضائية')).toBeInTheDocument();
    // values are 1..6, so hidden star n holds the number n
    let hidden = screen.queryAllByRole('button', { name: /نجمة مخبّاية/ });
    expect(hidden).toHaveLength(2);
    // a wrong answer first: shows the hint and costs the first-try point
    const first = Number(hidden[0].getAttribute('aria-label')!.match(/\d+/)![0]);
    await user.click(hidden[0]);
    const wrong = screen.getAllByRole('button').find((b) => /^\d+$/.test(b.textContent ?? '') && Number(b.textContent) !== first && !b.getAttribute('aria-label'))!;
    await user.click(wrong);
    expect(await screen.findByRole('note')).toHaveTextContent('كل نجمة بتزيد 1');
    await user.click(screen.getByRole('button', { name: String(first) }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /نجمة مخبّاية/ })).toHaveLength(1), { timeout: 2000 });
    hidden = screen.queryAllByRole('button', { name: /نجمة مخبّاية/ });
    const second = Number(hidden[0].getAttribute('aria-label')!.match(/\d+/)![0]);
    await user.click(hidden[0]);
    await waitFor(() => expect(screen.queryAllByRole('button', { name: String(second) }).length).toBeGreaterThan(0));
    await user.click(screen.getAllByRole('button', { name: String(second) }).find((b) => !b.getAttribute('aria-label'))!);
    await waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(onFinish.mock.calls[0][0]).toMatchObject({ score: 1, max: 2 });
    expect(screen.getByText('ضوّيت السما كلها!')).toBeInTheDocument();
  });
});
