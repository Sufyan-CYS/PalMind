/** Adventure map: lessons become steps of a story, done = star, next = Hakeem. */
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdventureMap from '../features/student/AdventureMap';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const lesson = (id: number, status: string | null) => ({ id, subject_id: 1, title_ar: `درس ${id}`, title_en: `L${id}`, summary_ar: '', summary_en: '', order_index: id, difficulty: 1, status, best_percent: null });

describe('adventure map', () => {
  it('shows chapters, finished steps and the current step', async () => {
    mockFetch((url) => {
      if (url === '/api/subjects') return { body: [{ id: 1, grade_id: 1, code: 'math', name_ar: 'الرياضيات', name_en: 'Math', icon: '🔢', color: '#fff', order_index: 0, lessons_count: 5, completed_count: 4, mastery: 0.5 }] };
      if (url === '/api/subjects/1/lessons') return { body: [lesson(1, 'completed'), lesson(2, 'completed'), lesson(3, 'completed'), lesson(4, 'completed'), lesson(5, null)] };
      return { body: {} };
    });
    renderWithProviders(<AdventureMap />);
    expect(await screen.findByText(/مغامرة جزيرة الأرقام/)).toBeInTheDocument();
    expect(screen.getByText(/الفصل 1/)).toHaveTextContent('🏆');
    expect(screen.getByText(/خلّصت الفصل/)).toBeInTheDocument();
    expect(screen.getAllByText('⭐')).toHaveLength(4);
    expect(screen.getByText('🦉').closest('a')).toHaveAttribute('href', '/app/lessons/5');
  });
});
