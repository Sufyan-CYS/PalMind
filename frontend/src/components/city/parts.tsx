/** Reusable isometric SVG pieces: boxes with lit windows, trees, people, buses, wind turbines. */
import { memo } from 'react';
import { COLORS, P, pts, rng, type Pt } from './iso';

interface BoxProps {
  i: number;
  j: number;
  w: number;
  d: number;
  h: number;
  z?: number;
  top?: string;
  left?: string;
  right?: string;
  windows?: boolean;
  seed?: number;
  litRatio?: number;
  edge?: string;
}

/** An extruded box (building block) with procedurally lit, flickering windows. */
export const Box = memo(function Box({
  i, j, w, d, h, z = 0, top = COLORS.top, left = COLORS.left, right = COLORS.right,
  windows = true, seed = 1, litRatio = 0.6, edge,
}: BoxProps) {
  const T = [P(i, j, z + h), P(i + w, j, z + h), P(i + w, j + d, z + h), P(i, j + d, z + h)];
  const L = [P(i, j + d, z), P(i + w, j + d, z), P(i + w, j + d, z + h), P(i, j + d, z + h)];
  const R = [P(i + w, j, z), P(i + w, j + d, z), P(i + w, j + d, z + h), P(i + w, j, z + h)];
  const wins: { poly: Pt[]; lit: boolean; flicker: boolean; delay: number }[] = [];
  if (windows && h > 22) {
    const r = rng(seed);
    const floors = Math.max(1, Math.floor((h - 14) / 11));
    const floorH = (h - 14) / floors;
    const cols = (len: number) => Math.max(1, Math.round(len * 2.2));
    const addFace = (len: number, at: (u: number, zz: number) => Pt) => {
      const n = cols(len);
      for (let f = 0; f < floors; f++) {
        for (let c = 0; c < n; c++) {
          const u0 = (c + 0.25) / n;
          const u1 = (c + 0.75) / n;
          const z0 = z + 8 + f * floorH + floorH * 0.2;
          const z1 = z0 + floorH * 0.55;
          const lit = r() < litRatio;
          wins.push({
            poly: [at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)],
            lit,
            flicker: lit && r() < 0.25,
            delay: r() * 7,
          });
        }
      }
    };
    addFace(w, (u, zz) => P(i + u * w, j + d, zz)); // front-left face
    addFace(d, (u, zz) => P(i + w, j + u * d, zz)); // front-right face
  }
  return (
    <g>
      <polygon points={pts(L)} fill={left} />
      <polygon points={pts(R)} fill={right} />
      <polygon points={pts(T)} fill={top} stroke={edge} strokeWidth={edge ? 1.5 : 0} />
      {wins.map((win, k) => (
        <polygon
          key={k}
          points={pts(win.poly)}
          fill={win.lit ? (k % 5 === 0 ? COLORS.windowWarm : COLORS.windowOn) : COLORS.windowOff}
          opacity={win.lit ? 0.95 : 1}
          className={win.flicker ? 'win-flicker' : undefined}
          style={win.flicker ? { animationDelay: `${win.delay}s` } : undefined}
          filter={win.lit ? 'url(#winGlow)' : undefined}
        />
      ))}
    </g>
  );
});

export const Tree = memo(function Tree({ i, j, s = 1, seed = 1 }: { i: number; j: number; s?: number; seed?: number }) {
  const [x, y] = P(i, j);
  const r = rng(seed);
  const c = COLORS.tree;
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={2} rx={12 * s} ry={5 * s} fill="rgba(0,0,0,.35)" />
      <g className="sway" style={{ animationDelay: `${r() * 4}s` }}>
        <rect x={-1.5} y={-10 * s} width={3} height={10 * s} fill="#0c2028" />
        <circle cx={-5 * s} cy={-14 * s} r={8 * s} fill={c[0]} />
        <circle cx={5 * s} cy={-15 * s} r={7.5 * s} fill={c[1]} />
        <circle cx={0} cy={-21 * s} r={8 * s} fill={c[2]} />
      </g>
    </g>
  );
});

