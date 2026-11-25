import { useMemo, useState } from 'react';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import type { Experiment } from '../../../services/types';
import type { LabOutcome } from '../LabPage';

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const arNum = (n: number) => String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);

interface Round { a: number; b: number }

function makeRounds(mode: string, max: number, seed: number): Round[] {
  let s = seed;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: 5 }, () => {
    if (mode === 'build') return { a: 1 + Math.floor(r() * max), b: 0 };
    const a = 1 + Math.floor(r() * (max - 1));
    const b = mode === 'add' ? 1 + Math.floor(r() * (max - a)) : 1 + Math.floor(r() * a);
    return { a, b };
  });
}

/** Hands-on counting with a ten-frame: build a number, add, or take away. */
export function MathLab({ experiment, onOutcome }: { experiment: Experiment; onOutcome: (o: LabOutcome) => void }) {
  const { t, lang } = useI18n();
  const { speak } = useVoice();
  const mode = String(experiment.config.mode ?? 'build');
  const max = Number(experiment.config.max ?? 9);
  const emoji = String(experiment.config.emoji ?? '🍎');
  const rounds = useMemo(() => makeRounds(mode, max, experiment.id * 7 + 3), [mode, max, experiment.id]);
  const [k, setK] = useState(0);
  const [placed, setPlaced] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [score, setScore] = useState<boolean[]>([]);
  const [feedback, setFeedback] = useState<'ok' | 'bad' | null>(null);
  const round = rounds[Math.min(k, rounds.length - 1)];
  const finished = score.length >= rounds.length;
  const num = (n: number) => (lang === 'ar' ? arNum(n) : String(n));

  const target = mode === 'build' ? round.a : mode === 'add' ? round.a + round.b : round.a - round.b;
  const prompt =
    mode === 'build' ? `${t('mathBuild')} ${num(round.a)}` : mode === 'add' ? `${num(round.a)} + ${num(round.b)} = ؟` : `${num(round.a)} − ${num(round.b)} = ؟`;

  const submit = (value: number) => {
    const ok = value === target;
    setFeedback(ok ? 'ok' : 'bad');
    speak(ok ? t('traceGreat') : t('traceAgain'));
    if (!ok) return;
    const next = [...score, true];
    window.setTimeout(() => {
      setScore(next);
      setFeedback(null);
      setPlaced(0);
      setAnswer(null);
      setK((x) => x + 1);
      if (next.length >= rounds.length) onOutcome({ observations: { mode, rounds: rounds.length }, success: true });
    }, 900);
  };

  // counters shown in the ten-frame
  const cells = Array.from({ length: 10 }, (_, i) => {
    if (mode === 'build') return i < placed ? 'a' : '';
    if (mode === 'add') return i < round.a ? 'a' : i < round.a + round.b ? 'b' : '';
    return i < round.a ? (i >= round.a - round.b ? 'gone' : 'a') : '';
  });

  if (finished) return <p className="py-10 text-center text-2xl font-bold text-teal-glow">🌟 {t('success')}</p>;

  return (
    <div className="space-y-5 text-center" dir="ltr">
      <p className="text-3xl font-black" dir="auto">{prompt}</p>
      <div className="mx-auto grid max-w-md grid-cols-5 gap-2 rounded-2xl border-4 border-cream/30 bg-navy-deep/60 p-3">
        {cells.map((c, i) => (
          <button
            key={`${k}-${i}`}
            disabled={mode !== 'build'}
            onClick={() => setPlaced(c ? i : i + 1)}
            className={`flex aspect-square items-center justify-center rounded-xl border border-white/10 text-3xl transition ${c === 'b' ? 'bg-indigo/40' : c === 'a' ? 'bg-teal/30' : 'bg-white/5'} ${c === 'gone' ? 'translate-y-[-14px] opacity-25' : ''}`}
            style={{ transitionDelay: `${i * 60}ms` }}
            aria-label={`cell ${i + 1}`}
          >
            {c && <span className="fade-up">{c === 'b' ? '🍊' : emoji}</span>}
          </button>
        ))}
      </div>
      {mode === 'build' ? (
        <button className="btn btn-primary" onClick={() => submit(placed)}>{t('checkWord')} ({num(placed)})</button>
      ) : (
        <div className="flex flex-wrap justify-center gap-2">
          {Array.from({ length: max + 1 }, (_, n) => (
            <button key={n} onClick={() => { setAnswer(n); submit(n); }}
              className={`h-12 w-12 rounded-xl text-xl font-bold transition hover:scale-110 ${answer === n ? (feedback === 'ok' ? 'bg-teal-glow text-navy' : 'bg-red-500/60') : 'bg-white/10'}`}>
              {num(n)}
            </button>
          ))}
        </div>
      )}
      {feedback && <p role="status" className={feedback === 'ok' ? 'text-teal-glow' : 'text-orange'}>{feedback === 'ok' ? `✅ ${t('traceGreat')}` : `🔁 ${t('traceAgain')}`}</p>}
      <p className="text-xs text-cream/60">{score.length}/{rounds.length}</p>
    </div>
  );
}
