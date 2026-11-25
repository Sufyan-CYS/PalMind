/** Local-AI front-end pieces: server (Piper) voice playback and the "explain my mistake" button. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceToggle } from '../components/ui/Controls';
import { VoiceProvider } from '../context/VoiceContext';
import { QuizRunner } from '../features/student/QuizRunner';
import type { Activity } from '../services/types';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('server voice (Piper)', () => {
  it('plays the server voice for pressed buttons when the server has it', async () => {
    mockFetch(() => ({ body: { available: false, tts_available: true, tts_voices: ['ar', 'en'] } }));
    const played: string[] = [];
    class FakeAudio {
      src: string;
      constructor(src: string) {
        this.src = src;
      }
      play() {
        played.push(this.src);
        return Promise.resolve();
      }
      pause() {}
    }
    vi.stubGlobal('Audio', FakeAudio);
    const user = userEvent.setup();
    renderWithProviders(
      <VoiceProvider>
        <VoiceToggle />
        <button>العلوم</button>
      </VoiceProvider>,
    );
    const toggle = await screen.findByRole('button', { name: 'تشغيل الصوت' });
    await waitFor(() => expect(played.length).toBe(0));
    await user.click(toggle);
    await user.click(screen.getByText('العلوم'));
    await waitFor(() => expect(played.at(-1)).toBe(`/api/voice/speak?lang=ar&text=${encodeURIComponent('العلوم')}`));
  });
});

describe('explain my mistake', () => {
  const activity: Activity = {
    id: 7, lesson_id: 3, title_ar: 'اختبر نفسك', title_en: 'Quiz', activity_type: 'quiz', instructions_ar: '', instructions_en: '',
    pass_percent: 70, recommended_difficulty: 1,
    questions: [{ id: 1, prompt_ar: 'ما مركز التحكم في الخلية؟', prompt_en: 'Q1', options: [{ ar: 'النواة', en: 'Nucleus' }, { ar: 'الجدار', en: 'Wall' }], difficulty: 1, skill_id: 1 }],
  };

  it('asks the local AI to explain a wrong answer and shows the reply', async () => {
    const f = mockFetch((url) =>
      url === '/api/mentor/explain'
        ? { body: { text: 'النواة هي مركز التحكم لأنها تعطي الأوامر.', engine: 'llm' } }
        : url === '/api/voice/status'
          ? { body: {} }
          : {
              body: {
                result_id: 1, score: 0, total: 1, percent: 0, passed: false, points_earned: 0, skills: [], new_achievements: [],
                answers: [{ question_id: 1, selected_index: 1, correct_index: 0, is_correct: false, explanation_ar: '', explanation_en: '' }],
              },
            },
    );
    const user = userEvent.setup();
    renderWithProviders(<QuizRunner activity={activity} />);
    await user.click(screen.getByRole('button', { name: 'ابدأ الاختبار' }));
    await user.click(screen.getByRole('radio', { name: /الجدار/ }));
    await user.click(screen.getByRole('button', { name: 'إرسال الإجابات' }));
    await user.click(await screen.findByRole('button', { name: /اشرح لي/ }));
    expect(await screen.findByText(/النواة هي مركز التحكم/)).toBeInTheDocument();
    expect(screen.getByText('ذكاء اصطناعي محلي')).toBeInTheDocument();
    const call = f.mock.calls.find((c) => c[0] === '/api/mentor/explain')!;
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ question_id: 1, language: 'ar' });
  });
});
