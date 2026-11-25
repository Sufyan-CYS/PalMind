/**
 * The PalMind city: an animated isometric night scene drawn in SVG.
 *  - 12 grade buildings (one per school grade), growing taller with the grade.
 *  - A central hub carrying the PalMind logo, connected to every building by glowing paths
 *    with travelling light pulses.
 *  - Special buildings: library (3D books), lab, game arcade, passport office, mentor tower.
 *  - Life: walking students, electric school buses, wind turbines, swaying trees, drifting fog.
 *  - A camera that smoothly pans/zooms to any building (`focus`).
 */
import { memo, useMemo, type KeyboardEvent } from 'react';
import logoMarkDark from '../../assets/logo-mark-dark.png';
import { COLORS, P, pathD, pts, rng, type Pt } from './iso';
import { Box, Bus, Lamp, Person, Tree, Turbine } from './parts';

export type BuildingKind = 'grade' | 'game' | 'hub' | 'library' | 'lab' | 'arcade' | 'passport' | 'mentor';

export interface Slot {
  id: string;
  kind: BuildingKind;
  i: number;
  j: number;
  w: number;
  d: number;
  h: number;
  grade?: number;
  /** game hall number (1..6) for kind 'game' */
  gameSlot?: number;
  emoji?: string;
}

export const GRADE_COUNT = 6;
export const GAME_EMOJI = ['⚡', '🧠', '🔤', '🅰️', '🔠', '🔬'];

const GRADE_POS: [number, number][] = [
  [2, 0.5], [7, 0.5], [12, 0.5], [17, 0.5],
  [20.5, 6], [20.5, 11], [20.5, 16],
  [17, 21], [12, 21], [7, 21], [2, 21],
  [-0.5, 11],
];

export const SLOTS: Slot[] = [
  { id: 'hub', kind: 'hub', i: 9, j: 9, w: 4, d: 4, h: 26, emoji: '♾️' },
  // 12 buildings kept as before: the first six are grades 1-6, the other six are game halls.
  ...GRADE_POS.map(([i, j], k): Slot =>
    k < GRADE_COUNT
      ? { id: `grade-${k + 1}`, kind: 'grade', i, j, w: 2, d: 2, h: 56 + (k + 1) * 5.5, grade: k + 1 }
      : { id: `game-${k - GRADE_COUNT + 1}`, kind: 'game', i, j, w: 2, d: 2, h: 56 + (k + 1) * 5.5, gameSlot: k - GRADE_COUNT + 1, emoji: GAME_EMOJI[k - GRADE_COUNT] },
  ),
  { id: 'library', kind: 'library', i: 6, j: 6, w: 2.4, d: 2, h: 42, emoji: '📚' },
  { id: 'lab', kind: 'lab', i: 14.6, j: 6, w: 2.4, d: 2.2, h: 36, emoji: '🧪' },
  { id: 'arcade', kind: 'arcade', i: 14.6, j: 14.6, w: 2.4, d: 2.4, h: 32, emoji: '🎮' },
  { id: 'passport', kind: 'passport', i: 6, j: 14.6, w: 2.2, d: 2.4, h: 38, emoji: '🛂' },
  { id: 'mentor', kind: 'mentor', i: 10.6, j: 16, w: 0.9, d: 0.9, h: 150, emoji: '🤖' },
];

const HUB_C: Pt = [11, 11];
const ROAD_A = 4.5;
const ROAD_B = 18.5;

const center = (s: Slot): Pt => [s.i + s.w / 2, s.j + s.d / 2];

/** L-shaped glowing route from the hub to a building (grid coordinates). */
function route(s: Slot): Pt[] {
  const [bx, by] = center(s);
  return [HUB_C, [bx, HUB_C[1]], [bx, by]];
}

function distToSeg(p: Pt, a: Pt, b: Pt) {
  const [px, py] = p;
  const minX = Math.min(a[0], b[0]);
  const maxX = Math.max(a[0], b[0]);
  const minY = Math.min(a[1], b[1]);
  const maxY = Math.max(a[1], b[1]);
  const cx = Math.max(minX, Math.min(px, maxX));
  const cy = Math.max(minY, Math.min(py, maxY));
  return Math.hypot(px - cx, py - cy);
}

