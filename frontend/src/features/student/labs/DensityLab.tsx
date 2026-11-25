import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import type { Experiment } from '../../../services/types';
import type { LabOutcome } from '../LabPage';

type Obj = [code: string, ar: string, en: string, density: number];
const EMOJI: Record<string, string> = { wood: '🪵', stone: '🪨', ice: '🧊', coin: '🪙', apple: '🍎', key: '🔑', egg: '🥚' };

/** Float-or-sink tank: predict, drop, observe. Second experiment: add salt to float an egg. */
export function DensityLab({ experiment, onOutcome }: { experiment: Experiment; onOutcome: (o: LabOutcome) => void }) {
  const { lang } = useI18n();
  const objects = (experiment.config.objects as Obj[]) ?? null;
  const eggDensity = (experiment.config.egg_density as number) ?? 1.03;
  const [salt, setSalt] = useState(0);
  const [dropped, setDropped] = useState<Record<string, { predicted: 'float' | 'sink'; actual: 'float' | 'sink' }>>({});
  const [prediction, setPrediction] = useState<'float' | 'sink'>('float');
  const waterDensity = objects ? 1 : 1 + salt * 0.0015;

  useEffect(() => {
    if (!objects) return;
    const n = Object.keys(dropped).length;
    if (n === 0) return;
    const correct = Object.values(dropped).filter((d) => d.predicted === d.actual).length;
    onOutcome({ observations: { results: dropped, correct_predictions: correct }, success: n === objects.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped]);

  const eggFloats = waterDensity >= eggDensity;
  useEffect(() => {
    if (objects) return;
    onOutcome({ observations: { salt_grams_per_litre: salt * 2, water_density: Number(waterDensity.toFixed(3)), egg: eggFloats ? 'floats' : 'sinks' }, success: eggFloats });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salt]);

  const tank = (children: ReactNode) => (
    <div className="relative h-72 overflow-hidden rounded-2xl border-4 border-cream/20 bg-gradient-to-b from-transparent from-15% to-[#1b6f8a]/80" style={{ backgroundColor: '#0b1f28' }}>
      <div className="absolute inset-x-0 top-[15%] h-2 animate-pulse bg-cyan-200/30" />
      {children}
      {!objects && Array.from({ length: Math.floor(salt / 4) }).map((_, k) => (
        <span key={k} className="twinkle absolute h-1 w-1 rounded-full bg-white" style={{ left: `${(k * 23) % 95}%`, top: `${20 + ((k * 37) % 75)}%` }} />
      ))}
    </div>
  );

  if (!objects) {
    return (
      <div className="grid gap-6 md:grid-cols-[1fr_14rem]">
        {tank(
          <span className="absolute left-1/2 text-5xl transition-all duration-[1500ms] ease-out" style={{ top: eggFloats ? '8%' : '80%', transform: 'translateX(-50%)' }}>
            {EMOJI.egg}
          </span>,
        )}
        <div className="space-y-3">
          <label className="block text-sm">
            🧂 {salt * 2} g/L
            <input type="range" min={0} max={40} value={salt} onChange={(e) => setSalt(Number(e.target.value))} className="w-full accent-[#47d6cc]" />
          </label>
          <p className="text-sm">ρ💧 = {waterDensity.toFixed(3)} g/cm³</p>
          <p className="text-sm">ρ🥚 = {eggDensity} g/cm³</p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_15rem]">
      {tank(
        <div className="absolute inset-0 flex items-start justify-around px-2">
          {Object.entries(dropped).map(([code, d]) => (
            <span key={code} className="text-4xl transition-all duration-[1400ms] ease-out" style={{ marginTop: d.actual === 'float' ? '8%' : '58%' }}>
              {EMOJI[code]}
            </span>
          ))}
        </div>,
      )}
      <div className="space-y-3">
        <div className="flex gap-2">
          {(['float', 'sink'] as const).map((p) => (
            <button key={p} className={`btn flex-1 !py-1.5 ${prediction === p ? 'btn-teal' : 'btn-ghost'}`} onClick={() => setPrediction(p)}>
              {p === 'float' ? (lang === 'ar' ? '⬆ يطفو' : '⬆ Float') : lang === 'ar' ? '⬇ يغوص' : '⬇ Sink'}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {objects.map(([code, ar, en, density]) => {
            const done = dropped[code];
            return (
              <button
                key={code}
                disabled={!!done}
                className={`rounded-xl border p-2 text-sm ${done ? (done.predicted === done.actual ? 'border-teal-glow bg-teal/15' : 'border-orange bg-orange/10') : 'border-white/10 bg-white/5 hover:bg-white/10'}`}
                onClick={() => setDropped((d) => ({ ...d, [code]: { predicted: prediction, actual: density < 1 ? 'float' : 'sink' } }))}
              >
                <span className="text-2xl">{EMOJI[code]}</span>
                <span className="block">{lang === 'ar' ? ar : en}</span>
                {done && <span className="text-[10px]">ρ={density}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
