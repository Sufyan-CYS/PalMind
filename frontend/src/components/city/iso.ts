/** Isometric projection helpers for the PalMind city (2:1 dimetric, like classic city builders). */
export const TW = 64; // tile width in SVG units
export const TH = 32; // tile height

export type Pt = [number, number];

/** Grid (i, j) at height z  ->  SVG point. +i goes down-right, +j goes down-left. */
export function P(i: number, j: number, z = 0): Pt {
  return [((i - j) * TW) / 2, ((i + j) * TH) / 2 - z];
}

export const pts = (arr: Pt[]) => arr.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

export const pathD = (arr: Pt[]) => arr.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');

/** Small deterministic PRNG so the city looks the same on every render. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const COLORS = {
  ground: '#0f2b37',
  groundEdge: '#0a1f28',
  grid: 'rgba(71,214,204,0.05)',
  road: '#0b2029',
  roadLine: 'rgba(232,174,69,0.35)',
  top: '#3f6478',
  left: '#2c4b5d',
  right: '#1d3746',
  windowOff: '#132a35',
  windowOn: '#e8ae45',
  windowWarm: '#ffd48a',
  glow: '#47d6cc',
  teal: '#2a9690',
  orange: '#e8ae45',
  indigo: '#5866a8',
  cream: '#f3f0e6',
  navyText: '#163847',
  tree: ['#123540', '#16404c', '#1a4a57'],
};
