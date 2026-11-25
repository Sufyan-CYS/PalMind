import { useState } from 'react';

/** Minimal single-series bar chart: thin rounded bars, recessive baseline, hover tooltip. */
export function BarChart({ data, color = '#2a9690', height = 160, format = (v: number) => String(v) }: {
  data: { label: string; value: number; tip?: string }[];
  color?: string;
  height?: number;
  format?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const W = 100 / Math.max(data.length, 1);
  return (
    <div className="relative" dir="ltr">
      <svg viewBox={`0 0 100 ${height / 4}`} preserveAspectRatio="none" className="w-full" style={{ height }} role="img" aria-label="bar chart">
        <line x1={0} y1={height / 4} x2={100} y2={height / 4} stroke="rgba(243,240,230,.2)" strokeWidth={0.3} />
        {data.map((d, k) => {
          const h = (d.value / max) * (height / 4 - 2);
          return (
            <g key={k} onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)}>
              <rect x={k * W} y={0} width={W} height={height / 4} fill="transparent" />
              <rect x={k * W + W * 0.22} y={height / 4 - h} width={W * 0.56} height={Math.max(h, 0.3)} rx={0.8} fill={color} opacity={hover === null || hover === k ? 1 : 0.55} style={{ transition: 'all .6s' }} />
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex text-[10px] text-cream/55">
        {data.map((d, k) => (
          <span key={k} className="truncate text-center" style={{ width: `${W}%` }}>{d.label}</span>
        ))}
      </div>
      {hover !== null && (
        <div className="pointer-events-none absolute -top-2 rounded-lg bg-navy-night px-2 py-1 text-xs shadow-lg" style={{ left: `${(hover + 0.5) * W}%`, transform: 'translate(-50%,-100%)' }}>
          <b>{format(data[hover].value)}</b> · {data[hover].tip ?? data[hover].label}
        </div>
      )}
    </div>
  );
}
