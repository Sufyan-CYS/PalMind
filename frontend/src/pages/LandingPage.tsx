import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CityView } from '../components/city/CityView';
import { GuideCoach } from '../components/guide/GuideCoach';
import { voiceLine } from '../components/guide/voiceLines';
import { WelcomeOverlay } from '../components/guide/WelcomeOverlay';
import { useCityLabels } from '../components/city/useCityLabels';
import { FullscreenToggle, LanguageToggle } from '../components/ui/Controls';
import { Logo } from '../components/ui/Logo';
import { useI18n } from '../i18n/I18nContext';
import type { Messages } from '../i18n/messages';

const STEPS: { title: keyof Messages; body: keyof Messages; focus: string | null; zoom: number }[] = [
  { title: 'step1', body: 'step1d', focus: 'passport', zoom: 2.3 },
  { title: 'step2', body: 'step2d', focus: 'grade-3', zoom: 1.9 },
  { title: 'step3', body: 'step3d', focus: 'lab', zoom: 2.2 },
  { title: 'step4', body: 'step4d', focus: 'hub', zoom: 1.7 },
];

const VALUES: { k: keyof Messages; d: keyof Messages; color: string }[] = [
  { k: 'v1', d: 'v1d', color: '#2a9690' },
  { k: 'v2', d: 'v2d', color: '#e8ae45' },
  { k: 'v3', d: 'v3d', color: '#5866a8' },
  { k: 'v4', d: 'v4d', color: '#f3f0e6' },
];