interface CityProps {
  /** camera when nothing is focused: vertical offset (SVG units) and scale */
  rest?: { y: number; scale: number };
  labels: Record<BuildingKind, string>;
  gradeLabel: (n: number) => string;
  /** name of a game hall (1..6); defaults to labels.game */
  gameLabel?: (slot: number) => string;
  highlightGrade?: number | null;
  focus?: string | null;
  zoom?: number;
  interactive?: boolean;
  showLabels?: boolean;
  onSelect?: (slot: Slot) => void;
  className?: string;
}

function CitySceneImpl({ labels, gradeLabel, gameLabel, highlightGrade, focus, zoom = 2.1, interactive = false, showLabels = false, onSelect, className = '', rest }: CityProps) {
  const restOffset: [number, number] = [0, rest?.y ?? 0];
  const restScale = rest?.scale ?? 1;
  const VB = { x: -840, y: -190, w: 1680, h: 1010 };
  const routes = useMemo(() => SLOTS.filter((s) => s.kind !== 'hub').map((s) => ({ id: s.id, grid: route(s) })), []);

  // decorations computed once
  const deco = useMemo(() => {
    const r = rng(2024);
    const blocked = (i: number, j: number) => {
      for (const s of SLOTS) if (i > s.i - 0.9 && i < s.i + s.w + 0.6 && j > s.j - 0.9 && j < s.j + s.d + 0.6) return true;
      for (const v of [ROAD_A, ROAD_B]) {
        if (Math.abs(i - v) < 0.9 && j > ROAD_A - 1 && j < ROAD_B + 1) return true;
        if (Math.abs(j - v) < 0.9 && i > ROAD_A - 1 && i < ROAD_B + 1) return true;
      }
      for (const rt of routes) {
        const g = rt.grid;
        if (distToSeg([i, j], g[0], g[1]) < 0.7 || distToSeg([i, j], g[1], g[2]) < 0.7) return true;
      }
      return false;
    };
    const trees: { i: number; j: number; s: number; seed: number }[] = [];
    let guard = 0;
    while (trees.length < 95 && guard++ < 4000) {
      const i = -4 + r() * 30;
      const j = -4 + r() * 30;
      if (blocked(i, j) || (i > 23.5 && j < 21)) continue;
      trees.push({ i, j, s: 0.65 + r() * 0.6, seed: Math.floor(r() * 1e6) });
    }
    const people: { i: number; j: number; seed: number }[] = [];
    guard = 0;
    while (people.length < 26 && guard++ < 3000) {
      const s = SLOTS[Math.floor(r() * SLOTS.length)];
      const i = s.i + s.w + 0.3 + r() * 1.2;
      const j = s.j + r() * (s.d + 1);
      people.push({ i, j, seed: Math.floor(r() * 1e6) });
    }
    const sparks: { x: number; y: number; d: number; r: number }[] = [];
    for (let k = 0; k < 110; k++) {
      const a = r() * Math.PI * 2;
      const rad = 2.4 + r() * 2.8;
      const [x, y] = P(HUB_C[0] + Math.cos(a) * rad, HUB_C[1] + Math.sin(a) * rad);
      sparks.push({ x, y, d: r() * 3, r: 0.8 + r() * 1.6 });
    }
    return { trees, people, sparks };
  }, [routes]);

  // camera
  const target = SLOTS.find((s) => s.id === focus);
  let camera = `translate(0px, ${restOffset[1]}px) scale(${restScale})`;
  if (target) {
    const [ci, cj] = center(target);
    const [fx, fy] = P(ci, cj, target.h * 0.55);
    const cx = VB.x + VB.w / 2;
    const cy = VB.y + VB.h / 2;
    camera = `translate(${cx - zoom * fx}px, ${cy - zoom * fy}px) scale(${zoom})`;
  }

  const roadLoop = pathD([P(ROAD_A, ROAD_A), P(ROAD_B, ROAD_A), P(ROAD_B, ROAD_B), P(ROAD_A, ROAD_B), P(ROAD_A, ROAD_A)]);
  const roadBand = (a: Pt, b: Pt) => {
    const horizontal = a[1] === b[1];
    const hw = 0.55;
    const q: Pt[] = horizontal
      ? [P(a[0] - hw, a[1] - hw), P(b[0] + hw, b[1] - hw), P(b[0] + hw, b[1] + hw), P(a[0] - hw, a[1] + hw)]
      : [P(a[0] - hw, a[1] - hw), P(a[0] + hw, a[1] - hw), P(b[0] + hw, b[1] + hw), P(b[0] - hw, b[1] + hw)];
    return pts(q);
  };

  // depth sort: draw far objects first
  type Item = { key: string; depth: number; node: JSX.Element };
  const items: Item[] = [];
  deco.trees.forEach((t, k) => items.push({ key: `t${k}`, depth: t.i + t.j, node: <Tree i={t.i} j={t.j} s={t.s} seed={t.seed} /> }));
  deco.people.forEach((p, k) => {
    const [x, y] = P(p.i, p.j);
    items.push({ key: `p${k}`, depth: p.i + p.j, node: <g transform={`translate(${x} ${y})`}><g className="bob" style={{ animationDelay: `${(k % 7) * 0.4}s`, animationDuration: `${2 + (k % 3)}s` }}><Person seed={p.seed} /></g></g> });
  });
  [[25.5, 2], [26.5, 7], [25.5, 12], [26.5, 17]].forEach(([i, j], k) =>
    items.push({ key: `w${k}`, depth: i + j, node: <Turbine i={i} j={j} speed={5 + k * 1.3} h={90 + (k % 2) * 14} /> }),
  );
  // supply depot like containers (left edge)
  [[-3, 3, COLORS.teal], [-3, 4.1, COLORS.indigo], [-1.8, 3, '#3a5d70'], [-3, 3, '#3a5d70']].forEach(([i, j, c], k) =>
    items.push({ key: `c${k}`, depth: (i as number) + (j as number) + 1, node: <Box i={i as number} j={j as number} w={1} d={1} h={k === 3 ? 10 : 10} z={k === 3 ? 10 : 0} top={c as string} left="#24404e" right="#1a303b" windows={false} /> }),
  );
  [[ROAD_A - 1, 8], [ROAD_B + 1, 8], [ROAD_A - 1, 15], [ROAD_B + 1, 15], [8, ROAD_A - 1], [15, ROAD_B + 1]].forEach(([i, j], k) =>
    items.push({ key: `l${k}`, depth: i + j, node: <Lamp i={i} j={j} /> }),
  );

  SLOTS.forEach((s, k) => {
    const highlighted = s.kind === 'grade' && s.grade === highlightGrade;
    const dim = s.kind === 'grade' && highlightGrade != null && !highlighted;
    items.push({
      key: s.id,
      depth: s.i + s.w + s.j + s.d - 0.5,
      node: (
        <Building
          slot={s}
          order={k}
          label={s.kind === 'grade' ? gradeLabel(s.grade!) : s.kind === 'game' ? (gameLabel ? gameLabel(s.gameSlot!) : labels.game) : labels[s.kind]}
          highlighted={highlighted}
          dim={dim}
          interactive={interactive}
          showLabel={showLabels || highlighted}
          youLabel={labels.grade}
          onSelect={onSelect}
        />
      ),
    });
  });
  items.sort((a, b) => a.depth - b.depth);

  const ground: Pt[] = [P(-5, -5), P(28, -5), P(28, 28), P(-5, 28)];

  return (
    <svg
      viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}
      preserveAspectRatio="xMidYMid slice"
      className={`h-full w-full select-none ${className}`}
      role="img"
      aria-label="PalMind city"
    >
      <defs>
        <radialGradient id="sky" cx="50%" cy="35%" r="75%">
          <stop offset="0%" stopColor="#163847" />
          <stop offset="100%" stopColor="#06141a" />
        </radialGradient>
        <linearGradient id="groundGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#123441" />
          <stop offset="100%" stopColor="#0b2029" />
        </linearGradient>
        <radialGradient id="headlight">
          <stop offset="0%" stopColor="rgba(255,240,190,.55)" />
          <stop offset="100%" stopColor="rgba(255,240,190,0)" />
        </radialGradient>
        <radialGradient id="lampPool">
          <stop offset="0%" stopColor="rgba(255,214,140,.35)" />
          <stop offset="100%" stopColor="rgba(255,214,140,0)" />
        </radialGradient>
        <radialGradient id="hubPool">
          <stop offset="0%" stopColor="rgba(71,214,204,.45)" />
          <stop offset="100%" stopColor="rgba(71,214,204,0)" />
        </radialGradient>
        <linearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="rgba(71,214,204,.55)" />
          <stop offset="100%" stopColor="rgba(71,214,204,0)" />
        </linearGradient>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="softGlow" x="-200%" y="-200%" width="500%" height="500%">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="winGlow" x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="1.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="fog">
          <feGaussianBlur stdDeviation="40" />
        </filter>
      </defs>

      <rect x={VB.x - 400} y={VB.y - 400} width={VB.w + 800} height={VB.h + 800} fill="url(#sky)" />
      {Array.from({ length: 50 }).map((_, k) => (
        <circle key={k} cx={VB.x + ((k * 337) % VB.w)} cy={VB.y + ((k * 151) % 260)} r={k % 4 === 0 ? 1.4 : 0.8} fill="#cfe" className="twinkle" style={{ animationDelay: `${(k % 9) * 0.5}s` }} />
      ))}

      <g className="camera" style={{ transform: camera }}>
        {/* ground */}
        <polygon points={pts(ground)} fill="url(#groundGrad)" stroke={COLORS.groundEdge} strokeWidth={4} />
        {Array.from({ length: 17 }).map((_, k) => {
          const v = -5 + k * 2;
          return (
            <g key={k} stroke={COLORS.grid} strokeWidth={1}>
              <line x1={P(v, -5)[0]} y1={P(v, -5)[1]} x2={P(v, 28)[0]} y2={P(v, 28)[1]} />
              <line x1={P(-5, v)[0]} y1={P(-5, v)[1]} x2={P(28, v)[0]} y2={P(28, v)[1]} />
            </g>
          );
        })}

        {/* roads */}
        <g fill={COLORS.road}>
          <polygon points={roadBand([ROAD_A, ROAD_A], [ROAD_B, ROAD_A])} />
          <polygon points={roadBand([ROAD_A, ROAD_B], [ROAD_B, ROAD_B])} />
          <polygon points={roadBand([ROAD_A, ROAD_A], [ROAD_A, ROAD_B])} />
          <polygon points={roadBand([ROAD_B, ROAD_A], [ROAD_B, ROAD_B])} />
        </g>
        <path d={roadLoop} fill="none" stroke={COLORS.roadLine} strokeWidth={1.2} strokeDasharray="10 12" />

        {/* hub light pool + sparkles */}
        <ellipse cx={P(...HUB_C)[0]} cy={P(...HUB_C)[1]} rx={330} ry={165} fill="url(#hubPool)" />
        {deco.sparks.map((s, k) => (
          <circle key={k} cx={s.x} cy={s.y} r={s.r} fill={COLORS.glow} className="twinkle" style={{ animationDelay: `${s.d}s` }} />
        ))}

        {/* glowing network */}
        <g filter="url(#glow)">
          {routes.map((rt) => (
            <path key={rt.id} d={pathD(rt.grid.map((g) => P(g[0], g[1])))} fill="none" stroke={COLORS.glow} strokeWidth={3} strokeLinejoin="round" opacity={0.85} />
          ))}
        </g>
        {routes.map((rt, k) => (
          <path key={`f${rt.id}`} d={pathD(rt.grid.map((g) => P(g[0], g[1])))} fill="none" stroke="#dffffb" strokeWidth={1.4} className="flow-dash" style={{ animationDelay: `${k * 0.2}s` }} />
        ))}
        {routes.map((rt) => {
          const end = P(...rt.grid[2]);
          const turn = P(...rt.grid[1]);
          return (
            <g key={`n${rt.id}`}>
              <circle cx={turn[0]} cy={turn[1]} r={5} fill={COLORS.glow} filter="url(#softGlow)" />
              <ellipse cx={end[0]} cy={end[1]} rx={16} ry={8} fill="none" stroke={COLORS.glow} strokeWidth={2} className="pulse-ring" />
            </g>
          );
        })}
        {/* light pulses travelling from the hub */}
        {routes.map((rt, k) => (
          <circle key={`pulse${rt.id}`} r={3.2} fill="#eafffd" filter="url(#softGlow)">
            <animateMotion dur={`${3 + (k % 5) * 0.7}s`} repeatCount="indefinite" begin={`${(k * 0.37) % 3}s`} path={pathD(rt.grid.map((g) => P(g[0], g[1])))} />
          </circle>
        ))}

        {/* buses on the ring road */}
        {[0, -13, -26].map((b, k) => (
          <g key={`bus${k}`}>
            <animateMotion dur="39s" repeatCount="indefinite" begin={`${b}s`} path={roadLoop} />
            <Bus />
          </g>
        ))}

        {/* walking students along the glowing paths */}
        {routes.slice(0, 14).map((rt, k) => (
          <g key={`walker${k}`}>
            <animateMotion
              dur={`${18 + (k % 6) * 4}s`}
              repeatCount="indefinite"
              begin={`-${k * 2.1}s`}
              keyPoints="0;1;0"
              keyTimes="0;0.5;1"
              calcMode="linear"
              path={pathD(rt.grid.map((g) => P(g[0], g[1])))}
            />
            <g transform="translate(6 2)">
              <Person seed={k * 31 + 7} />
            </g>
          </g>
        ))}

        {items.map((it) => (
          <g key={it.key}>{it.node}</g>
        ))}

        {/* drifting fog */}
        <g opacity={0.16} filter="url(#fog)" pointerEvents="none">
          <ellipse cx={-300} cy={260} rx={260} ry={70} fill="#9fd" className="drift" />
          <ellipse cx={380} cy={520} rx={300} ry={80} fill="#9fd" className="drift" style={{ animationDelay: '-12s' }} />
        </g>
      </g>
    </svg>
  );
}

