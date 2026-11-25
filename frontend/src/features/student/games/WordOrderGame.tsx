import { useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import type { GameFinish } from '../GamePlayPage';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Rebuild each word from its scrambled letters. */
export function WordOrderGame({ config, onFinish }: { config: Record<string, unknown>; onFinish: (f: GameFinish) => void }) {
  const { t } = useI18n();
  const words = (config.words as string[]) ?? [];
  const rtl = Boolean(config.rtl);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [status, setStatus] = useState<'ok' | 'bad' | null>(null);
  const start = useRef(Date.now());
  const word = words[index] ?? '';
  const letters = useMemo(() => {
    const chars = Array.from(word);
    let s = shuffle(chars);
    if (chars.length > 1 && s.join('') === word) s = shuffle(chars);
    return s;
  }, [word]);

  if (index >= words.length) {
    return <p className="py-8 text-center text-2xl font-bold">{t('gameOver')} — {score}/{words.length}</p>;
  }

  const attempt = picked.map((k) => letters[k]).join('');
  const check = () => {
    const ok = attempt === word;
    setStatus(ok ? 'ok' : 'bad');
    const nextScore = score + (ok ? 1 : 0);
    if (ok) setScore(nextScore);
    window.setTimeout(() => {
      setStatus(null);
      setPicked([]);
      if (index + 1 >= words.length) onFinish({ score: nextScore, max: words.length, seconds: (Date.now() - start.current) / 1000 });
      setIndex((i) => i + 1);
    }, 900);
  };

  return (
    <div className="text-center">
      <p className="mb-2 text-sm text-cream/60">{index + 1}/{words.length} · {t('score')}: {score}</p>
      <div dir={rtl ? 'rtl' : 'ltr'} className={`mx-auto mb-6 flex min-h-16 max-w-md items-center justify-center gap-1 rounded-2xl border-2 border-dashed p-3 text-3xl font-black transition ${status === 'ok' ? 'border-teal-glow bg-teal/20' : status === 'bad' ? 'border-red-400 bg-red-500/10' : 'border-white/20'}`}>
        {attempt || <span className="text-base font-normal text-cream/40">…</span>}
      </div>
      <div dir={rtl ? 'rtl' : 'ltr'} className="flex flex-wrap justify-center gap-2">
        {letters.map((ch, k) => (
          <button
            key={k}
            disabled={picked.includes(k) || status !== null}
            onClick={() => setPicked((p) => [...p, k])}
            className="h-14 w-14 rounded-2xl border border-white/10 bg-gradient-to-b from-indigo/70 to-indigo/30 text-2xl font-bold transition hover:-translate-y-1 disabled:opacity-25"
          >
            {ch}
          </button>
        ))}
      </div>
      <div className="mt-6 flex justify-center gap-2">
        <button className="btn btn-ghost" onClick={() => setPicked([])} disabled={status !== null}>{t('clear')}</button>
        <button className="btn btn-primary" onClick={check} disabled={picked.length !== letters.length || status !== null}>{t('checkWord')}</button>
      </div>
    </div>
  );
}