/** Public landing page: the animated city with a scroll-driven camera tour (like a product film). */
export default function LandingPage() {
  const { t, dir, lang } = useI18n();
  // first visit: animated welcome, then a guide pointing at the student login button
  const [welcome, setWelcome] = useState(() => {
    try {
      return localStorage.getItem('palmind.welcomed') !== '1';
    } catch {
      return true;
    }
  });
  const [guide, setGuide] = useState(false);
  const { labels, gradeLabel, gameLabel } = useCityLabels();
  const tourRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(-1);

  useEffect(() => {
    const onScroll = () => {
      const el = tourRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      const progress = Math.min(1, Math.max(0, -rect.top / Math.max(total, 1)));
      const s = rect.top > -window.innerHeight * 0.25 ? -1 : Math.min(STEPS.length - 1, Math.floor(progress * STEPS.length));
      setStep(s);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const active = step >= 0 ? STEPS[step] : null;

  return (
    <div className="bg-navy-night">
      {welcome && (
        <WelcomeOverlay
          onDone={() => {
            try {
              localStorage.setItem('palmind.welcomed', '1');
            } catch {
              /* ignore */
            }
            setWelcome(false);
            setGuide(true);
          }}
        />
      )}
      {guide && !welcome && (
        <GuideCoach target='[data-guide="student-login"]' text={voiceLine('landingPoint', lang)} speakKey="landing" onClose={() => setGuide(false)} />
      )}
      {/* fixed header */}
      <header className="fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 py-3 sm:px-8">
        <nav className="hidden gap-6 text-xs font-semibold tracking-widest text-cream/80 uppercase md:flex">
          <a href="#tour" className="hover:text-orange">{t('ourStory')}</a>
          <a href="#mission" className="hover:text-orange">{t('ourMission')}</a>
        </nav>
        <Link to="/" aria-label="PalMind home" className="md:absolute md:left-1/2 md:-translate-x-1/2">
          <Logo size={38} />
        </Link>
        <div className="flex items-center gap-2">
          <FullscreenToggle />
          <LanguageToggle />
          <Link to="/admin/login" className="btn btn-ghost !py-2 text-xs">{t('adminLogin')}</Link>
          <button className="btn btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setGuide(true)} aria-label={t('howToEnter')}>❔</button>
          <Link to="/login" data-guide="student-login" className="btn btn-primary !py-2 text-xs">{t('studentLogin')}</Link>
        </div>
      </header>

      {/* scroll tour: the city stays pinned while the camera moves */}
      <section id="tour" ref={tourRef} className="relative" style={{ height: '520vh' }}>
        <div className="sticky top-0 h-screen overflow-hidden">
          <div className="absolute inset-0">
            <CityView labels={labels} gradeLabel={gradeLabel} gameLabel={gameLabel} focus={active?.focus ?? null} zoom={active?.zoom} showLabels={step >= 0} rest={{ y: 110, scale: 0.92 }} />
          </div>
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-navy-night/90 via-transparent via-40% to-navy-night/70" />

          {/* hero copy */}
          <div className={`absolute inset-x-0 top-20 px-4 text-center transition-all duration-700 sm:top-24 ${step >= 0 ? 'pointer-events-none -translate-y-10 opacity-0' : 'opacity-100'}`}>
            <h1 className="fade-up text-4xl font-black tracking-tight text-cream drop-shadow-[0_4px_18px_rgba(0,0,0,.8)] sm:text-6xl">
              {t('tagline')}
            </h1>
            <p className="fade-up mx-auto mt-3 max-w-xl text-sm text-cream/85 drop-shadow-[0_2px_8px_rgba(0,0,0,.9)] sm:text-base" style={{ animationDelay: '.2s' }}>
              {t('heroSub')}
            </p>
            <div className="fade-up pointer-events-auto mt-6 flex justify-center gap-3" style={{ animationDelay: '.35s' }}>
              <Link to="/login" className="btn btn-primary">{t('startNow')}</Link>
              <a href="#mission" className="btn btn-ghost">{t('ourMission')}</a>
            </div>
          </div>
          <a href="#tour-steps" className={`absolute bottom-6 left-1/2 -translate-x-1/2 border-b border-cream/40 pb-1 text-[11px] tracking-[0.25em] text-cream/80 uppercase transition-opacity ${step >= 0 ? 'opacity-0' : 'opacity-100'}`}>
            {t('scrollHint')} ↓
          </a>

          {/* process steps (bottom corner, like a film caption) */}
          <ol id="tour-steps" className={`absolute bottom-6 max-w-sm space-y-3 px-4 transition-opacity duration-500 sm:bottom-10 ${dir === 'rtl' ? 'right-2 sm:right-8' : 'left-2 sm:left-8'} ${step >= 0 ? 'opacity-100' : 'opacity-0'}`}>
            {STEPS.map((s, k) => (
              <li key={s.title} className="flex gap-3">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold transition ${k === step ? 'bg-cream text-navy' : 'text-cream/60'}`}>
                  {String(k + 1).padStart(2, '0')}
                </span>
                <div>
                  <p className={`font-semibold transition ${k === step ? 'text-lg text-cream' : 'text-sm text-cream/60'}`}>{t(s.title)}</p>
                  <p className={`overflow-hidden text-sm leading-relaxed text-cream/75 transition-all duration-500 ${k === step ? 'mt-1 max-h-40 opacity-100' : 'max-h-0 opacity-0'}`}>{t(s.body)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* mission / brand values */}
      <section id="mission" className="relative bg-navy px-4 py-20 sm:px-8">
        <div className="mx-auto grid max-w-6xl items-center gap-12 md:grid-cols-2">
          <div className="flex flex-col items-center gap-6">
            <div className="float-logo"><Logo size={140} withText={false} /></div>
            <Logo size={64} withText arabic className="scale-110" />
          </div>
          <div>
            <h2 className="text-4xl font-black text-cream">{t('valuesTitle')}</h2>
            <p className="mt-4 text-lg leading-relaxed text-cream/80">{t('valuesText')}</p>
            <hr className="my-8 border-white/15" />
            <ul className="space-y-6">
              {VALUES.map((v, k) => (
                <li key={v.k} className="fade-up flex items-center gap-4" style={{ animationDelay: `${k * 0.1}s` }}>
                  <span className="h-12 w-12 shrink-0 rounded-xl shadow-lg" style={{ background: v.color }} />
                  <div>
                    <p className="text-xl font-bold">{t(v.k)}</p>
                    <p className="text-cream/70">{t(v.d)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-10 flex flex-wrap gap-3">
              <Link to="/login" className="btn btn-primary">{t('studentLogin')}</Link>
              <Link to="/admin/login" className="btn btn-ghost">{t('adminLogin')}</Link>
            </div>
          </div>
        </div>
        <p className="mt-16 text-center text-xs text-cream/40">© PalMind · {t('arabicName')} · <Link to="/privacy" className="underline hover:text-cream">الخصوصية وموافقة الأهل</Link></p>
      </section>
    </div>
  );
}
