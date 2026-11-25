import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useRecorder } from '../../components/ui/useRecorder';
import { DataView, SkeletonGrid } from '../../components/ui/States';
import { useVoice } from '../../context/VoiceContext';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { recitationApi, type Recitation, type RecitationResult } from '../../services/recitation';
import { PageHeader } from './PageHeader';

const KIND_ICON: Record<string, string> = { quran: '📗', poem: '🎵', text: '📝' };

function Stars({ level }: { level: number }) {
  return (
    <span aria-label={`level ${level} of 5`} className="tracking-tight">
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= level ? 'text-orange' : 'text-cream/20'}>★</span>
      ))}
    </span>
  );
}

/** List of texts to memorise (Quran, poems, counting...) with level and review reminders. */
export function RecitationsList() {
  const { t, lang } = useI18n();
  const items = useApi(() => recitationApi.list(), []);
  return (
    <div>
      <PageHeader icon="🎙️" title={t('recite')} subtitle={t('reciteIntro')} back="/app" />
      <DataView state={items} skeleton={<SkeletonGrid />}>
        {(list) =>
          list.length === 0 ? (
            <p className="text-cream/60">{t('empty')}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((r, k) => (
                <Link key={r.id} to={`/app/recite/${r.id}`} className="card fade-up block p-5 transition hover:-translate-y-1 hover:border-orange/60" style={{ animationDelay: `${k * 0.05}s` }}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-3xl">{KIND_ICON[r.kind]}</span>
                    {r.progress.due ? <span className="chip !bg-orange/25 text-orange">{t('dueNow')}</span> : <span className="chip">{t('nextReview')}: {r.progress.next_review}</span>}
                  </div>
                  <p className="mt-2 text-lg font-bold">{r.title}</p>
                  <p className="text-xs text-cream/60">{r.subject_icon} {lang === 'ar' ? r.subject_name_ar : r.subject_name_en} · {r.source}</p>
                  <div className="mt-3 flex items-center justify-between text-sm">
                    <Stars level={r.progress.level} />
                    <span className="text-cream/60">{Math.round(r.progress.best_score * 100)}%</span>
                  </div>
                </Link>
              ))}
            </div>
          )
        }
      </DataView>
    </div>
  );
}

/** Learn a text, then recite it from memory while the local AI listens and scores each word. */
export function RecitationPage() {
  const { id } = useParams();
  const itemId = Number(id);
  const item = useApi(() => recitationApi.get(itemId), [itemId]);
  return <DataView state={item}>{(r) => <Reciter item={r} onDone={item.reload} />}</DataView>;
}

