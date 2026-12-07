import { useEffect, useMemo, useRef, useState } from 'react';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import type { GameFinish } from '../GamePlayPage';

/**
 * «كوكبة الأعداد» - a number pattern laid along a constellation in a starry sky.
 * Some stars hide their number (orange «?»). The child picks a hidden star (it glows green),
 * chooses the missing number on the question card, and the star lights up. Finish every
 * constellation of the round to complete the game.
 */

export interface StarRule {
  /** [min, max] of the first number */
  start: [number, number];
  /** possible steps between neighbouring stars */
  steps: number[];
  /** multiply instead of add (×2, ×3 ...) */
  geometric?: boolean;
  /** allow counting backwards */
  down?: boolean;
}

export interface Sky {
  values: number[];
  hidden: number[];
  points: [number, number][];
  step: number;
  geometric: boolean;
  down: boolean;
}

// Constellation shapes (x, y in % of the board), each a path of six stars.
const SHAPES: [number, number][][] = [
  [[52, 8], [18, 28], [44, 34], [74, 52], [34, 70], [30, 92]],
  [[14, 14], [40, 26], [66, 12], [84, 40], [58, 66], [30, 86]],
  [[20, 86], [16, 52], [38, 30], [64, 20], [84, 44], [70, 80]],
  [[86, 12], [60, 24], [36, 16], [18, 44], [42, 66], [72, 84]],
];

const pick = <T,>(list: T[], rand: () => number): T => list[Math.floor(rand() * list.length)];
const between = ([a, b]: [number, number], rand: () => number) => a + Math.floor(rand() * (b - a + 1));

export function makeSky(rule: StarRule, stars = 6, hiddenCount = 3, rand: () => number = Math.random): Sky {
  const n = Math.min(stars, 6);
  const step = pick(rule.steps, rand);
  const geometric = !!rule.geometric;
  const down = !!rule.down && !geometric && rand() < 0.5;
  let start = between(rule.start, rand);
  if (down) start += step * (n - 1); // keep every number positive when counting down
  const values = Array.from({ length: n }, (_, i) =>
    geometric ? start * step ** i : down ? start - step * i : start + step * i,
  );
  // keep two neighbouring stars visible so the pattern can always be worked out
  const keep = Math.floor(rand() * (n - 1));
  const candidates = values.map((_, i) => i).filter((i) => i !== keep && i !== keep + 1);
  const hidden: number[] = [];
  const target = Math.min(hiddenCount, candidates.length);
  while (hidden.length < target) {
    const i = candidates.splice(Math.floor(rand() * candidates.length), 1)[0];
    hidden.push(i);
  }
  hidden.sort((a, b) => a - b);
  const points = pick(SHAPES, rand).slice(0, n);
  return { values, hidden, points, step, geometric, down };
}

export function starOptions(sky: Sky, index: number, rand: () => number = Math.random): number[] {
  const answer = sky.values[index];
  const s = sky.geometric ? Math.max(1, Math.round(answer / sky.step)) : sky.step;
  const set = new Set<number>([answer]);
  for (const d of [s, -s, 1, -1, 2 * s, s + 1, -(s + 1), 10]) {
    if (set.size >= 4) break;
    if (answer + d >= 0) set.add(answer + d);
  }
  return [...set].sort(() => rand() - 0.5);
}

function ruleText(sky: Sky, ar: boolean) {
  if (sky.geometric) return ar ? `كل نجمة بتتضاعف: × ${sky.step}` : `Each star is × ${sky.step}`;
  if (sky.down) return ar ? `كل نجمة بتنقص ${sky.step}` : `Each star goes down by ${sky.step}`;
  return ar ? `كل نجمة بتزيد ${sky.step}` : `Each star goes up by ${sky.step}`;
}

// a fixed field of tiny background stars
const DUST = Array.from({ length: 46 }, (_, i) => ({
  x: (i * 37.7) % 100,
  y: (i * 61.3 + 7) % 100,
  r: i % 5 === 0 ? 1.6 : 0.9,
  d: (i % 7) * 0.4,
}));

