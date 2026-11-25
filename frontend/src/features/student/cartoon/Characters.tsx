/** SVG cartoon cast and backgrounds for lesson videos (drawn in code - no image files). */
import type { ReactNode } from 'react';

export type Speaker = 'owl' | 'noor' | 'sami';
export type Background = 'classroom' | 'garden' | 'city' | 'mosque' | 'home' | 'lab';

function Eyes({ cx, cy, r = 9, gap = 26 }: { cx: number; cy: number; r?: number; gap?: number }) {
  return (
    <g className="cartoon-blink" style={{ transformOrigin: `${cx}px ${cy}px` }}>
      {[-gap / 2, gap / 2].map((dx) => (
        <g key={dx}>
          <ellipse cx={cx + dx} cy={cy} rx={r} ry={r * 1.15} fill="#fff" />
          <circle cx={cx + dx + 1.5} cy={cy + 1} r={r * 0.5} fill="#1d1d2b" />
          <circle cx={cx + dx + 3} cy={cy - 2} r={r * 0.18} fill="#fff" />
        </g>
      ))}
    </g>
  );
}

function Mouth({ cx, cy, talking, w = 16 }: { cx: number; cy: number; talking: boolean; w?: number }) {
  return talking ? (
    <ellipse className="cartoon-talk" cx={cx} cy={cy} rx={w / 2} ry={6} fill="#7a2b2b" style={{ transformOrigin: `${cx}px ${cy}px` }} />
  ) : (
    <path d={`M${cx - w / 2} ${cy} q ${w / 2} ${w / 2.2} ${w} 0`} stroke="#5a2020" strokeWidth={3} fill="none" strokeLinecap="round" />
  );
}

/** حكيم - the owl teacher (with the PalMind colours). */
function Owl({ talking }: { talking: boolean }) {
  return (
    <g>
      <ellipse cx={0} cy={118} rx={62} ry={10} fill="rgba(0,0,0,.25)" />
      <path d="M-55 40 Q-60 -40 0 -45 Q60 -40 55 40 Q50 112 0 112 Q-50 112 -55 40Z" fill="#5866a8" />
      <path d="M-35 50 Q0 20 35 50 Q30 100 0 104 Q-30 100 -35 50Z" fill="#f3f0e6" />
      {[0, 1, 2].map((k) => <path key={k} d={`M-18 ${60 + k * 14} q 18 8 36 0`} stroke="#d8cfb6" strokeWidth={3} fill="none" />)}
      <path d="M-48 -38 L-60 -70 L-28 -46Z M48 -38 L60 -70 L28 -46Z" fill="#46549a" />
      <circle cx={-20} cy={-8} r={22} fill="#f3f0e6" />
      <circle cx={20} cy={-8} r={22} fill="#f3f0e6" />
      <Eyes cx={0} cy={-8} r={11} gap={40} />
      <path d="M-7 12 L0 26 L7 12Z" fill="#e8ae45" />
      {talking && <path d="M-6 26 Q0 34 6 26" stroke="#7a2b2b" strokeWidth={3} fill="none" className="cartoon-talk" />}
      <g className={talking ? 'cartoon-wave' : ''} style={{ transformOrigin: '50px 40px' }}>
        <path d="M50 30 Q85 40 80 80 Q60 70 48 60Z" fill="#46549a" />
      </g>
      <path d="M-50 30 Q-85 40 -80 80 Q-60 70 -48 60Z" fill="#46549a" />
      {/* graduation cap */}
      <path d="M-40 -52 L0 -70 L40 -52 L0 -36Z" fill="#163847" />
      <rect x={-18} y={-50} width={36} height={10} fill="#163847" />
      <path d="M36 -53 L42 -30" stroke="#e8ae45" strokeWidth={3} />
      <circle cx={42} cy={-28} r={4} fill="#e8ae45" />
      <path d="M-14 112 l-6 10 M14 112 l6 10" stroke="#e8ae45" strokeWidth={5} strokeLinecap="round" />
    </g>
  );
}

