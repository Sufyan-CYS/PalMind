/** Two-way voice: speak-on-press, voice toggle, microphone visibility, spoken-answer matching. */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceToggle } from '../components/ui/Controls';
import { MicButton } from '../components/ui/MicButton';
import { VoiceProvider } from '../context/VoiceContext';
import { matchOption } from '../services/voiceMatch';
import { mockFetch, renderWithProviders } from './helpers';

const spoken: { text: string; lang: string }[] = [];

beforeEach(() => {
  spoken.length = 0;
  localStorage.clear();
  class Utterance {
    text: string;
    lang = '';
    rate = 1;
    voice: unknown = null;
    constructor(t: string) {
      this.text = t;
    }
  }
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: { speak: (u: Utterance) => spoken.push({ text: u.text, lang: u.lang }), cancel: vi.fn(), getVoices: () => [] },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('speak on press', () => {
  it('reads pressed buttons aloud only after the voice toggle is switched on', async () => {
    mockFetch(() => ({ body: { available: false } }));
    const user = userEvent.setup();
    renderWithProviders(
      <VoiceProvider>
        <VoiceToggle />
        <button>الرياضيات</button>
        <button aria-label="Next lesson">→</button>
      </VoiceProvider>,
    );
    await user.click(screen.getByText('الرياضيات'));
    expect(spoken).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'تشغيل الصوت' }));
    expect(spoken.at(-1)?.text).toBe('يلّا، الصوت شغّال!');

    await user.click(screen.getByText('الرياضيات'));
    expect(spoken.at(-1)).toEqual({ text: 'الرياضيات', lang: 'ar-SA' });
    await user.click(screen.getByRole('button', { name: 'Next lesson' }));
    expect(spoken.at(-1)).toEqual({ text: 'Next lesson', lang: 'en-US' });
    expect(localStorage.getItem('palmind.voice')).toBe('on');
  });
});

describe('microphone button', () => {
  it('is hidden when the server has no speech model', async () => {
    const f = mockFetch(() => ({ body: { available: false } }));
    renderWithProviders(<VoiceProvider><MicButton onText={() => {}} /></VoiceProvider>);
    await waitFor(() => expect(f).toHaveBeenCalledWith('/api/voice/status'));
    expect(screen.queryByRole('button', { name: /أجب بصوتك/ })).not.toBeInTheDocument();
  });

  it('records, uploads and returns the transcript', async () => {
    mockFetch((url) => (url === '/api/voice/status' ? { body: { available: true } } : { body: { text: 'الخيار الثاني' } }));
    const stopTrack = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop: stopTrack }] }) },
    });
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
    const onText = vi.fn();
    renderWithProviders(<VoiceProvider><MicButton onText={onText} /></VoiceProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'أجب بصوتك' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أجب بصوتك', pressed: true }));
    await waitFor(() => expect(onText).toHaveBeenCalledWith('الخيار الثاني'));
    expect(stopTrack).toHaveBeenCalled();
  });
});

describe('matching a spoken answer to an option', () => {
  const opts = [{ ar: 'شجرة الزيتون', en: 'An olive tree' }, { ar: 'الحجر', en: 'A stone' }, { ar: 'الكرسي', en: 'A chair' }];
  it.each([
    ['شجرة الزيتون', 0],
    ['أظن أنها الحجر', 1],
    ['الكرسي', 2],
    ['الثاني', 1],
    ['رقم 3', 2],
    ['an olive tree', 0],
    ['B', 1],
    // real output of the local Whisper model for a spoken "الإجابة هي شجرة الزيتون"
    ['الاجابة هو الشجرة الزيطون', 0],
  ])('"%s" -> option %i', (said, expected) => {
    expect(matchOption(said, opts)).toBe(expected);
  });
  it('matches numeric answers and returns null when nothing fits', () => {
    expect(matchOption('خمسة عشر 15', [{ ar: '13', en: '13' }, { ar: '15', en: '15' }])).toBe(1);
    expect(matchOption('لا أعرف', opts)).toBeNull();
  });
});
