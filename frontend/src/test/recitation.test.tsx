/** Recitation page: learn mode hides words, recite mode records and shows per-word results. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceProvider } from '../context/VoiceContext';
import { RecitationPage } from '../features/student/RecitePage';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => vi.unstubAllGlobals());

const ITEM = {
  id: 3, subject_id: 1, subject_name_ar: 'التربية الإسلامية', subject_name_en: 'Islamic', subject_icon: '🕌', lesson_id: null,
  kind: 'quran', title: 'سورة الإخلاص', source: 'القرآن الكريم', has_audio: false,
  lines: ['قُلْ هُوَ اللَّهُ أَحَدٌ', 'اللَّهُ الصَّمَدُ'],
  progress: { level: 0, best_score: 0, last_score: 0, attempts: 0, next_review: null, due: true }, attempts: [],
};

function stubRecorder() {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }) },
  });
  vi.stubGlobal('AudioContext', undefined);
  class FakeRecorder {
    state = 'inactive';
    mimeType = 'audio/webm';
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    start() {
      this.state = 'recording';
    }
    stop() {
      this.state = 'inactive';
      this.ondataavailable?.({ data: new Blob(['x']) });
      this.onstop?.();
    }
  }
  vi.stubGlobal('MediaRecorder', FakeRecorder);
}

describe('recitation page', () => {
  it('never offers a synthetic voice for Quran and scores a recitation word by word', async () => {
    stubRecorder();
    const f = mockFetch((url) => {
      if (url === '/api/voice/status') return { body: { available: true, tts_available: true, tts_voices: ['ar'] } };
      if (url.startsWith('/api/recitations/3/attempt')) {
        return {
          body: {
            attempt_id: 1, score: 0.75, transcript: 'قل هو احد الله الصمد', feedback: 'شاطر! ضايل كم كلمة بس', points_earned: 15,
            words: [{ word: 'قل', status: 'ok', heard: 'قل' }, { word: 'هو', status: 'ok', heard: 'هو' }, { word: 'الله', status: 'missing', heard: '' },
                    { word: 'احد', status: 'ok', heard: 'احد' }],
            extra: [], new_achievements: [], progress: { ...ITEM.progress, attempts: 1, last_score: 0.75, due: false, next_review: '2026-11-27' },
          },
        };
      }
      return { body: ITEM };
    });
    const user = userEvent.setup();
    renderWithProviders(
      <VoiceProvider>
        <Routes>
          <Route path="/app/recite/:id" element={<RecitationPage />} />
        </Routes>
      </VoiceProvider>,
      { route: '/app/recite/3' },
    );
    expect(await screen.findByText('الصَّمَدُ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /اسمع/ })).not.toBeInTheDocument(); // no TTS button for Quran
    expect(screen.getByText(/تُسمَع الآيات بتلاوة يرفعها المعلّم فقط/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /سمّع/ }));
    fireEvent.click(screen.getByRole('button', { name: 'ابدأ التّسميع' }));
    fireEvent.click(await screen.findByRole('button', { name: 'إيقاف', pressed: true }));
    const result = await screen.findByTestId('recitation-result');
    expect(result).toHaveTextContent('75%');
    expect(result).toHaveTextContent('شاطر');
    expect(screen.getByText('الله', { selector: '.line-through' })).toBeInTheDocument(); // missing word marked
    await waitFor(() => expect(f.mock.calls.some((c) => String(c[0]).startsWith('/api/recitations/3/attempt'))).toBe(true));
  });
});
