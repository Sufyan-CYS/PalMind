import { useEffect, useState } from 'react';
import logoMarkDark from '../../assets/logo-mark-dark.png';
import { useVoice } from '../../context/VoiceContext';
import { useI18n } from '../../i18n/I18nContext';
import { voiceLine } from './voiceLines';

/**
 * Animated welcome shown when the site opens. Browsers only allow sound after a tap,
 * so the start button is also what unlocks the spoken welcome.
 */
export function WelcomeOverlay({ onDone }: { onDone: () => void }) {
  const { lang } = useI18n();
  const { speak } = useVoice();
  const [leaving, setLeaving] = useState(false);
  const title = voiceLine('welcome', lang);
  const sub = voiceLine('welcomeSub', lang);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finish(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = (withVoice: boolean) => {
    if (withVoice) speak(`${title} ${sub}`);
    setLeaving(true);
    window.setTimeout(onDone, 650);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`fixed inset-0 z-[70] flex items-center justify-center overflow-hidden bg-navy-night/85 backdrop-blur-md transition-opacity duration-700 ${leaving ? 'opacity-0' : 'opacity-100'}`}
      data-no-speak
    >
      {/* drifting light particles */}
      {Array.from({ length: 28 }).map((_, k) => (
        <span
          key={k}
          className="welcome-spark absolute h-1.5 w-1.5 rounded-full"
          style={{
            left: `${(k * 37) % 100}%`,
            top: `${(k * 61) % 100}%`,
            background: ['#47d6cc', '#e8ae45', '#5866a8', '#f3f0e6'][k % 4],
            animationDelay: `${(k % 9) * 0.45}s`,
            animationDuration: `${6 + (k % 5)}s`,
          }}
        />
      ))}
      <div className={`relative px-6 text-center ${leaving ? 'welcome-out' : ''}`}>
        <div className="welcome-logo mx-auto mb-6 flex h-40 w-40 items-center justify-center rounded-full bg-navy/70 shadow-[0_0_90px_rgba(71,214,204,.45)] ring-2 ring-teal-glow/60">
          <img src={logoMarkDark} alt="PalMind" className="h-24 w-auto" />
        </div>
        <h1 className="welcome-line text-3xl font-black text-cream sm:text-5xl" style={{ animationDelay: '.5s' }}>
          {title} <span className="welcome-wave inline-block">👋</span>
        </h1>
        <p className="welcome-line mx-auto mt-4 max-w-xl text-lg text-cream/85" style={{ animationDelay: '.9s' }}>
          {sub}
        </p>
        <div className="welcome-line mt-8 flex flex-wrap justify-center gap-3" style={{ animationDelay: '1.3s' }}>
          <button className="btn btn-primary welcome-cta !px-8 !py-3 text-lg" onClick={() => finish(true)} autoFocus>
            {lang === 'ar' ? 'يلّا نبلّش ▶' : "Let's start ▶"}
          </button>
          <button className="btn btn-ghost" onClick={() => finish(false)}>
            {lang === 'ar' ? 'تخطّي' : 'Skip'}
          </button>
        </div>
      </div>
    </div>
  );
}
