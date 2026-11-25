/** Return-to-school support: placement runner, mood check-in, calm corner, olive tree, worksheet. */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ClassDashboard from '../features/admin/ClassDashboard';
import { OliveTree } from '../features/student/support/OliveTree';
import ReturnPage from '../features/student/support/ReturnPage';
import { CalmPage, MoodCheckin } from '../features/student/support/Wellbeing';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  sessionStorage.clear();
});

const Q = (id: number) => ({ id, prompt_ar: `سؤال ${id}`, prompt_en: `Q${id}`, options: [{ ar: 'أ', en: 'a' }, { ar: 'ب', en: 'b' }], difficulty: 1, skill_id: null });

describe('placement test', () => {
  it('sends every answer so far and shows the result and the catch-up plan', async () => {
    let done = false;
    const bodies: unknown[] = [];
    mockFetch((url, init) => {
      if (url === '/api/placement/status') {
        return { body: { enrolled_grade: 3, needs_placement: !done,
          subjects: [{ subject_code: 'arabic', done: false, placed_level: null }, { subject_code: 'math', done, placed_level: done ? 1 : null }, { subject_code: 'english', done: false, placed_level: null }],
          plan: done ? [{ subject_code: 'math', placed_level: 1, enrolled_grade: 3, steps: [{ grade: 2, subject_id: 22, name_ar: 'رياضيات', name_en: 'Math', icon: '🔢', lessons: 8 }] }] : [] } };
      }
      if (url === '/api/placement/next') {
        const body = JSON.parse(String(init?.body));
        bodies.push(body);
        if (body.answers.length < 2) return { body: { done: false, question: Q(body.answers.length + 1), asked: body.answers.length, max: 10 } };
        done = true;
        return { body: { done: true, placed_level: 1, enrolled_grade: 3, asked: 2, gap: 2, new_achievements: [] } };
      }
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(<ReturnPage />);
    const starts = await screen.findAllByRole('button', { name: 'ابدأ' });
    await user.click(starts[1]); // math
    await user.click(await screen.findByRole('button', { name: 'أ' }));
    expect(await screen.findByText('سؤال 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ب' }));
    expect(await screen.findByText('مستواك الحالي: الصف 1')).toBeInTheDocument();
    expect(bodies.at(-1)).toEqual({ subject_code: 'math', answers: [{ question_id: 1, selected_index: 0 }, { question_id: 2, selected_index: 1 }] });
    await user.click(screen.getByRole('button', { name: 'تمام' }));
    expect(await screen.findByText(/خطّتك لسدّ الفجوة/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /الصف 2/ })).toHaveAttribute('href', '/app/subjects/22');
  });
});

describe('wellbeing', () => {
  it('asks once a day and offers the calm corner after a low mood', async () => {
    const f = mockFetch((url) => {
      if (url === '/api/wellbeing/today') return { body: { mood: null } };
      if (url === '/api/wellbeing/checkin') return { body: { mood: 'worried', suggest_calm: true } };
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(<MoodCheckin />);
    await user.click(await screen.findByRole('button', { name: /قلقان/ }));
    expect(await screen.findByRole('button', { name: /تمرين التنفّس/ })).toBeInTheDocument();
    const call = f.mock.calls.find(([u]) => u === '/api/wellbeing/checkin');
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ mood: 'worried' });
  });

  it('does not ask again when today is already answered', async () => {
    mockFetch(() => ({ body: { mood: 'happy' } }));
    renderWithProviders(<MoodCheckin />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('guides breathing in phases and finishes after five rounds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWithProviders(<CalmPage />);
    await user.click(screen.getByRole('button', { name: 'ابدأ' }));
    expect(screen.getByText(/شمّ الوردة/)).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(4100); });
    expect(screen.getByText(/خلّي النفس جوّا/)).toBeInTheDocument();
    for (let i = 0; i < 20; i++) await act(async () => { vi.advanceTimersByTime(5100); });
    expect(screen.getByText(/برافو عليك/)).toBeInTheDocument();
  });
});

describe('class olive tree', () => {
  it('shows the stage, the points and what is left to grow', () => {
    renderWithProviders(<OliveTree tree={{ grade_name_ar: 'الصف الأول', grade_name_en: 'Grade 1', points: 1000, members: 12, stage: 2, max_stage: 5, next_stage_points: 1800, my_points: 90, olives: 8 }} />);
    expect(screen.getByText('شتلة')).toBeInTheDocument();
    expect(screen.getByText(/باقي 800 نقطة/)).toBeInTheDocument();
  });
});

describe('teacher class view', () => {
  it('shows the heatmap, support groups and opens a printable worksheet', async () => {
    mockFetch((url) => {
      if (url.startsWith('/api/admin/wellbeing')) return { body: { since: '2026-11-20', totals: { happy: 3, calm: 1, tired: 0, sad: 2, angry: 0, worried: 1 }, alerts: [{ user_id: 7, name: 'سارة', low: 3, days: 4, last: '2026-11-26' }] } };
      if (url.includes('/worksheet')) return { body: { skill: { id: 5, name_ar: 'الجمع', name_en: 'Addition', subject_ar: 'رياضيات', subject_en: 'Math' }, grade_number: 1,
        questions: [{ n: 1, prompt_ar: '٢ + ٣ = ؟', prompt_en: '2+3', options: [{ ar: '٥', en: '5' }, { ar: '٦', en: '6' }], answer_index: 0 }] } };
      if (url.startsWith('/api/admin/class/1')) return { body: { grade: { number: 1, name_ar: 'الصف الأول', name_en: 'Grade 1' },
        skills: [{ id: 5, name_ar: 'الجمع', name_en: 'Addition', subject_code: 'math', subject_ar: 'رياضيات', subject_en: 'Math' }],
        students: [{ user_id: 7, name: 'سارة', cells: [0.3], placement: { math: 0 } }],
        remediation_groups: [{ skill: { id: 5, name_ar: 'الجمع', name_en: 'Addition', subject_code: 'math', subject_ar: 'رياضيات', subject_en: 'Math' }, students: [{ user_id: 7, name: 'سارة', mastery: 0.3 }] }] } };
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(<ClassDashboard />);
    expect(await screen.findByText(/سارة — 3\/4/)).toBeInTheDocument();
    expect(await screen.findByText('سارة (30%)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /ورقة عمل/ }));
    await waitFor(() => expect(screen.getByText('1. ٢ + ٣ = ؟')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /طباعة/ })).toBeInTheDocument();
  });
});
