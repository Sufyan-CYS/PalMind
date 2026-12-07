import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useVoice } from '../../context/VoiceContext';
import { useI18n } from '../../i18n/I18nContext';
import logoMarkDark from '../../assets/logo-mark-dark.png';

interface Rect { x: number; y: number; w: number; h: number }

/**
 * Animated guide: a floating PalMind mascot with a typed speech bubble, a pulsing
 * ring around the element to use and a bouncing pointing hand. Speaks its line aloud.
 */
export function GuideCoach({
  target,
  text,
  speakKey,
  onClose,
  autoSpeak = true,
}: {
  /** CSS selector of the element to point at (optional) */
  target?: string;
  text: string;
  /** changes whenever the guide should speak again (e.g. the step number) */
  speakKey: string;
  onClose?: () => void;
  autoSpeak?: boolean;
}) {
  const { t, dir } = useI18n();
  const { speak } = useVoice();
  const [rect, setRect] = useState<Rect | null>(null);
  const [typed, setTyped] = useState('');
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem('palmind.guide.muted') === '1';
    } catch {
      return false;
    }
  });
  const frame = useRef<number>();

  // follow the target element (layout, scroll and resize changes)
  const measure = useCallback(() => {
    if (!target) return setRect(null);
    const el = document.querySelector(target);
    if (!el) return setRect(null);
    const r = el.getBoundingClientRect();
    setRect((prev) =>
      prev && Math.abs(prev.x - r.left) < 0.5 && Math.abs(prev.y - r.top) < 0.5 && prev.w === r.width && prev.h === r.height
        ? prev
        : { x: r.left, y: r.top, w: r.width, h: r.height },
    );
  }, [target]);

  useLayoutEffect(() => {
    let alive = true;
    const loop = () => {
      if (!alive) return;
      measure();
      frame.current = window.setTimeout(() => requestAnimationFrame(loop), 120);
    };
    loop();
    return () => {
      alive = false;
      window.clearTimeout(frame.current);
    };
  }, [measure]);

  // typewriter effect + voice for each new line
  useEffect(() => {
    setTyped('');
    let i = 0;
    const id = window.setInterval(() => {
      i += 2;
      setTyped(text.slice(0, i));
      if (i >= text.length) window.clearInterval(id);
    }, 28);
    if (autoSpeak && !muted) speak(text, { queue: true });
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakKey, text]);

  const toggleMute = () => {
    setMuted((m) => {
      try {
        localStorage.setItem('palmind.guide.muted', m ? '0' : '1');
      } catch {
        /* ignore */
      }
      if (m) speak(text);
      return !m;
    });
  };

  const side = dir === 'rtl' ? 'right-3 sm:right-6' : 'left-3 sm:left-6';
  return (
    <>
      {rect && (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[60]">
          <span
            className="guide-ring absolute rounded-2xl"
            style={{ left: rect.x - 8, top: rect.y - 8, width: rect.w + 16, height: rect.h + 16 }}
          />
          <span
            className="guide-hand absolute text-4xl"
            style={{ left: rect.x + rect.w / 2 - 18, top: rect.y + rect.h + 6 }}
          >
            👆
          </span>
        </div>
      )}
      <div
        role="status"
        aria-live="polite"
        className={`guide-pop fixed bottom-20 z-[61] flex max-w-[min(92vw,26rem)] items-end gap-2 xl:bottom-6 ${side}`}
        data-no-speak
      >
        <div className="guide-mascot shrink-0">
          <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-navy shadow-[0_0_30px_rgba(71,214,204,.55)] ring-2 ring-teal-glow">
            <img src={logoMarkDark} alt="" className="h-9 w-auto" />
          </span>
        </div>
        <div className="relative rounded-2xl rounded-be-sm border border-teal-glow/40 bg-cream p-3 text-navy shadow-2xl">
          <p className="min-h-10 text-[15px] leading-relaxed font-semibold">{typed}<span className="guide-caret">▍</span></p>
          <div className="mt-2 flex gap-2">
            <button className="rounded-full bg-navy/10 px-2.5 py-1 text-xs font-bold" onClick={() => speak(text)} aria-label={t('readAloud')}>
              🔊 {t('readAloud')}
            </button>
            <button className="rounded-full bg-navy/10 px-2.5 py-1 text-xs" onClick={toggleMute} aria-pressed={muted}>
              {muted ? '🔈' : '🔇'}
            </button>
            {onClose && (
              <button className="ms-auto rounded-full bg-navy/10 px-2.5 py-1 text-xs" onClick={onClose} aria-label={t('close')}>
                ✕
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
