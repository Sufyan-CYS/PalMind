import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import type { Experiment } from '../../../services/types';
import type { LabOutcome } from '../LabPage';

type Factor = 'light' | 'water' | 'temp';
const RANGE: Record<Factor, [number, number]> = { light: [0, 100], water: [0, 100], temp: [0, 45] };
const ICON: Record<Factor, string> = { light: '☀️', water: '💧', temp: '🌡️' };

/** Growth model: each factor contributes 1 at its ideal value and falls off linearly. */
export function growthRate(v: Record<Factor, number>, ideal: Record<Factor, number>): number {
  const f = (k: Factor, spread: number) => Math.max(0, 1 - Math.abs(v[k] - ideal[k]) / spread);
  if (v.light === 0) return 0; // no photosynthesis without light
  return f('light', 80) * f('water', 70) * f('temp', 22);
}

export function PlantLab({ experiment, onOutcome }: { experiment: Experiment; onOutcome: (o: LabOutcome) => void }) {
  const { lang } = useI18n();
  const ideal = (experiment.config.ideal as Record<Factor, number>) ?? { light: 70, water: 60, temp: 24 };
  const lock = (experiment.config.lock as Partial<Record<Factor, number>>) ?? {};
  const [v, setV] = useState<Record<Factor, number>>({ light: lock.light ?? 40, water: 40, temp: 18 });
  const [day, setDay] = useState(0);
  const [height, setHeight] = useState(0.05);
  const [running, setRunning] = useState(false);
  const timer = useRef<number>();

  const rate = growthRate(v, ideal);
  const health = v.light === 0 ? 0.2 : 0.4 + rate * 0.6;

  useEffect(() => {
    if (!running) return;
    timer.current = window.setInterval(() => {
      setDay((d) => {
        if (d >= 7) {
          setRunning(false);
          return d;
        }
        setHeight((h) => Math.min(1, h + rate * 0.13));
        return d + 1;
      });
    }, 600);
    return () => window.clearInterval(timer.current);
  }, [running, rate]);

  useEffect(() => {
    if (day === 7 && !running) {
      const success = lock.light === 0 ? true : height >= 0.7;
      onOutcome({ observations: { ...v, days: 7, height_cm: Math.round(height * 30), growth_rate: Number(rate.toFixed(2)) }, success });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, running]);

  const leafColor = `hsl(${60 + health * 70}, ${30 + health * 50}%, ${25 + health * 20}%)`;
  const stem = 20 + height * 150;

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_15rem]">
      <svg viewBox="0 0 300 260" className="w-full rounded-2xl bg-gradient-to-b from-[#0d2530] to-[#163847]" role="img" aria-label="plant">
        <circle cx={250} cy={40} r={10 + v.light / 6} fill="#e8ae45" opacity={v.light / 100} style={{ transition: 'all .5s' }} />
        {v.water > 10 && Array.from({ length: Math.round(v.water / 20) }).map((_, k) => (
          <line key={k} x1={60 + k * 20} y1={20} x2={56 + k * 20} y2={34} stroke="#7fd3ff" strokeWidth={2} className="twinkle" style={{ animationDelay: `${k * 0.2}s` }} />
        ))}
        <path d="M100 215 L200 215 L190 250 L110 250 Z" fill="#a0703c" />
        <rect x={95} y={208} width={110} height={10} rx={3} fill="#7a5530" />
        <g style={{ transition: 'all .6s ease' }}>
          <path d={`M150 210 Q ${150 + Math.sin(day) * 6} ${210 - stem / 2} 150 ${210 - stem}`} stroke={leafColor} strokeWidth={5} fill="none" style={{ transition: 'all .6s ease' }} />
          {Array.from({ length: Math.max(1, Math.floor(height * 8)) }).map((_, k) => {
            const y = 200 - (k + 1) * (stem / (Math.floor(height * 8) + 1));
            const side = k % 2 ? 1 : -1;
            return <ellipse key={k} cx={150 + side * 16} cy={y} rx={16} ry={7} fill={leafColor} transform={`rotate(${side * -25} ${150 + side * 16} ${y})`} className="fade-up" />;
          })}
          {height > 0.75 && <circle cx={150} cy={210 - stem - 6} r={9} fill="#f3f0e6" className="fade-up" />}
        </g>
        <text x={12} y={250} fontSize={13} fill="#f3f0e6">{lang === 'ar' ? 'اليوم' : 'Day'} {day}/7 · {Math.round(height * 30)} cm</text>
      </svg>
      <div className="space-y-3">
        {(Object.keys(RANGE) as Factor[]).map((k) => (
          <label key={k} className="block text-sm">
            {ICON[k]} {v[k]}{k === 'temp' ? '°C' : '%'}
            <input
              type="range"
              min={RANGE[k][0]}
              max={RANGE[k][1]}
              value={v[k]}
              disabled={running || lock[k] !== undefined}
              onChange={(e) => setV((p) => ({ ...p, [k]: Number(e.target.value) }))}
              className="w-full accent-[#47d6cc]"
            />
          </label>
        ))}
        <p className="text-xs text-cream/60">{lang === 'ar' ? 'معدل النمو' : 'Growth rate'}: {Math.round(rate * 100)}%</p>
        <button
          className="btn btn-primary w-full"
          disabled={running}
          onClick={() => {
            setDay(0);
            setHeight(0.05);
            setRunning(true);
          }}
        >
          🌱 {lang === 'ar' ? 'ابدأ 7 أيام' : 'Run 7 days'}
        </button>
      </div>
    </div>
  );
}