function Reciter({ item, onDone }: { item: Recitation; onDone: () => void }) {
  const { t, lang } = useI18n();
  const { speak } = useVoice();
  const [mode, setMode] = useState<'learn' | 'test'>('learn');
  const [hide, setHide] = useState(0); // 0..3 : share of words hidden while learning
  const [line, setLine] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RecitationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useRecorder(item.lines.length > 4 ? 45000 : 25000);
  const isQuran = item.kind === 'quran';
  const rtl = !/^[\x20-\x7e]+$/.test(item.lines.join(''));

  const recite = async () => {
    setError(null);
    setResult(null);
    const blob = await rec.start();
    if (!blob) {
      if (rec.error) setError(t('micDenied'));
      return;
    }
    setBusy(true);
    try {
      const r = await recitationApi.attempt(item.id, blob, line, lang);
      setResult(r);
      speak(r.feedback); // feedback only - never the Quran text itself
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const hidden = useMemo(() => {
    let n = 0;
    return item.lines.map((l) =>
      l.split(' ').map((w) => {
        n++;
        return { w, hide: hide > 0 && w !== '...' && n % 3 < hide };
      }),
    );
  }, [item.lines, hide]);

  return (
    <div>
      <PageHeader icon={KIND_ICON[item.kind]} title={item.title} subtitle={`${item.source} · ${t('level')} ${item.progress.level}/5`} back="/app/recite" />
      <div className="mb-4 flex flex-wrap gap-2">
        <button className={`btn ${mode === 'learn' ? 'btn-teal' : 'btn-ghost'}`} onClick={() => setMode('learn')}>📖 {t('learnMode')}</button>
        <button className={`btn ${mode === 'test' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setMode('test'); setResult(null); }}>🎙️ {t('testMode')}</button>
        {item.has_audio && (
          <audio controls preload="none" className="h-10" src={recitationApi.audioUrl(item.id)} aria-label={t('teacherRecitation')} />
        )}
        {!isQuran && !item.has_audio && (
          <button className="btn btn-ghost" onClick={() => speak(item.lines.join('. ').replace(/\.\.\./g, '،'))}>🔊 {t('listen')}</button>
        )}
      </div>
      {isQuran && !item.has_audio && <p className="mb-3 text-xs text-cream/60">📗 {t('quranNoTts')}</p>}

      {mode === 'learn' ? (
        <div className="card p-6">
          <label className="mb-4 flex items-center gap-3 text-sm">
            {t('hideWords')}
            <input type="range" min={0} max={3} value={hide} onChange={(e) => setHide(Number(e.target.value))} className="w-40 accent-[#e8ae45]" />
          </label>
          <ol className={`space-y-3 text-2xl leading-loose ${isQuran ? 'font-[Amiri,serif]' : ''}`} dir={rtl ? 'rtl' : 'ltr'} data-no-speak>
            {hidden.map((words, k) => (
              <li key={k} className="fade-up" style={{ animationDelay: `${k * 0.06}s` }}>
                {words.map((x, i) => (
                  <span key={i} className={`me-2 inline-block transition ${x.hide ? 'rounded bg-cream/15 text-transparent select-none' : ''}`}>{x.w}</span>
                ))}
                {isQuran && <span className="text-base text-orange"> ﴿{k + 1}﴾</span>}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="card space-y-5 p-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t('reciteWhat')}</span>
            <button className={`chip !py-1 ${line === null ? '!bg-orange !text-navy' : ''}`} onClick={() => setLine(null)}>{t('wholeText')}</button>
            {item.lines.map((_, k) => (
              <button key={k} className={`chip !py-1 ${line === k ? '!bg-orange !text-navy' : ''}`} onClick={() => setLine(k)}>
                {t('line')} {k + 1}
              </button>
            ))}
          </div>
          <div className="flex flex-col items-center gap-3 py-4">
            <button
              onClick={rec.state === 'recording' ? rec.stop : recite}
              disabled={busy}
              className={`relative flex h-28 w-28 items-center justify-center rounded-full text-5xl shadow-xl transition ${rec.state === 'recording' ? 'bg-red-500' : 'bg-teal hover:scale-105'}`}
              aria-label={rec.state === 'recording' ? t('stopRecording') : t('startReciting')}
              aria-pressed={rec.state === 'recording'}
              data-no-speak
            >
              {rec.state === 'recording' && (
                <span className="absolute inset-0 rounded-full border-4 border-red-300" style={{ transform: `scale(${1 + rec.level * 0.6})`, transition: 'transform .08s' }} />
              )}
              {busy ? '⏳' : rec.state === 'recording' ? '⏹' : '🎙️'}
            </button>
            <p className="text-sm text-cream/70">{busy ? t('aiListening') : rec.state === 'recording' ? t('recitingNow') : t('pressToRecite')}</p>
          </div>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          {result && (
            <div className="fade-up space-y-4" data-testid="recitation-result">
              <div className="text-center">
                <p className={`text-5xl font-black ${result.score >= 0.9 ? 'text-teal-glow' : result.score >= 0.7 ? 'text-orange' : 'text-red-300'}`}>{Math.round(result.score * 100)}%</p>
                <p className="mt-1 font-bold">{result.feedback}</p>
                <p className="text-sm text-orange">+{result.points_earned} {t('points')} · <Stars level={result.progress.level} /></p>
              </div>
              <p className="text-2xl leading-loose" dir={rtl ? 'rtl' : 'ltr'} data-no-speak>
                {result.words.map((w, i) => (
                  <span
                    key={i}
                    title={w.status === 'wrong' ? `${t('heard')}: ${w.heard}` : undefined}
                    className={`me-2 inline-block rounded px-1 ${w.status === 'ok' ? 'text-teal-glow' : w.status === 'wrong' ? 'bg-orange/20 text-orange underline decoration-wavy' : 'bg-red-500/15 text-red-300 line-through'}`}
                  >
                    {w.word}
                  </span>
                ))}
              </p>
              <div className="flex flex-wrap justify-center gap-3 text-xs text-cream/70">
                <span><span className="text-teal-glow">■</span> {t('wordOk')}</span>
                <span><span className="text-orange">■</span> {t('wordWrong')}</span>
                <span><span className="text-red-300">■</span> {t('wordMissing')}</span>
              </div>
              {result.new_achievements.map((a) => <p key={a.code} className="text-center">{a.icon} {t('newAchievement')}: {lang === 'ar' ? a.title_ar : a.title_en}</p>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