function Kid({ talking, girl }: { talking: boolean; girl: boolean }) {
  const skin = girl ? '#f2c9a0' : '#e8b98e';
  const shirt = girl ? '#2a9690' : '#e8ae45';
  return (
    <g>
      <ellipse cx={0} cy={128} rx={46} ry={9} fill="rgba(0,0,0,.25)" />
      {/* legs + shoes */}
      <rect x={-20} y={82} width={14} height={40} rx={6} fill="#24384a" />
      <rect x={6} y={82} width={14} height={40} rx={6} fill="#24384a" />
      <ellipse cx={-13} cy={124} rx={13} ry={6} fill="#111" />
      <ellipse cx={13} cy={124} rx={13} ry={6} fill="#111" />
      {/* body (Palestinian school uniform stripes) */}
      <path d="M-34 20 Q-36 90 -30 92 L30 92 Q36 90 34 20 Q0 4 -34 20Z" fill={shirt} />
      {[0, 1, 2].map((k) => <rect key={k} x={-32} y={34 + k * 18} width={64} height={5} fill="rgba(255,255,255,.25)" />)}
      {/* arms */}
      <g className={talking ? 'cartoon-wave' : ''} style={{ transformOrigin: '30px 26px' }}>
        <path d="M30 24 Q56 40 58 64" stroke={shirt} strokeWidth={14} strokeLinecap="round" fill="none" />
        <circle cx={58} cy={68} r={8} fill={skin} />
      </g>
      <path d="M-30 24 Q-50 50 -44 76" stroke={shirt} strokeWidth={14} strokeLinecap="round" fill="none" />
      <circle cx={-44} cy={80} r={8} fill={skin} />
      {/* head */}
      {girl ? (
        <path d="M-42 -20 Q-46 -82 0 -86 Q46 -82 42 -20 Q40 20 30 30 L-30 30 Q-40 20 -42 -20Z" fill="#7a4a2a" />
      ) : null}
      <circle cx={0} cy={-30} r={40} fill={skin} />
      {girl ? (
        <path d="M-40 -40 Q-30 -80 0 -78 Q34 -80 40 -40 Q20 -58 -40 -40Z" fill="#7a4a2a" />
      ) : (
        <path d="M-40 -38 Q-38 -76 0 -74 Q38 -76 40 -38 Q24 -60 0 -56 Q-22 -62 -40 -38Z" fill="#2b1d14" />
      )}
      {girl && <rect x={-34} y={-66} width={68} height={8} rx={4} fill="#e8ae45" />}
      <Eyes cx={0} cy={-30} r={8} gap={28} />
      <circle cx={-24} cy={-14} r={6} fill="rgba(232,120,120,.35)" />
      <circle cx={24} cy={-14} r={6} fill="rgba(232,120,120,.35)" />
      <Mouth cx={0} cy={-6} talking={talking} />
    </g>
  );
}

export function Character({ who, talking }: { who: Speaker; talking: boolean }) {
  if (who === 'owl') return <Owl talking={talking} />;
  return <Kid talking={talking} girl={who === 'noor'} />;
}

export const SPEAKER_NAMES: Record<Speaker, { ar: string; en: string; color: string }> = {
  owl: { ar: 'حكيم', en: 'Hakeem', color: '#5866a8' },
  noor: { ar: 'نور', en: 'Noor', color: '#2a9690' },
  sami: { ar: 'سامي', en: 'Sami', color: '#e8ae45' },
};

function OliveTree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} className="cartoon-sway">
      <path d="M-6 0 Q-10 -40 0 -70 Q8 -40 6 0Z" fill="#6b4a2a" />
      {[[-26, -78, 26], [0, -98, 30], [26, -78, 26], [-10, -70, 22], [14, -64, 20]].map(([cx, cy, r], k) => (
        <circle key={k} cx={cx} cy={cy} r={r} fill={k % 2 ? '#7a9a52' : '#5f8442'} />
      ))}
    </g>
  );
}

