/** Regression: two different voices ("two characters") must never speak over each other. */
import { act, render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVoice, VoiceProvider } from '../context/VoiceContext';
import { I18nProvider } from '../i18n/I18nContext';
import { mockFetch } from './helpers';

afterEach(() => vi.unstubAllGlobals());

function setup(serverVoice: boolean) {
  const device: string[] = [];
  const server: string[] = [];
  const audios: { src: string; rejectWith?: string; onended?: () => void }[] = [];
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
    value: { speak: (u: Utterance) => device.push(u.text), cancel: vi.fn(), getVoices: () => [], speaking: false },
  });
  class FakeAudio {
    src: string;
    onended: (() => void) | null = null;
    private rejectNext: ((e: unknown) => void) | null = null;
    constructor(src: string) {
      this.src = src;
      audios.push(this as never);
    }
    play() {
      server.push(decodeURIComponent(this.src.split('text=')[1]));
      return new Promise<void>((_, reject) => (this.rejectNext = reject));
    }
    pause() {
      this.rejectNext?.(new DOMException('interrupted', 'AbortError')); // what browsers do
    }
  }
  vi.stubGlobal('Audio', FakeAudio);
  mockFetch(() => ({ body: { available: false, tts_available: serverVoice, tts_voices: ['ar', 'en'] } }));
  let api: ReturnType<typeof useVoice> | null = null;
  function Grab() {
    api = useVoice();
    return null;
  }
  render(
    <I18nProvider initial="ar">
      <VoiceProvider>
        <Grab />
      </VoiceProvider>
    </I18nProvider>,
  );
  return { device, server, audios, api: () => api! };
}

describe('single voice', () => {
  it('an interrupted server line does not fall back to the device voice', async () => {
    const v = setup(true);
    await waitFor(() => expect(v.api().serverVoice).toBe(true));
    await act(async () => {
      v.api().speak('السطر الأول');
      v.api().speak('السطر الثاني'); // interrupts the first before it plays
    });
    expect(v.server).toEqual(['السطر الأول', 'السطر الثاني']);
    expect(v.device).toEqual([]); // the old bug: the first line was re-spoken by the Windows voice
  });

  it('the same line requested twice in a row is spoken once (dev double effects, click + guide)', async () => {
    const v = setup(true);
    await waitFor(() => expect(v.api().serverVoice).toBe(true));
    await act(async () => {
      v.api().speak('أهلين');
      v.api().speak('أهلين');
    });
    expect(v.server).toEqual(['أهلين']);
  });

  it('lines asked for before the voice status is known wait for it, then use the server voice', async () => {
    const v = setup(true);
    function EarlyGuide() {
      const { speak } = useVoice();
      useEffect(() => speak('أول إشي اكتب اسمك'), [speak]);
      return null;
    }
    render(
      <I18nProvider initial="ar">
        <VoiceProvider>
          <EarlyGuide />
        </VoiceProvider>
      </I18nProvider>,
    );
    await waitFor(() => expect(v.server).toContain('أول إشي اكتب اسمك'));
    expect(v.device).toEqual([]);
  });

  it('queued lines wait for the current one to finish', async () => {
    const v = setup(true);
    await waitFor(() => expect(v.api().serverVoice).toBe(true));
    await act(async () => {
      v.api().speak('الترحيب');
      v.api().speak('الإرشاد', { queue: true });
    });
    expect(v.server).toEqual(['الترحيب']);
    await act(async () => v.audios[0].onended?.());
    expect(v.server).toEqual(['الترحيب', 'الإرشاد']);
  });
});
