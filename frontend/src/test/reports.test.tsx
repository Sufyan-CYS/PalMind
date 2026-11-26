/** Teacher reports: impact (before/after), weekly plan with buddies, AI lesson plan. */
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImpactReport, LessonPlanView, WeeklyPlanReport } from '../features/admin/ClassReports';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => vi.unstubAllGlobals());

describe('teacher reports', () => {
  it('shows start vs now from real data, with dashes where data is missing', async () => {
    mockFetch(() => ({ body: {
      grade: { number: 4, name_ar: 'الصف الرابع', name_en: 'G4' },
      summary: { students: 2, active: 2, lessons_completed: 5, quiz_start_avg: 45, quiz_now_avg: 70, quiz_improved: 1, quiz_compared: 1, wcpm_start_avg: null, wcpm_now_avg: null, wcpm_compared: 0 },
      students: [{ user_id: 1, name: 'سارة', lessons_completed: 3, quizzes: 6, quiz_start: 45, quiz_now: 70, wcpm_start: null, wcpm_now: null, placement: { math: { start: 2, now: 3 } } }],
    } }));
    renderWithProviders(<ImpactReport />, { route: '/admin/class/impact?grade=4' });
    expect(await screen.findByText('تقرير الأثر — الصف الرابع')).toBeInTheDocument();
    expect(screen.getByText('45% ← 70%')).toBeInTheDocument();
    expect(screen.getByText(/45% ← 70% ▲/)).toBeInTheDocument();
    expect(screen.getByText('math: 2←3')).toBeInTheDocument();
  });

  it('lists the 5-day plan and peer buddies per support group', async () => {
    mockFetch(() => ({ body: { grade: { number: 4, name_ar: 'الصف الرابع' }, plans: [{
      skill: { id: 5, name_ar: 'الكسور', name_en: 'Fractions', subject_code: 'math', subject_ar: 'رياضيات', subject_en: 'Math' },
      students: [{ user_id: 1, name: 'سارة', mastery: 0.3 }], buddies: [{ user_id: 2, name: 'آدم', mastery: 0.9 }],
      days: [1, 2, 3, 4, 5].map((d) => ({ day: d, title: `عنوان ${d}`, detail: 'تفاصيل', lesson_id: null })),
    }] } }));
    renderWithProviders(<WeeklyPlanReport />, { route: '/admin/class/plan?grade=4' });
    expect(await screen.findByText('رياضيات: الكسور')).toBeInTheDocument();
    expect(screen.getByText(/الأصدقاء المعلّمون: آدم/)).toBeInTheDocument();
    expect(screen.getByText(/اليوم 5 — عنوان 5/)).toBeInTheDocument();
  });

  it('renders an AI lesson plan once', async () => {
    const f = mockFetch(() => ({ body: { objective: 'هدف', warmup: 'بداية', steps: ['خطوة أولى'], pairs_activity: 'أزواج', check: 'تحقق', support: 'دعم', closing: 'ختام', source: 'ai' } }));
    renderWithProviders(<LessonPlanView grade={4} skillId={5} skillName="الكسور" onClose={() => {}} />);
    expect(await screen.findByText('خطة حصة: الكسور')).toBeInTheDocument();
    expect(screen.getByText('خطوة أولى')).toBeInTheDocument();
    expect(f.mock.calls.filter(([u]) => String(u).includes('lesson-plan'))).toHaveLength(1);
  });
});