interface BuildingProps {
  slot: Slot;
  order: number;
  label: string;
  highlighted: boolean;
  dim: boolean;
  interactive: boolean;
  showLabel: boolean;
  youLabel: string;
  onSelect?: (s: Slot) => void;
}

function Building({ slot: s, order, label, highlighted, dim, interactive, showLabel, youLabel, onSelect }: BuildingProps) {
  const [cx, cy] = P(s.i + s.w / 2, s.j + s.d / 2);
  const topY = cy - s.h;
  const shown = highlighted ? `★ ${label} · ${youLabel}` : label;
  const labelW = shown.length * 7.6 + 30;
  const handleKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect?.(s);
    }
  };
  const palette =
    s.kind === 'library' ? { top: COLORS.indigo, left: '#3a477f', right: '#2c3765' }
    : s.kind === 'lab' ? { top: '#2f7f7a', left: '#24605e', right: '#1a4a49' }
    : s.kind === 'arcade' ? { top: '#5b4a7e', left: '#43375e', right: '#332a49' }
    : s.kind === 'passport' ? { top: '#9b7a3a', left: '#6f5629', right: '#58441f' }
    : s.kind === 'hub' ? { top: '#2c5a6b', left: '#22485a', right: '#183746' }
    : { top: highlighted ? '#3f8f8a' : COLORS.top, left: COLORS.left, right: COLORS.right };

  return (
    <g
      className={`city-building ${interactive ? 'interactive' : ''}`}
      style={{ animationDelay: `${0.15 + order * 0.07}s`, opacity: dim ? 0.82 : 1 }}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={label}
      data-building={s.id}
      onClick={interactive ? () => onSelect?.(s) : undefined}
      onKeyDown={interactive ? handleKey : undefined}
    >
      <ellipse cx={cx} cy={cy + 6} rx={s.w * 26} ry={s.d * 11} fill="rgba(0,0,0,.35)" />
      {highlighted && (
        <>
          <ellipse cx={cx} cy={cy + 4} rx={s.w * 34} ry={s.d * 16} fill="none" stroke={COLORS.glow} strokeWidth={3} className="pulse-ring" />
          <rect x={cx - 9} y={topY - 260} width={18} height={260} fill="url(#beam)" />
        </>
      )}
      <g className="hover-lift">
        {s.kind === 'hub' ? (
          <Hub s={s} />
        ) : s.kind === 'mentor' ? (
          <MentorTower s={s} />
        ) : (
          <>
            <Box i={s.i} j={s.j} w={s.w} d={s.d} h={s.h} seed={order * 97 + 13} {...palette} edge={highlighted ? COLORS.glow : undefined} litRatio={s.kind === 'grade' ? 0.62 : 0.75} />
            {(s.kind === 'grade' || s.kind === 'game') && <Box i={s.i + 0.35} j={s.j + 0.35} w={0.7} d={0.6} h={8} z={s.h} windows={false} top="#5a7f92" left="#38596a" right="#2a4655" />}
            {s.kind === 'lab' && (
              <g>
                <path d={`M${cx - 24} ${topY + 2} a 16 12 0 0 1 32 0 z`} fill="#3fb3aa" opacity={0.9} filter="url(#softGlow)" />
                <path d={`M${cx + 6} ${topY + 8} a 11 9 0 0 1 22 0 z`} fill="#47d6cc" opacity={0.8} />
              </g>
            )}
            {s.kind === 'library' && (
              <g transform={`translate(${cx} ${topY - 4})`}>
                <path d="M0 0 L-26 -10 L-26 -30 L0 -20 Z" fill={COLORS.cream} />
                <path d="M0 0 L26 -10 L26 -30 L0 -20 Z" fill="#e2dccb" />
                <path d="M0 0 L0 -20" stroke={COLORS.indigo} strokeWidth={2} />
              </g>
            )}
            {s.kind === 'arcade' && (
              <polygon points={pts([P(s.i, s.j, s.h), P(s.i + s.w, s.j, s.h), P(s.i + s.w, s.j + s.d, s.h), P(s.i, s.j + s.d, s.h)])} fill="none" stroke={COLORS.orange} strokeWidth={2.5} className="flow-dash" filter="url(#softGlow)" />
            )}
            {s.kind === 'passport' && <circle cx={cx} cy={topY - 2} r={10} fill="none" stroke="#f6d38c" strokeWidth={3} strokeDasharray="4 3" />}
          </>
        )}

        {/* floating sign */}
        <g className="bob" style={{ animationDelay: `${(order % 5) * 0.3}s` }}>
          {s.kind === 'grade' ? (
            <g transform={`translate(${cx} ${topY - 30})`}>
              <circle r={15} fill={highlighted ? COLORS.glow : COLORS.cream} stroke={highlighted ? '#eafffd' : COLORS.orange} strokeWidth={2.5} filter={highlighted ? 'url(#softGlow)' : undefined} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={15} fontWeight={800} fill={COLORS.navyText}>
                {s.grade}
              </text>
            </g>
          ) : s.kind === 'game' ? (
            <g transform={`translate(${cx} ${topY - 30})`}>
              <circle r={15} fill={COLORS.orange} stroke={COLORS.cream} strokeWidth={2.5} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={15}>
                {s.emoji}
              </text>
            </g>
          ) : s.kind !== 'hub' ? (
            <g transform={`translate(${cx} ${topY - (s.kind === 'library' ? 52 : s.kind === 'mentor' ? 42 : 26)})`}>
              <circle r={14} fill="rgba(13,37,48,.85)" stroke={COLORS.glow} strokeWidth={1.5} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={15}>
                {s.emoji}
              </text>
            </g>
          ) : null}
        </g>
        {/* name label */}
        <g className={`lbl ${showLabel ? 'lbl-on' : ''}`} transform={`translate(${cx} ${topY - (s.kind === 'hub' ? 150 : s.kind === 'library' ? 78 : 58)})`} pointerEvents="none">
          <rect x={-labelW / 2} y={-12} width={labelW} height={24} rx={12} fill="rgba(9,26,34,.92)" stroke={highlighted ? COLORS.glow : 'rgba(243,240,230,.25)'} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={700} fill={COLORS.cream}>
            {shown}
          </text>
        </g>
      </g>
    </g>
  );
}