export function ConstellationGame({ config, onFinish }: { config: Record<string, unknown>; onFinish: (f: GameFinish) => void }) {
  const { lang } = useI18n();
  const { speak } = useVoice();
  const ar = lang === 'ar';
  const rules = (config.rules as StarRule[]) ?? [{ start: [1, 10], steps: [1, 2] }];
  const rounds = (config.rounds as number) ?? 3;
  const hiddenCount = (config.hidden as number) ?? 3;

  const [round, setRound] = useState(0);
  const [sky, setSky] = useState<Sky>(() => makeSky(rules[0], 6, hiddenCount));
  const [solved, setSolved] = useState<Set<number>>(new Set());
  const [active, setActive] = useState<number>(() => sky.hidden[0]);
  const [picked, setPicked] = useState<number | null>(null);
  const [wrong, setWrong] = useState(false);
  const [hint, setHint] = useState(false);
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState(false);
  const missedThisStar = useRef(false);
  const startedAt = useRef(Date.now());
  const tally = useRef({ score: 0, total: 0 });

  const options = useMemo(() => starOptions(sky, active), [sky, active]);
  const question = ar ? 'شو الرقم المخبّى بالنجمة الخضرا؟' : 'Which number hides in the green star?';
  const title = ar ? 'كوكبة الأعداد الفضائية' : 'Space Number Constellation';

  useEffect(() => {
    missedThisStar.current = false;
    setPicked(null);
    setWrong(false);
  }, [active, sky]);

  const nextSky = () => {
    const next = round + 1;
    if (next >= rounds) {
      setDone(true);
      onFinish({ score: tally.current.score, max: tally.current.total, seconds: (Date.now() - startedAt.current) / 1000 });
      speak(ar ? 'يا سلام! ضوّيت السما كلها. أنت نجم!' : 'Wow! You lit up the whole sky!');
      return;
    }
    const s = makeSky(rules[next % rules.length], 6, hiddenCount);
    setRound(next);
    setSky(s);
    setSolved(new Set());
    setActive(s.hidden[0]);
    setHint(false);
  };

  const choose = (value: number) => {
    if (done || solved.has(active)) return;
    setPicked(value);
    if (value !== sky.values[active]) {
      setWrong(true);
      missedThisStar.current = true;
      setHint(true);
      window.setTimeout(() => setWrong(false), 500);
      return;
    }
    const nextSolved = new Set(solved).add(active);
    setSolved(nextSolved);
    tally.current.total += 1;
    if (!missedThisStar.current) tally.current.score += 1;
    setTotal(tally.current.total);
    setScore(tally.current.score);
    const remaining = sky.hidden.filter((i) => !nextSolved.has(i));
    window.setTimeout(() => {
      if (remaining.length) setActive(remaining[0]);
      else nextSky();
    }, 650);
  };

  const visible = (i: number) => !sky.hidden.includes(i) || solved.has(i);
  const lit = (i: number) => visible(i) && visible(i + 1);

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="relative overflow-hidden rounded-[28px] p-3 shadow-[0_18px_50px_-20px_rgba(0,0,0,.7)] sm:p-5"
      style={{ background: 'radial-gradient(120% 90% at 50% 0%, #ffd766 0%, #f6be45 55%, #eea83a 100%)' }}>
      {/* sparkles on the yellow frame */}
      {DUST.slice(0, 18).map((d, i) => (
        <span key={i} aria-hidden className="pointer-events-none absolute rounded-full bg-white/70"
          style={{ left: `${(d.x * 1.3) % 100}%`, top: `${(d.y * 0.9) % 100}%`, width: 3, height: 3, opacity: 0.55 }} />
      ))}

      {/* title bar with the two round buttons */}
      <div className="relative mb-3 flex items-center justify-between gap-2 sm:mb-4">
        <button type="button" aria-label={ar ? 'اسمع الشرح' : 'Hear how to play'} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#fff6dc] text-xl font-black text-[#c98a1c] shadow-md transition active:scale-95"
          onClick={() => speak(ar ? 'اختار النجمة الخضرا، وشوف شو الرقم اللي بيكمّل النمط، واكبسه من البطاقة.' : 'Look at the green star, find the number that completes the pattern and tap it.')}>
          =
        </button>
        <h2 className="text-center text-2xl font-black text-[#2c55c9] sm:text-4xl" style={{ textShadow: '0 2px 0 #fff3c4, 0 0 14px rgba(255,255,255,.6)' }}>
          {title}
        </h2>
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#fff6dc] text-sm font-black text-[#c98a1c] shadow-md" aria-label={ar ? 'النقاط' : 'Score'}>
          {score}
        </span>
      </div>

      <div className="relative flex flex-col gap-4 lg:flex-row">
        {/* the starry board + bottom buttons */}
        <div className="flex flex-1 flex-col gap-3">
          <div className="relative aspect-[4/3] overflow-hidden rounded-[24px] border-[6px] border-[#ffe9a8] shadow-inner"
            style={{ background: 'radial-gradient(120% 120% at 30% 20%, #2b4fa8 0%, #1b3283 45%, #121f5c 100%)' }}>
            {DUST.map((d, i) => (
              <span key={i} aria-hidden className="absolute rounded-full bg-white"
                style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.r * 2, height: d.r * 2, opacity: 0.7, animation: `twinkle 3s ${d.d}s ease-in-out infinite` }} />
            ))}
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              {sky.points.slice(0, -1).map(([x, y], i) => {
                const [x2, y2] = sky.points[i + 1];
                return (
                  <line key={`${round}-${i}`} x1={x} y1={y} x2={x2} y2={y2} vectorEffect="non-scaling-stroke"
                    stroke={lit(i) ? '#ffe28a' : 'rgba(255,255,255,.85)'} strokeWidth={lit(i) ? 3 : 2.2}
                    strokeDasharray="0.1 9" strokeLinecap="round"
                    style={{ transition: 'stroke .5s', filter: lit(i) ? 'drop-shadow(0 0 3px #ffd35a)' : undefined }} />
                );
              })}
            </svg>
            {sky.points.map(([x, y], i) => {
              const hiddenStar = sky.hidden.includes(i) && !solved.has(i);
              const isActive = i === active && hiddenStar;
              const just = solved.has(i);
              const face = isActive
                ? 'radial-gradient(circle at 35% 30%, #a6f07a, #48b83a 60%, #2f8f2a)'
                : 'radial-gradient(circle at 35% 30%, #ffb07a, #f2702e 60%, #d2531c)';
              return (
                <button key={`${round}-${i}`} type="button" disabled={!hiddenStar || done}
                  aria-label={hiddenStar ? (ar ? `نجمة مخبّاية رقم ${i + 1}` : `Hidden star ${i + 1}`) : String(sky.values[i])}
                  onClick={() => setActive(i)}
                  className={`absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 font-black text-white transition
                    ${isActive ? 'h-[19%] w-auto aspect-square scale-110 border-[#d9ffc4]' : 'h-[17%] w-auto aspect-square border-[#ffd2a8]'}
                    ${hiddenStar && !isActive ? 'cursor-pointer hover:scale-105' : ''}`}
                  style={{
                    left: `${x}%`, top: `${y}%`, background: face,
                    boxShadow: isActive ? '0 0 0 6px rgba(120,230,90,.25), 0 0 26px 6px rgba(120,230,90,.55)'
                      : just ? '0 0 0 6px rgba(255,226,138,.35), 0 0 30px 8px rgba(255,210,90,.7)'
                        : '0 0 0 5px rgba(255,140,60,.18), 0 0 22px 4px rgba(255,140,60,.45)',
                    fontSize: 'clamp(18px, 3.4vw, 34px)', textShadow: '0 2px 0 rgba(0,0,0,.25)',
                  }}>
                  <span dir="ltr">{hiddenStar ? '?' : sky.values[i]}</span>
                </button>
              );
            })}
            {done && (
              <div className="fade-up absolute inset-0 grid place-items-center bg-[#121f5c]/70 text-center" role="status">
                <div>
                  <p className="text-6xl">🌟</p>
                  <p className="mt-2 text-2xl font-black text-[#ffe28a]">{ar ? 'ضوّيت السما كلها!' : 'You lit up the whole sky!'}</p>
                  <p className="mt-1 text-cream/90">{score}/{total}</p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
            <span className="rounded-full border-[3px] border-[#3d73e0] bg-white px-5 py-2.5 text-sm font-bold text-[#2c55c9] shadow sm:text-base">
              ⭐ {ar ? `الكوكبة ${Math.min(round + 1, rounds)} من ${rounds}` : `Sky ${Math.min(round + 1, rounds)} of ${rounds}`}
            </span>
            <button type="button" className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#2c55c9] shadow transition hover:bg-[#fffaf0] active:scale-95 sm:text-base"
              onClick={() => setHint(true)}>
              💡 {ar ? 'تلميح' : 'Hint'}
            </button>
            <button type="button" className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#2c55c9] shadow transition hover:bg-[#fffaf0] active:scale-95 sm:text-base"
              onClick={() => speak(hint ? `${question} ${ruleText(sky, ar)}` : question)}>
              🔊 {ar ? 'اسمع السؤال' : 'Hear it'}
            </button>
          </div>
        </div>

        {/* the question card */}
        <div className="w-full overflow-hidden rounded-[22px] border-4 border-[#4f8ae8] bg-[#fffdf6] shadow-lg lg:w-[38%]">
          <div className="relative bg-gradient-to-b from-[#5b97f0] to-[#3d73e0] px-4 py-3 text-center text-base font-bold text-white sm:text-lg">
            {ar ? 'النجمة الناقصة: كمّل النمط' : 'The missing star: finish the pattern'}
            <span aria-hidden className="absolute end-2 top-1/2 -translate-y-1/2 text-xl">🦉</span>
          </div>
          <div className="flex flex-col gap-3 p-4">
            <p className="rounded-full bg-gradient-to-b from-[#ffe17a] to-[#f6c84a] px-4 py-3 text-center font-bold text-[#7a4b06] shadow-inner">
              {question}
            </p>
            {hint && (
              <p className="fade-up text-center text-sm font-bold text-[#2c55c9]" role="note">💡 {ruleText(sky, ar)}</p>
            )}
            <div className={`flex flex-col items-center gap-2.5 ${wrong ? 'animate-[wiggle_.4s]' : ''}`}>
              {options.map((o) => {
                const isPicked = picked === o;
                const right = isPicked && o === sky.values[active] && solved.has(active);
                return (
                  <button key={`${round}-${active}-${o}`} type="button" disabled={done}
                    onClick={() => choose(o)}
                    className={`w-[86%] rounded-full py-3 text-xl font-black shadow transition active:scale-95
                      ${right ? 'bg-[#48b83a] text-white' : isPicked ? 'bg-[#3f7fe6] text-white' : 'bg-gradient-to-b from-[#a9e3f5] to-[#7ccbe8] text-[#174a7a] hover:from-[#c0ecfa]'}`}>
                    <span dir="ltr">{o}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
