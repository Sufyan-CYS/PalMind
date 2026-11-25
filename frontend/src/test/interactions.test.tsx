/** User-interaction tests: avatar login flow and taking a quiz (API mocked at the fetch boundary). */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { QuizRunner } from '../features/student/QuizRunner';
import StudentLoginPage from '../pages/StudentLoginPage';
import type { Activity } from '../services/types';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const OPTIONS = {
  avatars: [
    { id: 1, code: 'lion', name_ar: 'الأسد', name_en: 'Lion', emoji: '🦁', color: '#e8ae45' },
    { id: 4, code: 'owl', name_ar: 'البومة', name_en: 'Owl', emoji: '🦉', color: '#5866a8' },
  ],
  symbols: ['sun', 'moon', 'olive', 'book'].map((code) => ({ code, emoji: code })),
};
const USER = { id: 9, username: 'demo.student', display_name: 'Demo', role: 'student', preferred_language: 'ar', grade_id: 5, grade_number: 5, avatar: OPTIONS.avatars[1] };

describe('student avatar login', () => {
  it('walks through username -> avatar -> symbols and posts the real credentials', async () => {
    const f = mockFetch((url) => {
      if (url === '/api/auth/me') return { status: 401, body: { detail: 'Not authenticated' } };
      if (url === '/api/auth/login-options') return { body: OPTIONS };
      if (url === '/api/auth/student-login') return { body: { user: USER, access_token: 'x', expires_at: '2030-01-01' } };
      return { body: {} };
    });
    const user = userEvent.setup();
    renderWithProviders(
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<StudentLoginPage />} />
          <Route path="/app" element={<p>CITY HOME</p>} />
        </Routes>
      </AuthProvider>,
      { route: '/login' },
    );

    await user.type(await screen.findByRole('textbox'), 'Demo.Student');
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    await user.click(screen.getByRole('radio', { name: 'البومة' }));
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    const enter = screen.getByRole('button', { name: 'دخول' });
    expect(enter).toBeDisabled();
    for (const s of ['sun', 'olive', 'book']) await user.click(screen.getByRole('button', { name: s }));
    await user.click(enter);

    expect(await screen.findByText('CITY HOME', {}, { timeout: 6000 })).toBeInTheDocument();
    const call = f.mock.calls.find((c) => c[0] === '/api/auth/student-login')!;
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ username: 'demo.student', avatar_id: 4, symbols: ['sun', 'olive', 'book'] });
  });

  it('shows the server error and clears the symbols on failure', async () => {
    mockFetch((url) => {
      if (url === '/api/auth/me') return { status: 401 };
      if (url === '/api/auth/login-options') return { body: OPTIONS };
      return { status: 401, body: { detail: 'Invalid credentials' } };
    });
    const user = userEvent.setup();
    renderWithProviders(<AuthProvider><StudentLoginPage /></AuthProvider>, { route: '/login' });
    await user.type(await screen.findByRole('textbox'), 'demo');
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    await user.click(screen.getByRole('radio', { name: 'الأسد' }));
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    for (const s of ['moon', 'moon', 'moon']) await user.click(screen.getByRole('button', { name: s }));
    await user.click(screen.getByRole('button', { name: 'دخول' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid credentials');
    expect(screen.getByRole('button', { name: 'دخول' })).toBeDisabled();
  });
});

describe('quiz runner', () => {
  const activity: Activity = {
    id: 7, lesson_id: 3, title_ar: 'اختبر نفسك', title_en: 'Quiz', activity_type: 'quiz', instructions_ar: 'اختر', instructions_en: 'Choose',
    pass_percent: 70, recommended_difficulty: 1,
    questions: [
      { id: 1, prompt_ar: 'س1', prompt_en: 'Q1', options: [{ ar: 'أ', en: 'A' }, { ar: 'ب', en: 'B' }], difficulty: 1, skill_id: 1 },
      { id: 2, prompt_ar: 'س2', prompt_en: 'Q2', options: [{ ar: 'ج', en: 'C' }, { ar: 'د', en: 'D' }], difficulty: 1, skill_id: 1 },
    ],
  };

  it('collects answers, submits them and shows the graded result', async () => {
    const f = mockFetch(() => ({
      body: {
        result_id: 1, score: 2, total: 2, percent: 100, passed: true, points_earned: 70,
        answers: [1, 2].map((id) => ({ question_id: id, selected_index: 1, correct_index: 1, is_correct: true, explanation_ar: '', explanation_en: '' })),
        skills: [{ skill_id: 1, name_ar: 'مهارة', name_en: 'Skill', before: 0.3, after: 0.6 }],
        new_achievements: [{ code: 'perfect_score', title_ar: 'علامة كاملة', title_en: 'Perfect', icon: '💯' }],
      },
    }));
    const user = userEvent.setup();
    renderWithProviders(<QuizRunner activity={activity} />);
    await user.click(screen.getByRole('button', { name: 'ابدأ الاختبار' }));
    await user.click(screen.getByRole('radio', { name: /ب/ }));
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    await user.click(screen.getByRole('radio', { name: /د/ }));
    await user.click(screen.getByRole('button', { name: 'إرسال الإجابات' }));

    await waitFor(() => expect(screen.getByTestId('quiz-result')).toBeInTheDocument());
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText(/علامة كاملة/)).toBeInTheDocument();
    const body = JSON.parse(String((f.mock.calls[0][1] as RequestInit).body));
    expect(body.activity_id).toBe(7);
    expect(body.answers.map((a: { selected_index: number }) => a.selected_index)).toEqual([1, 1]);
    expect(body.client_ref).toBeTruthy();
  });

  it('saves the attempt locally when the server is unreachable', async () => {
    mockFetch(() => 'network-error');
    const user = userEvent.setup();
    renderWithProviders(<QuizRunner activity={activity} />);
    await user.click(screen.getByRole('button', { name: 'ابدأ الاختبار' }));
    await user.click(screen.getByRole('radio', { name: /أ/ }));
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    await user.click(screen.getByRole('radio', { name: /ج/ }));
    await user.click(screen.getByRole('button', { name: 'إرسال الإجابات' }));
    expect(await screen.findByRole('status')).toHaveTextContent('حُفظت نتيجتك على الجهاز');
  });
});