function Hub({ s }: { s: Slot }) {
  const [cx, cy] = P(s.i + s.w / 2, s.j + s.d / 2);
  const towerH = 98;
  return (
    <g>
      <Box i={s.i} j={s.j} w={s.w} d={s.d} h={s.h} top="#25505f" left="#1f4252" right="#163545" seed={7} litRatio={0.8} />
      <Box i={s.i + 0.9} j={s.j + 0.9} w={2.2} d={2.2} h={towerH} z={s.h} top="#2f6476" left="#244e60" right="#1a3b4a" seed={11} litRatio={0.85} edge={COLORS.glow} />
      <Box i={s.i + 0.3} j={s.j + 0.3} w={0.9} d={0.9} h={40} z={s.h} seed={5} top="#3a6a7c" />
      <Box i={s.i + 2.9} j={s.j + 2.9} w={0.8} d={0.8} h={32} z={s.h} seed={6} top="#3a6a7c" />
      {/* emblem on the front faces */}
      <circle cx={P(s.i + 3.1, s.j + 2, s.h + towerH * 0.55)[0]} cy={P(s.i + 3.1, s.j + 2, s.h + towerH * 0.55)[1]} r={13} fill={COLORS.glow} opacity={0.85} filter="url(#softGlow)" />
      <text x={P(s.i + 3.1, s.j + 2, s.h + towerH * 0.55)[0]} y={P(s.i + 3.1, s.j + 2, s.h + towerH * 0.55)[1]} textAnchor="middle" dominantBaseline="central" fontSize={14} fill="#06323a" fontWeight={900}>
        ∞
      </text>
      {/* floating logo */}
      <g className="float-logo">
        <ellipse cx={cx} cy={cy - s.h - towerH - 12} rx={70} ry={22} fill="url(#hubPool)" />
        <image href={logoMarkDark} x={cx - 58} y={cy - s.h - towerH - 110} width={116} height={73} />
      </g>
      <ellipse cx={cx} cy={cy + 4} rx={150} ry={75} fill="none" stroke={COLORS.glow} strokeWidth={1.5} opacity={0.6} className="pulse-ring" />
    </g>
  );
}

function MentorTower({ s }: { s: Slot }) {
  const [cx, cy] = P(s.i + s.w / 2, s.j + s.d / 2);
  const top = cy - s.h;
  return (
    <g>
      <Box i={s.i} j={s.j} w={s.w} d={s.d} h={s.h} top="#4b5aa0" left="#38457f" right="#2b3566" seed={99} litRatio={0.5} />
      <line x1={cx} y1={top} x2={cx} y2={top - 34} stroke="#cfd8dc" strokeWidth={2} />
      <circle cx={cx} cy={top - 36} r={4} fill={COLORS.orange} className="blink" filter="url(#softGlow)" />
      <ellipse cx={cx} cy={top + 18} rx={30} ry={10} fill="none" stroke={COLORS.glow} strokeWidth={2} className="flow-dash" />
      <ellipse cx={cx} cy={top + 46} rx={24} ry={8} fill="none" stroke={COLORS.orange} strokeWidth={1.5} className="flow-dash" style={{ animationDirection: 'reverse' }} />
    </g>
  );
}

export const CityScene = memo(CitySceneImpl);
