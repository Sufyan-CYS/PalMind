/**
 * Two-way voice:
 *  - OUT: when "voice mode" is on, pressing any button / option / link reads its text aloud
 *    Uses the local Piper voice from the server when available, otherwise the device voice -
 *    never both: exactly one voice speaks at a time (see `speak`).
 *  - IN : `sttAvailable` tells whether the local server can turn speech into text
 *    (offline Whisper model, see backend/app/services/voice_service.py).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n/I18nContext';

interface Voice {
  speakOnPress: boolean;
  toggleSpeakOnPress: () => void;
  /** speak a line; `queue` waits for the current line to finish instead of interrupting it */
  speak: (text: string, opts?: { queue?: boolean; onEnd?: () => void }) => void;
  canSpeak: boolean;
  sttAvailable: boolean;
  /** natural Piper voice served by the local server (works on tablets without Arabic voices) */
  serverVoice: boolean;
}

const noop = () => {};
const Ctx = createContext<Voice>({ speakOnPress: false, toggleSpeakOnPress: noop, speak: noop, canSpeak: false, sttAvailable: false, serverVoice: false });
const KEY = 'palmind.voice';
const ARABIC = /[؀-ۿ]/;

/** Text a pressed element should say: data-speak > aria-label > visible text. */
export function spokenTextOf(el: Element): string {
  const explicit = el.getAttribute('data-speak') ?? el.getAttribute('aria-label');
  const raw = explicit && explicit.trim() ? explicit : (el as HTMLElement).innerText ?? el.textContent ?? '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 300);
}

export function VoiceProvider({ children }: { children: ReactNode }) {
  const { lang } = useI18n();
  const browserVoice = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [serverVoice, setServerVoice] = useState(false);
  const [serverVoices, setServerVoices] = useState<string[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canSpeak = browserVoice || serverVoice;
  const [speakOnPress, setSpeakOnPress] = useState<boolean>(() => {
    try {
      return localStorage.getItem(KEY) === 'on';
    } catch {
      return false;
    }
  });
  const [sttAvailable, setSttAvailable] = useState(false);
  const [ready, setReady] = useState(false);

  const speakWithBrowser = useCallback(
    (text: string) => {
      if (!browserVoice || !text) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      // pick the language from the text itself so mixed AR/EN content sounds right
      u.lang = ARABIC.test(text) ? 'ar-SA' : lang === 'ar' && !/[a-z]/i.test(text) ? 'ar-SA' : 'en-US';
      const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(u.lang.slice(0, 2)));
      if (voice) u.voice = voice;
      u.rate = 0.95;
      window.speechSynthesis.speak(u);
    },
    [browserVoice, lang],
  );

  // ---- one voice at a time -------------------------------------------------------
  // Every call gets a ticket; only the newest ticket may produce sound. This prevents the
  // "two speakers" problem: an interrupted server request must never fall back to the device
  // voice, a repeated line (React dev double-render, click + guide) is spoken once, and lines
  // requested before we know which engine to use wait for it instead of using the wrong voice.
  const ticket = useRef(0);
  const statusKnown = useRef(false);
  const waiting = useRef<{ text: string; queue: boolean } | null>(null);
  const last = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const queueRef = useRef<string[]>([]);
  const playingRef = useRef(false);

  const playNow = useCallback(
    (text: string, onEnd: () => void) => {
      const my = ++ticket.current;
      const textLang = ARABIC.test(text) ? 'ar' : /[a-z]/i.test(text) ? 'en' : lang;
      audioRef.current?.pause();
      if (browserVoice) window.speechSynthesis.cancel();
      playingRef.current = true;
      const done = () => {
        if (my !== ticket.current) return;
        playingRef.current = false;
        onEnd();
      };
      if (serverVoice && serverVoices.includes(textLang)) {
        const audio = new Audio(`/api/voice/speak?lang=${textLang}&text=${encodeURIComponent(text.slice(0, 600))}`);
        audioRef.current = audio;
        audio.onended = done;
        audio.play().catch((err: unknown) => {
          const superseded = my !== ticket.current || (err instanceof DOMException && err.name === 'AbortError');
          if (superseded) return; // a newer line took over - stay silent
          speakWithBrowser(text); // server really unreachable -> device voice, once
          done();
        });
        return;
      }
      speakWithBrowser(text);
      if (browserVoice) {
        const poll = window.setInterval(() => {
          if (my !== ticket.current || !window.speechSynthesis.speaking) {
            window.clearInterval(poll);
            done();
          }
        }, 250);
      } else done();
    },
    [browserVoice, serverVoice, serverVoices, lang, speakWithBrowser],
  );

  const playNext = useCallback(() => {
    const next = queueRef.current.shift();
    if (next) playNow(next, playNext);
  }, [playNow]);

  const speak = useCallback(
    (text: string, opts: { queue?: boolean; onEnd?: () => void } = {}) => {
      if (!text) return;
      const now = Date.now();
      if (last.current.text === text && now - last.current.at < 1500) return; // same line twice
      last.current = { text, at: now };
      if (!statusKnown.current) {
        waiting.current = { text, queue: !!opts.queue }; // decide the engine first
        return;
      }
      if (opts.queue && playingRef.current) {
        queueRef.current.push(text);
        return;
      }
      queueRef.current = [];
      playNow(text, () => {
        opts.onEnd?.();
        playNext();
      });
    },
    [playNow, playNext],
  );

  useEffect(() => {
    try {
      localStorage.setItem(KEY, speakOnPress ? 'on' : 'off');
    } catch {
      /* ignore */
    }
    if (!speakOnPress) return;
    const onClick = (e: MouseEvent) => {
      const target = (e.target as Element | null)?.closest('button, a, [role="radio"], [role="button"], [data-speak]');
      if (!target || target.closest('[data-no-speak]')) return;
      speak(spokenTextOf(target));
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [speakOnPress, speak]);

  useEffect(() => {
    let alive = true;
    fetch('/api/voice/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (!alive) return;
        setSttAvailable(Boolean(s?.available));
        setServerVoice(Boolean(s?.tts_available));
        setServerVoices(Array.isArray(s?.tts_voices) ? s.tts_voices : []);
      })
      .catch(() => alive && setSttAvailable(false))
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  // once we know which engine to use, say the line that was waiting for it
  useEffect(() => {
    if (!ready) return;
    statusKnown.current = true;
    const w = waiting.current;
    waiting.current = null;
    if (w) {
      last.current = { text: '', at: 0 };
      speak(w.text, { queue: w.queue });
    }
  }, [ready, speak]);

  const value = useMemo<Voice>(
    () => ({ speakOnPress, toggleSpeakOnPress: () => setSpeakOnPress((v) => !v), speak, canSpeak, sttAvailable, serverVoice }),
    [speakOnPress, speak, canSpeak, sttAvailable, serverVoice],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useVoice = () => useContext(Ctx);
