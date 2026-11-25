/** Welcome screen, guided-login coach and the 3D/2D city switch. */
import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CityView, preferredCityMode } from '../components/city/CityView';
import { GuideCoach } from '../components/guide/GuideCoach';
import { voiceLine } from '../components/guide/voiceLines';
import { WelcomeOverlay } from '../components/guide/WelcomeOverlay';
import { VoiceProvider } from '../context/VoiceContext';
import { mockFetch, renderWithProviders } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

function stubVoice() {
  const spoken: string[] = [];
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
    value: { speak: (u: Utterance) => spoken.push(u.text), cancel: vi.fn(), getVoices: () => [] },
  });
  mockFetch(() => ({ body: { available: false, tts_available: false } }));
  return spoken;
}

describe('palestinian voice lines', () => {
  it('are written in Palestinian dialect', () => {
    expect(voiceLine('welcomeSub', 'ar')).toContain('يلّا نبلّش');
    expect(voiceLine('loginUser', 'ar')).toContain('اللي أعطاك ياه');
    expect(voiceLine('landingPoint', 'en')).toMatch(/Student login/);
  });
});

describe('welcome overlay', () => {
  it('speaks the welcome when the visitor presses start, then closes', async () => {
    const spoken = stubVoice();
    const onDone = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<VoiceProvider><WelcomeOverlay onDone={onDone} /></VoiceProvider>);
    expect(screen.getByRole('dialog')).toHaveTextContent('يا هلا ومرحبا فيك');
    await user.click(screen.getByRole('button', { name: /يلّا نبلّش/ }));
    expect(spoken.at(-1)).toContain('يا هلا ومرحبا فيك');
    await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 1500 });
  });

  it('can be skipped silently', async () => {
    const spoken = stubVoice();
    const onDone = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<VoiceProvider><WelcomeOverlay onDone={onDone} /></VoiceProvider>);
    await user.click(screen.getByRole('button', { name: 'تخطّي' }));
    expect(spoken).toHaveLength(0);
    await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 1500 });
  });
});

describe('guide coach', () => {
  it('types its line, speaks it, and points at the target element', async () => {
    const spoken = stubVoice();
    renderWithProviders(
      <VoiceProvider>
        <input id="username" />
        <GuideCoach target="#username" text={voiceLine('loginUser', 'ar')} speakKey="s0" />
      </VoiceProvider>,
    );
    await waitFor(() => expect(spoken.at(-1)).toBe(voiceLine('loginUser', 'ar')));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('أول إشي'), { timeout: 3000 });
    await waitFor(() => expect(document.querySelector('.guide-ring')).toBeInTheDocument());
    expect(document.querySelector('.guide-hand')).toHaveTextContent('👆');
  });

  it('remembers when the child mutes the guide', async () => {
    const spoken = stubVoice();
    const user = userEvent.setup();
    function TwoSteps() {
      const [step, setStep] = useState(0);
      return (
        <>
          <button onClick={() => setStep(1)}>next-step</button>
          <GuideCoach text={step ? 'الخطوة الثانية' : 'الخطوة الأولى'} speakKey={`s${step}`} />
        </>
      );
    }
    renderWithProviders(<VoiceProvider><TwoSteps /></VoiceProvider>);
    await user.click(screen.getByRole('button', { pressed: false, name: '🔇' }));
    expect(localStorage.getItem('palmind.guide.muted')).toBe('1');
    const before = spoken.length;
    await user.click(screen.getByRole('button', { name: 'next-step' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('الخطوة الثانية'));
    expect(spoken.length).toBe(before);
  });
});

describe('city mode', () => {
  it('falls back to the animated 2D city when WebGL is not available (jsdom)', () => {
    expect(preferredCityMode()).toBe('2d');
    const labels = { grade: 'you', game: 'game', hub: 'hub', library: 'library', lab: 'lab', arcade: 'arcade', passport: 'passport', mentor: 'mentor' };
    const { container } = renderWithProviders(<CityView labels={labels} gradeLabel={(n) => `G${n}`} allowToggle />);
    expect(container.querySelectorAll('[data-building^="grade-"]')).toHaveLength(6);
    expect(screen.getByRole('button', { name: 'Switch to 3D city' })).toBeInTheDocument();
  });

  it('respects a saved preference', () => {
    localStorage.setItem('palmind.city.mode', '2d');
    expect(preferredCityMode()).toBe('2d');
  });
});
