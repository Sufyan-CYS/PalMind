/** Component + logic tests. */
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CityScene, SLOTS } from '../components/city/CityScene';
import { LanguageToggle } from '../components/ui/Controls';
import { ProgressRing } from '../components/ui/States';
import { makeProblem } from '../features/student/games/QuickMathGame';
import { growthRate } from '../features/student/labs/PlantLab';
import { renderWithProviders } from './helpers';

const labels = { grade: 'you', game: 'game', hub: 'hub', library: 'library', lab: 'lab', arcade: 'arcade', passport: 'passport', mentor: 'mentor' };

describe('CityScene', () => {
  it('draws grades 1-6, six game halls and the special buildings', () => {
    const { container } = renderWithProviders(<CityScene labels={labels} gradeLabel={(n) => `G${n}`} />);
    expect(container.querySelectorAll('[data-building^="grade-"]')).toHaveLength(6);
    expect(container.querySelectorAll('[data-building^="game-"]')).toHaveLength(6);
    expect(container.querySelectorAll('.city-building')).toHaveLength(SLOTS.length);
  });

  it('is clickable and keyboard accessible in interactive mode', () => {
    const onSelect = vi.fn();
    renderWithProviders(<CityScene labels={labels} gradeLabel={(n) => `G${n}`} gameLabel={(n) => `hall-${n}`} interactive onSelect={onSelect} highlightGrade={5} />);
    fireEvent.click(screen.getByRole('button', { name: 'G5' }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ kind: 'grade', grade: 5 }));
    fireEvent.click(screen.getByRole('button', { name: 'hall-3' }));
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'game', gameSlot: 3 }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'lab' }), { key: 'Enter' });
    expect(onSelect).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'lab' }));
  });
});

describe('UI components', () => {
  it('ProgressRing shows a percentage', () => {
    renderWithProviders(<ProgressRing value={0.42} />);
    expect(screen.getByText('42%')).toBeInTheDocument();
  });

  it('LanguageToggle switches RTL <-> LTR', async () => {
    renderWithProviders(<LanguageToggle />, { lang: 'ar' });
    expect(document.documentElement.dir).toBe('rtl');
    await userEvent.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
  });
});

describe('game & lab logic', () => {
  it('quick math problems are always correct', () => {
    for (let k = 0; k < 200; k++) {
      const p = makeProblem(['+', '-', '×', '÷'], 20);
      const [a, op, b] = p.text.split(' ');
      const x = Number(a);
      const y = Number(b);
      const expected = op === '+' ? x + y : op === '-' ? x - y : op === '×' ? x * y : x / y;
      expect(p.answer).toBe(expected);
      expect(p.options).toContain(p.answer);
      expect(new Set(p.options).size).toBe(4);
    }
  });

  it('plants do not grow without light and grow best near ideal', () => {
    const ideal = { light: 70, water: 60, temp: 24 };
    expect(growthRate({ light: 0, water: 60, temp: 24 }, ideal)).toBe(0);
    expect(growthRate(ideal, ideal)).toBe(1);
    expect(growthRate({ light: 30, water: 10, temp: 40 }, ideal)).toBeLessThan(0.3);
  });
});
