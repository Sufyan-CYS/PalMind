/** Practical grade-1 labs: sorting, counting with a ten-frame, and the tracing score. */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MathLab } from '../features/student/labs/MathLab';
import { SortLab } from '../features/student/labs/SortLab';
import { scoreTracing } from '../features/student/labs/TracingLab';
import type { Experiment } from '../services/types';
import { renderWithProviders } from './helpers';

const exp = (config: Record<string, unknown>): Experiment => ({ id: 1, lab_id: 1, title_ar: '', title_en: '', goal_ar: '', goal_en: '', config, order_index: 0 });

describe('sort lab', () => {
  it('accepts a correct placement, rejects a wrong one, and finishes', async () => {
    const onOutcome = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <SortLab
        onOutcome={onOutcome}
        experiment={exp({
          categories: [{ id: 'see', emoji: '👁️', ar: 'نرى بالعين', en: 'see' }, { id: 'hear', emoji: '👂', ar: 'نسمع بالأذن', en: 'hear' }],
          items: [{ emoji: '🔔', ar: 'جرس', en: 'bell', cat: 'hear' }, { emoji: '🌈', ar: 'قوس قزح', en: 'rainbow', cat: 'see' }],
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: /جرس/ }));
    await user.click(screen.getByRole('button', { name: 'نرى بالعين' })); // wrong
    expect(screen.getByText(/❌ 1/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'نسمع بالأذن' })); // right
    await user.click(screen.getByRole('button', { name: /قوس قزح/ }));
    await user.click(screen.getByRole('button', { name: 'نرى بالعين' }));
    expect(onOutcome).toHaveBeenCalledWith({ observations: { items: 2, mistakes: 1 }, success: true });
  });
});

describe('math lab', () => {
  it('build mode: filling the ten-frame to the target number is correct', async () => {
    const user = userEvent.setup();
    renderWithProviders(<MathLab onOutcome={() => {}} experiment={exp({ mode: 'build', max: 9 })} />);
    const prompt = screen.getByText(/كوّن العدد/).textContent ?? '';
    const digits = '٠١٢٣٤٥٦٧٨٩';
    const target = Number([...prompt].filter((ch) => digits.includes(ch)).map((ch) => digits.indexOf(ch)).join(''));
    await user.click(screen.getByRole('button', { name: `cell ${target}` }));
    await user.click(screen.getByRole('button', { name: /تحقق/ }));
    expect(screen.getByRole('status')).toHaveTextContent('برافو');
  });
});

describe('tracing score', () => {
  const img = (on: number[]) => {
    const a = new Uint8ClampedArray(10 * 4);
    on.forEach((i) => (a[i * 4 + 3] = 255));
    return a;
  };
  it('measures coverage of the letter and precision of the drawing', () => {
    const letter = img([0, 1, 2, 3]);
    const near = img([0, 1, 2, 3, 4]);
    expect(scoreTracing(letter, img([0, 1, 2, 3]), near)).toEqual({ coverage: 1, precision: 1 });
    expect(scoreTracing(letter, img([0, 1, 8, 9]), near)).toEqual({ coverage: 0.5, precision: 0.5 });
    expect(scoreTracing(letter, img([]), near)).toEqual({ coverage: 0, precision: 0 });
  });
});