export function Scenery({ bg, board }: { bg: Background; board?: ReactNode }) {
  switch (bg) {
    case 'garden':
      return (
        <g>
          <defs>
            <linearGradient id="sky-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd3f0" /><stop offset="1" stopColor="#dff3fb" /></linearGradient>
          </defs>
          <rect width={960} height={540} fill="url(#sky-g)" />
          <circle cx={820} cy={90} r={46} fill="#ffd76a" className="cartoon-pulse" />
          {[[120, 80], [460, 60], [700, 120]].map(([x, y], k) => (
            <g key={k} className="cartoon-cloud" style={{ animationDelay: `${k * -6}s` }}>
              <ellipse cx={x} cy={y} rx={60} ry={20} fill="#fff" opacity={0.9} /><ellipse cx={x + 30} cy={y - 12} rx={34} ry={20} fill="#fff" opacity={0.9} />
            </g>
          ))}
          <path d="M0 360 Q240 290 480 340 Q720 390 960 320 L960 540 L0 540Z" fill="#9cc96b" />
          <path d="M0 410 Q300 370 600 410 Q800 436 960 400 L960 540 L0 540Z" fill="#7fb257" />
          <OliveTree x={90} y={400} s={1.1} /><OliveTree x={880} y={390} s={1.2} /><OliveTree x={640} y={350} s={0.7} />
          {board}
        </g>
      );
    case 'city':
      return (
        <g>
          <rect width={960} height={540} fill="#163847" />
          {[60, 180, 300, 620, 760, 880].map((x, k) => (
            <g key={k}>
              <rect x={x - 45} y={170 + (k % 3) * 40} width={90} height={300} fill={k % 2 ? '#24485a' : '#2c5568'} />
              {Array.from({ length: 12 }).map((_, w) => (
                <rect key={w} x={x - 34 + (w % 3) * 26} y={190 + (k % 3) * 40 + Math.floor(w / 3) * 40} width={14} height={18} fill={(w + k) % 3 ? '#e8ae45' : '#1d3a48'} className={(w + k) % 5 === 0 ? 'win-flicker' : ''} />
              ))}
            </g>
          ))}
          <rect y={440} width={960} height={100} fill="#0f2a35" />
          <path d="M0 470 L960 470" stroke="#47d6cc" strokeWidth={4} strokeDasharray="20 16" className="flow-dash" />
          {board}
        </g>
      );
    case 'mosque':
      return (
        <g>
          <defs><linearGradient id="sky-m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f7c98b" /><stop offset="1" stopColor="#fbe7c6" /></linearGradient></defs>
          <rect width={960} height={540} fill="url(#sky-m)" />
          <rect x={300} y={250} width={360} height={220} fill="#efe3c8" />
          <path d="M360 250 Q480 110 600 250Z" fill="#e8ae45" />
          <rect x={690} y={140} width={34} height={330} fill="#efe3c8" /><path d="M690 140 L707 96 L724 140Z" fill="#e8ae45" />
          {[0, 1, 2].map((k) => <path key={k} d={`M${355 + k * 100} 470 v-80 q 25 -30 50 0 v80Z`} fill="#5866a8" opacity={0.8} />)}
          <rect y={470} width={960} height={70} fill="#d9c7a3" />
          {board}
        </g>
      );
    case 'home':
      return (
        <g>
          <rect width={960} height={540} fill="#f6e7d0" />
          <rect x={640} y={70} width={200} height={150} rx={8} fill="#8fd3f0" stroke="#a5743f" strokeWidth={10} />
          <path d="M740 70 v150 M640 145 h200" stroke="#a5743f" strokeWidth={6} />
          <rect y={430} width={960} height={110} fill="#c99b6a" />
          <rect x={60} y={330} width={260} height={100} rx={20} fill="#2a9690" /><rect x={60} y={300} width={260} height={50} rx={20} fill="#3fb3aa" />
          {board}
        </g>
      );
    case 'lab':
    case 'classroom':
    default:
      return (
        <g>
          <rect width={960} height={540} fill="#f3eedf" />
          <rect y={0} width={960} height={40} fill="#e3d9bf" />
          <rect x={250} y={60} width={460} height={260} rx={14} fill="#1f5b4a" stroke="#a5743f" strokeWidth={14} />
          <rect x={250} y={316} width={460} height={12} fill="#a5743f" />
          <rect x={40} y={70} width={150} height={120} fill="#8fd3f0" stroke="#fff" strokeWidth={8} />
          <path d="M115 70 v120 M40 130 h150" stroke="#fff" strokeWidth={5} />
          {/* Palestinian flag on the wall */}
          <g transform="translate(790 90)">
            <rect width={90} height={20} fill="#000" /><rect y={20} width={90} height={20} fill="#fff" /><rect y={40} width={90} height={20} fill="#149954" />
            <path d="M0 0 L36 30 L0 60Z" fill="#e4312b" />
          </g>
          <rect y={440} width={960} height={100} fill="#d8c39a" />
          {board}
        </g>
      );
  }
}