const VESTS = [COLORS.orange, COLORS.teal, '#c9d84a', COLORS.indigo, COLORS.cream];

/** A tiny student figure. Drawn at the origin; position it with a transform or animateMotion. */
export function Person({ seed = 1 }: { seed?: number }) {
  const r = rng(seed);
  const vest = VESTS[Math.floor(r() * VESTS.length)];
  return (
    <g>
      <ellipse cx={0} cy={0} rx={4} ry={1.8} fill="rgba(0,0,0,.4)" />
      <rect x={-1.6} y={-6} width={1.4} height={6} fill="#0b1d26" />
      <rect x={0.3} y={-6} width={1.4} height={6} fill="#0b1d26" />
      <rect x={-2.6} y={-12.5} width={5.2} height={7} rx={1.5} fill={vest} />
      <rect x={-3.4} y={-12} width={2} height={5} rx={1} fill="#0f2731" />
      <circle cx={0} cy={-15} r={2.4} fill="#f1d2b0" />
      <path d="M-2.6 -15.5 a2.6 2.6 0 0 1 5.2 0 z" fill={r() > 0.5 ? COLORS.cream : COLORS.orange} />
    </g>
  );
}

/** An electric school bus with headlights. */
export function Bus() {
  return (
    <g>
      <ellipse cx={0} cy={3} rx={15} ry={6} fill="rgba(0,0,0,.45)" />
      <polygon points="-14,-2 0,-9 14,-2 0,5" fill="#b9821f" />
      <polygon points="-14,-2 0,5 0,-4 -14,-11" fill={COLORS.orange} />
      <polygon points="14,-2 0,5 0,-4 14,-11" fill="#c8902f" />
      <polygon points="-14,-11 0,-18 14,-11 0,-4" fill="#f2c36a" />
      <polygon points="-12,-7 -2,-2 -2,-5 -12,-10" fill="#18303b" />
      <circle cx={13} cy={-3} r={2} fill="#fff6d0" />
      <ellipse cx={26} cy={3} rx={16} ry={6} fill="url(#headlight)" />
    </g>
  );
}

/** Wind turbine with rotating blades and a blinking aviation light. */
export function Turbine({ i, j, h = 95, speed = 6 }: { i: number; j: number; h?: number; speed?: number }) {
  const [x, y] = P(i, j);
  const hubY = y - h;
  return (
    <g>
      <ellipse cx={x} cy={y + 1} rx={10} ry={4} fill="rgba(0,0,0,.35)" />
      <polygon points={`${x - 3},${y} ${x + 3},${y} ${x + 1.2},${hubY} ${x - 1.2},${hubY}`} fill="#cfd8dc" />
      <g>
        <animateTransform attributeName="transform" type="rotate" from={`0 ${x} ${hubY}`} to={`360 ${x} ${hubY}`} dur={`${speed}s`} repeatCount="indefinite" />
        {[0, 120, 240].map((a) => (
          <path key={a} d={`M${x} ${hubY} q 3 -12 0 -34 q -3 22 0 34`} fill="#eef3f5" transform={`rotate(${a} ${x} ${hubY})`} />
        ))}
      </g>
      <circle cx={x} cy={hubY} r={3} fill="#9fb0b6" />
      <circle cx={x} cy={hubY - 3} r={2.2} fill="#ff5a5a" className="blink" />
    </g>
  );
}

/** Street lamp casting warm light. */
export function Lamp({ i, j }: { i: number; j: number }) {
  const [x, y] = P(i, j);
  return (
    <g>
      <ellipse cx={x} cy={y} rx={18} ry={8} fill="url(#lampPool)" />
      <rect x={x - 0.8} y={y - 22} width={1.6} height={22} fill="#456" />
      <circle cx={x} cy={y - 23} r={2.4} fill="#ffe2a0" filter="url(#softGlow)" />
    </g>
  );
}
