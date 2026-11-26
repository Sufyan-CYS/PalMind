import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { type Slot } from '../../components/city/CityScene';
import { CityView } from '../../components/city/CityView';
import { useCityLabels } from '../../components/city/useCityLabels';
import { ProgressRing, SkeletonGrid } from '../../components/ui/States';
import { useAuth } from '../../context/AuthContext';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import { supportApi } from '../../services/support';
import { OliveTree } from './support/OliveTree';
import { MoodCheckin } from './support/Wellbeing';

const ROUTES: Record<string, string> = {
  game: '/app/games',
  hub: '/app/path',
  library: '/app/books',
  lab: '/app/labs',
  arcade: '/app/games',
  passport: '/app/passport',
  mentor: '/app/mentor',
};

/** Student home: the interactive city. Your grade's building glows; click it to enter. */
export default function CityHome() {
  const { user } = useAuth();
  const { t, L, dir, lang } = useI18n();
  const { labels, gradeLabel, gameLabel } = useCityLabels();
  const navigate = useNavigate();
  const myGrade = user?.grade_number ?? null;
  const [focus, setFocus] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const subjects = useApi(() => studentApi.subjects(), []);
  const path = useApi(() => studentApi.path(), []);
  const passport = useApi(() => studentApi.passport(), []);
  const games = useApi(() => studentApi.games(), []);
  const placement = useApi(() => supportApi.placementStatus(), []);
  const tree = useApi(() => supportApi.tree(), []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const select = (s: Slot) => {
    if (s.kind === 'grade') {
      if (s.grade !== myGrade) {
        setFocus(s.id);
        setPanelOpen(false);
        setToast(`${gradeLabel(s.grade!)} — ${t('notYourGrade')}`);
        return;
      }
      setFocus(s.id);
      window.setTimeout(() => setPanelOpen(true), 700);
      return;
    }
    if (s.kind === 'game') {
      // each game hall opens this grade's game assigned to that hall
      const game = games.data?.find((g) => g.building_slot === s.gameSlot);
      setPanelOpen(false);
      setFocus(s.id);
      if (!game) {
        setToast(`${gameLabel(s.gameSlot!)} — ${t('noGameHere')}`);
        return;
      }
      window.setTimeout(() => navigate(`/app/games/${game.id}`), 1000);
      return;
    }
    setPanelOpen(false);
    setFocus(s.id);
    window.setTimeout(() => navigate(ROUTES[s.kind]), 1000); // fly in, then open
  };

  const focusStep = path.data?.steps.find((s) => s.status === 'review' || s.status === 'next');

  return (
    <div className="relative h-[100svh] overflow-hidden">
      <div className="absolute inset-0">
        <CityView allowToggle
          labels={labels}
          gradeLabel={gradeLabel}
          gameLabel={gameLabel}
          highlightGrade={myGrade}
          focus={focus}
          zoom={2.4}
          interactive
          onSelect={select}
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-navy-night/90 to-transparent" />

      {/* welcome + today's focus */}
      <div className={`absolute top-16 z-10 w-[min(92vw,22rem)] space-y-3 ${dir === 'rtl' ? 'right-3 sm:right-6' : 'left-3 sm:left-6'}`}>
        <div className="card fade-up p-4">
          <div className="flex items-center gap-3">
            <span className="text-4xl">{user?.avatar?.emoji}</span>
            <div className="min-w-0">
              <p className="truncate font-bold">{user?.display_name}</p>
              <p className="text-xs text-cream/60">{myGrade ? gradeLabel(myGrade) : ''}</p>
            </div>
            {passport.data && (
              <div className="ms-auto text-center">
                <p className="text-lg font-black text-orange">{passport.data.points}</p>
                <p className="text-[10px] text-cream/60">{t('points')} · {t('level')} {passport.data.level}</p>
              </div>
            )}
          </div>
        </div>
        {focusStep && (
          <Link to={`/app/lessons/${focusStep.lesson.id}`} className="card fade-up block p-4 transition hover:border-teal-glow" style={{ animationDelay: '.15s' }}>
            <p className="text-xs font-semibold text-teal-glow">🧭 {t('todaysFocus')}</p>
            <p className="mt-1 font-bold">{focusStep.subject_icon} {L(focusStep.lesson, 'title')}</p>
            <p className="mt-1 text-xs text-cream/70">{L(focusStep, 'reason')}</p>
          </Link>
        )}
        {placement.data?.needs_placement && (
          <Link to="/app/return" className="card fade-up block border-orange/50 p-4 transition hover:border-orange" style={{ animationDelay: '.2s' }}>
            <p className="text-xs font-semibold text-orange">🧭 {lang === 'ar' ? 'أهلا برجعتك!' : 'Welcome back!'}</p>
            <p className="mt-1 font-bold">{lang === 'ar' ? 'اختبار العودة: خلّينا نعرف وين وصلت' : "Welcome-back check: let's see where you are"}</p>
          </Link>
        )}
        {tree.data && !focus && (
          <Link to="/app/passport" className="block" aria-label={lang === 'ar' ? 'شجرة زيتون الصف' : 'Class olive tree'}>
            <OliveTree tree={tree.data} compact />
          </Link>
        )}
        {!focus && (
          <div className="fade-up flex flex-wrap gap-2">
            <Link to="/app/calm" className="btn btn-ghost !py-1.5 text-xs">🕊️ {lang === 'ar' ? 'ركن الأمان' : 'Safe corner'}</Link>
            <Link to="/app/journal" className="btn btn-ghost !py-1.5 text-xs">📔 {lang === 'ar' ? 'دفتري' : 'Journal'}</Link>
            <Link to="/app/reading" className="btn btn-ghost !py-1.5 text-xs">📖 {lang === 'ar' ? 'اقرأ بصوتك' : 'Read aloud'}</Link>
            <Link to="/app/adventure" className="btn btn-ghost !py-1.5 text-xs">🗺️ {lang === 'ar' ? 'مغامرتي' : 'Adventure'}</Link>
          </div>
        )}
        {focus && (
          <button className="btn btn-ghost fade-up !py-1.5 text-xs" onClick={() => { setFocus(null); setPanelOpen(false); }}>
            ⤢ {t('home')}
          </button>
        )}
      </div>

      {/* grade panel: subjects of the student's grade */}
      <aside
        className={`absolute bottom-0 z-20 max-h-[70%] w-full overflow-y-auto p-3 transition-all duration-500 sm:top-16 sm:bottom-auto sm:max-h-[calc(100%-5rem)] sm:w-[26rem] ${
          dir === 'rtl' ? 'sm:left-4' : 'sm:right-4'
        } ${panelOpen ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-8 opacity-0'}`}
        aria-hidden={!panelOpen}
      >
        <div className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-teal-glow">🏫 {t('gradeBuilding')}</p>
              <h2 className="text-xl font-black">{myGrade ? gradeLabel(myGrade) : ''}</h2>
            </div>
            <button className="btn btn-ghost !px-3 !py-1" onClick={() => setPanelOpen(false)} aria-label={t('close')}>✕</button>
          </div>
          <h3 className="mb-2 text-sm font-semibold text-cream/70">{t('subjects')}</h3>
          {subjects.loading && <SkeletonGrid count={2} />}
          <ul className="space-y-3">
            {subjects.data?.map((s, k) => (
              <li key={s.id} className="fade-up" style={{ animationDelay: `${k * 0.08}s` }}>
                <Link to={`/app/subjects/${s.id}`} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 transition hover:-translate-y-0.5 hover:border-orange/60">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl text-2xl" style={{ background: `${s.color}55` }}>{s.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{L(s, 'name')}</p>
                    <p className="text-xs text-cream/60">{s.completed_count}/{s.lessons_count} {t('lessons')}</p>
                  </div>
                  <ProgressRing value={s.lessons_count ? s.completed_count / s.lessons_count : 0} size={46} stroke={5} color={s.color === '#163847' ? '#f3f0e6' : s.color} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* hint */}
      {!focus && (
        <p className="fade-up pointer-events-none absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full bg-navy-night/80 px-4 py-2 text-center text-xs text-cream/80 xl:bottom-6">
          ✨ {myGrade ? `${t('yourGrade')}: ${gradeLabel(myGrade)}` : ''} — {t('openSubject')}
        </p>
      )}

      <MoodCheckin />
      {toast && (
        <div role="status" className="fade-up absolute bottom-24 left-1/2 z-30 w-[90%] max-w-md -translate-x-1/2 rounded-2xl border border-orange/40 bg-navy-night/95 px-4 py-3 text-center text-sm xl:bottom-10">
          {toast}
        </div>
      )}
    </div>
  );
}
