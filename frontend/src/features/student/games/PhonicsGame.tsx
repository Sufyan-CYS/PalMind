import { useEffect, useMemo, useRef, useState } from 'react';
import { useVoice } from '../../../context/VoiceContext';
import type { GameFinish } from '../GamePlayPage';

/**
 * «اسمع وركّب»: Arabic phonological awareness for grades 1-2 (inspired by Feed the Monster):
 * - first sound: hear a word (and see its picture), pick the letter it starts with;
 * - syllables: hear a word, build it by tapping its syllables in order.
 * A first-try answer scores; the word is shown after each round with its first letter or syllables lit.
 */
type FirstLetter = [string, string, string]; // word, emoji, first letter
type Syllables = [string, string, string[]]; // word, emoji, syllables

export type PhonicsRound =
  | { kind: 'letter'; word: string; emoji: string; answer: string; options: string[] }
  | { kind: 'syllables'; word: string; emoji: string; parts: string[]; shuffled: number[] };

const shuffle = <T,>(list: T[], rand: () => number): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export function makeRounds(config: Record<string, unknown>, rand: () => number = Math.random): PhonicsRound[] {
  const letters = (config.first_letter as FirstLetter[]) ?? [];
  const syllables = (config.syllables as Syllables[]) ?? [];
  const total = (config.rounds as number) ?? 8;
  const pickL = shuffle(letters, rand);
  const pickS = shuffle(syllables, rand);
  const pool = [...new Set(letters.map((l) => l[2]))];
  const rounds: PhonicsRound[] = [];
  for (let i = 0; i < total; i++) {
    const useSyll = i % 2 === 1 && pickS.length > 0;
    if (useSyll) {
      const [word, emoji, parts] = pickS[Math.floor(i / 2) % pickS.length];
      let order = shuffle(parts.map((_, k) => k), rand);
      if (parts.length > 1 && order.every((v, k) => v === k)) order = [...order.slice(1), order[0]]; // never pre-solved
      rounds.push({ kind: 'syllables', word, emoji, parts, shuffled: order });
    } else if (pickL.length > 0) {
      const [word, emoji, answer] = pickL[Math.floor(i / 2) % pickL.length];
      const others = shuffle(pool.filter((l) => l !== answer), rand).slice(0, 3);
      rounds.push({ kind: 'letter', word, emoji, answer, options: shuffle([answer, ...others], rand) });
    }
  }
  return rounds;
}

export function PhonicsGame({ config, onFinish }: { config: Record<string, unknown>; onFinish: (f: GameFinish) => void }) {
  const { speak } = useVoice();
  const rounds = useMemo(() => makeRounds(config), [config]);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState(false);
  const [solved, setSolved] = useState(false);
  const [picked, setPicked] = useState<number[]>([]); // syllable indexes placed so far
  const [shake, setShake] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const start = useRef(Date.now());
  const round = rounds[i];

  useEffect(() => {
    setMissed(false);
    setSolved(false);
    setPicked([]);
    if (round) speak(round.word);
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!round) return <p className="text-center text-cream/70">ما في كلمات بهاللعبة.</p>;

  const win = () => {
    setSolved(true);
    if (!missed) setScore((s) => s + 1);
    speak(round.word);
  };
  const wrong = (key: string) => {
    setMissed(true);
    setShake(key);
    window.setTimeout(() => setShake(null), 450);
  };
  const next = () => {
    if (i + 1 >= rounds.length) {
      setDone(true);
      onFinish({ score: score, max: rounds.length, seconds: (Date.now() - start.current) / 1000 });
    } else setI(i + 1);
  };

  if (done) {
    return (
      <div className="py-8 text-center" role="status">
        <p className="text-6xl">🌟</p>
        <p className="mt-3 text-2xl font-black text-orange">{score} / {rounds.length}</p>
        <p className="text-cream/70">برافو! أذنك صارت أقوى بأصوات الحروف.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-center" dir="rtl">
      <div className="flex items-center justify-between text-sm text-cream/70">
        <span>🎧 {i + 1} / {rounds.length}</span>
        <span className="font-bold text-orange">⭐ {score}</span>
      </div>
      <p className="text-8xl" aria-hidden>{round.emoji}</p>
      <button type="button" className="btn btn-ghost" onClick={() => speak(round.word)}>🔊 اسمع الكلمة</button>

      {round.kind === 'letter' ? (
        <>
          <p className="text-xl font-bold">بأي حرف بتبلّش الكلمة؟</p>
          {solved && (
            <p className="text-5xl font-black" aria-live="polite">
              <span className="text-orange">{round.word[0]}</span>{round.word.slice(1)}
            </p>
          )}
          <div className="mx-auto grid max-w-md grid-cols-4 gap-3">
            {round.options.map((o) => (
              <button key={o} type="button" disabled={solved}
                className={`rounded-2xl border border-white/15 py-5 text-4xl font-black transition active:scale-95
                  ${solved && o === round.answer ? 'bg-teal text-cream' : 'bg-white/5 hover:bg-white/10'} ${shake === o ? 'animate-[wiggle_.4s]' : ''}`}
                onClick={() => (o === round.answer ? win() : wrong(o))} aria-label={`الحرف ${o}`}>
                {o}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="text-xl font-bold">ركّب الكلمة: اكبس المقاطع بالترتيب</p>
          <div className="mx-auto flex min-h-20 max-w-md items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-white/20 p-3 text-4xl font-black" aria-live="polite">
            {picked.map((k) => <span key={k} className="text-orange">{round.parts[k]}</span>)}
            {!picked.length && <span className="text-base font-normal text-cream/40">…</span>}
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            {round.shuffled.map((k) => (
              <button key={k} type="button" disabled={solved || picked.includes(k)}
                className={`rounded-2xl border border-white/15 bg-white/5 px-6 py-4 text-3xl font-black transition hover:bg-white/10 active:scale-95 disabled:opacity-30
                  ${shake === `s${k}` ? 'animate-[wiggle_.4s]' : ''}`}
                aria-label={`المقطع ${round.parts[k]}`}
                onClick={() => {
                  speak(round.parts[k]);
                  if (k !== picked.length) return wrong(`s${k}`);
                  const now = [...picked, k];
                  setPicked(now);
                  if (now.length === round.parts.length) win();
                }}>
                {round.parts[k]}
              </button>
            ))}
          </div>
        </>
      )}

      {solved && (
        <button type="button" className="btn btn-primary fade-up px-8 py-3 text-lg" onClick={next}>
          {missed ? 'منيح! التالي ←' : 'ممتاز! التالي ←'}
        </button>
      )}
    </div>
  );
}
