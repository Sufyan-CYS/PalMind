import { useEffect, useState } from 'react';
import { useConnectivity } from '../../context/ConnectivityContext';
import { usePower, type PowerPref } from '../../context/PowerContext';
import { useVoice } from '../../context/VoiceContext';
import { voiceLine } from '../guide/voiceLines';
import { useI18n } from '../../i18n/I18nContext';

export function LanguageToggle({ className = '' }: { className?: string }) {
  const { lang, toggle } = useI18n();
  return (
    <button className={`btn btn-ghost !px-3 !py-1.5 ${className}`} onClick={toggle} aria-label="Switch language">
      {lang === 'ar' ? 'EN' : 'عربي'}
    </button>
  );
}

type FsDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

function fullscreenElement(): Element | null {
  const d = document as FsDocument;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

/** Whole-screen mode for the class screen or projector (Esc or the same button leaves it). */
export function FullscreenToggle({ className = '' }: { className?: string }) {
  const { lang } = useI18n();
  const [on, setOn] = useState(() => typeof document !== 'undefined' && fullscreenElement() !== null);
  useEffect(() => {
    const sync = () => setOn(fullscreenElement() !== null);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);
  const d = document as FsDocument;
  if (!(d.fullscreenEnabled || d.webkitFullscreenEnabled)) return null; // e.g. iPhone Safari
  const ar = lang === 'ar';
  const label = on ? (ar ? 'الخروج من ملء الشاشة' : 'Exit full screen') : ar ? 'ملء الشاشة' : 'Full screen';
  const toggle = async () => {
    try {
      if (fullscreenElement()) await (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
      else {
        const el = document.documentElement as FsElement;
        await (el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.());
      }
    } catch {
      /* the browser refused (no user gesture, or blocked by policy): nothing to do */
    }
  };
  return (
    <button
      className={`btn !px-3 !py-1.5 ${on ? 'btn-teal' : 'btn-ghost'} ${className}`}
      onClick={() => void toggle()}
      aria-pressed={on}
      aria-label={label}
      title={label}
    >
      {on ? '🗗' : '⛶'}
    </button>
  );
}

/** Turns "speak on press" on/off: every pressed button, option or link is read aloud. */
export function VoiceToggle({ className = '' }: { className?: string }) {
  const { speakOnPress, toggleSpeakOnPress, canSpeak, speak } = useVoice();
  const { t, lang } = useI18n();
  if (!canSpeak) return null;
  return (
    <button
      className={`btn !px-3 !py-1.5 ${speakOnPress ? 'btn-teal' : 'btn-ghost'} ${className}`}
      onClick={() => {
        if (!speakOnPress) speak(voiceLine('voiceOn', lang));
        else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        toggleSpeakOnPress();
      }}
      aria-pressed={speakOnPress}
      aria-label={speakOnPress ? t('voiceOn') : t('voiceOff')}
      title={speakOnPress ? t('voiceOn') : t('voiceOff')}
      data-no-speak
    >
      {speakOnPress ? '🔊' : '🔈'}
    </button>
  );
}

export function ConnectionBadge() {
  const { serverOnline, pending, syncNow } = useConnectivity();
  const { t } = useI18n();
  if (serverOnline && pending === 0) {
    return (
      <span className="chip !bg-teal/20 text-teal-glow" title={t('online')}>
        <span className="h-2 w-2 animate-pulse rounded-full bg-teal-glow" /> {t('online')}
      </span>
    );
  }
  return (
    <button className="chip !bg-orange/20 text-orange" onClick={() => void syncNow()} title={t('retry')}>
      <span className="h-2 w-2 rounded-full bg-orange" />
      {serverOnline ? '' : t('offline')} {pending > 0 && `· ${pending} ${t('pending')}`}
    </button>
  );
}

export function Stars({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n}`}
          className={`text-2xl transition ${n <= value ? 'scale-110 text-orange' : 'text-cream/25'}`}
          onClick={() => onChange?.(n)}
        >
          ★
        </button>
      ))}
    </div>
  );
}

/** «وضع توفير الطاقة»: cycles تلقائي → مفعّل → مطفي (auto turns on at 30% battery or less, not charging). */
export function PowerToggle({ className = '' }: { className?: string }) {
  const { powerSave, pref, setPref, battery } = usePower();
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const next: Record<PowerPref, PowerPref> = { auto: 'on', on: 'off', off: 'auto' };
  const prefText = ar
    ? { auto: 'تلقائي (تحت 30٪)', on: 'مفعّل', off: 'مطفي' }[pref]
    : { auto: 'auto (below 30%)', on: 'on', off: 'off' }[pref];
  const batteryText = battery ? ` · ${Math.round(battery.level * 100)}%${battery.charging ? ' ⚡' : ''}` : '';
  const label = `${ar ? 'توفير الطاقة' : 'Power save'}: ${prefText}${batteryText}`;
  return (
    <button
      className={`btn !px-3 !py-1.5 ${powerSave ? 'btn-teal' : 'btn-ghost'} ${className}`}
      onClick={() => setPref(next[pref])}
      aria-pressed={powerSave}
      aria-label={label}
      title={label}
      data-no-speak
    >
      {powerSave ? '🔋' : '⚡'}
      {pref === 'auto' && <span className="ms-0.5 text-[10px] opacity-70">A</span>}
    </button>
  );
}
