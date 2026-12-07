import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import type { GameFinish } from '../GamePlayPage';

interface Problem { text: string; answer: number; options: number[] }

export function makeProblem(ops: string[], max: number, rand: () => number = Math.random): Problem {
  const op = ops[Math.floor(rand() * ops.length)];
  let a = 1 + Math.floor(rand() * max);
  let b = 1 + Math.floor(rand() * max);
  let answer: number;
  if (op === '-') {
    if (b > a) [a, b] = [b, a];
    answer = a - b;
  } else if (op === '×') {
    a = 1 + Math.floor(rand() * Math.min(12, max));
    b = 1 + Math.floor(rand() * Math.min(12, max));
    answer = a * b;
  } else if (op === '÷') {
    b = 1 + Math.floor(rand() * Math.min(10, max));
    answer = 1 + Math.floor(rand() * Math.min(10, max));
    a = b * answer;
  } else {
    answer = a + b;
  }
  const set = new Set<number>([answer]);
  while (set.size < 4) set.add(Math.max(0, answer + Math.floor(rand() * 11) - 5));
  const options = [...set].sort(() => rand() - 0.5);
  return { text: `${a} ${op} ${b}`, answer, options };
}

/** Timed arithmetic race. */
export function QuickMathGame({ config, onFinish }: { config: Record<string, unknown>; onFinish: (f: GameFinish) => void }) {
  const { t } = useI18n();
  const ops = (config.ops as string[]) ?? ['+'];
  const max = (config.max as number) ?? 20;
  const duration = (config.duration as number) ?? 60;
  const target = (config.target as number) ?? 15;
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(duration);
  const [score, setScore] = useState(0);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const [problem, setProblem] = useState<Problem>(() => makeProblem(ops, max));
  const finished = useRef(false);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setLeft((l) => l - 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (running && left <= 0 && !finished.current) {
      finished.current = true;
      setRunning(false);
      onFinish({ score: Math.min(score, target), max: target, seconds: (Date.now() - startedAt.current) / 1000 });
    }
  }, [left, running, score, target, onFinish]);

  const pct = useMemo(() => (left / duration) * 100, [left, duration]);

  if (!running && !finished.current) {
    return (
      <div className="py-8 text-center">
        <p className="text-6xl">⚡</p>
        <p className="mt-3 text-cream/70">{duration}s · 🎯 {target}</p>
        <button className="btn btn-primary mt-5" onClick={() => { startedAt.current = Date.now(); setRunning(true); }}>{t('start')}</button>
      </div>
    );
  }

  return (
    <div className="text-center">
      <div className="mb-4 flex items-center justify-between text-sm">
        <span>⏱ {Math.max(left, 0)}s</span>
        <span className="font-bold text-orange">{t('score')}: {score}</span>
      </div>
      <div className="mb-6 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-teal-glow transition-all duration-1000" style={{ width: `${pct}%` }} />
      </div>
      {running ? (
        <>
          <p key={problem.text} className={`fade-up mb-6 text-5xl font-black ${flash === 'ok' ? 'text-teal-glow' : flash === 'bad' ? 'text-red-300' : ''}`} dir="ltr">
            {problem.text} = ?
          </p>
          <div className="mx-auto grid max-w-sm grid-cols-2 gap-3">
            {problem.options.map((o) => (
              <button
                key={o}
                className="rounded-2xl border border-white/10 bg-white/5 py-4 text-2xl font-bold transition hover:bg-white/10 active:scale-95"
                onClick={() => {
                  const ok = o === problem.answer;
                  if (ok) setScore((s) => s + 1);
                  setFlash(ok ? 'ok' : 'bad');
                  window.setTimeout(() => setFlash(null), 250);
                  setProblem(makeProblem(ops, max));
                }}
              >
                {o}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="text-2xl font-bold">{t('gameOver')} — {score}/{target}</p>
      )}
    </div>
  );
}
