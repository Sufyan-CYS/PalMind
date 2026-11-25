import { useEffect, useState } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import type { Experiment } from '../../../services/types';
import type { LabOutcome } from '../LabPage';

const MATERIAL_NAMES: Record<string, [string, string, string]> = {
  copper: ['نحاس', 'Copper', '#c87533'],
  iron: ['حديد', 'Iron', '#9aa4ab'],
  wood: ['خشب', 'Wood', '#a0703c'],
  plastic: ['بلاستيك', 'Plastic', '#5866a8'],
  glass: ['زجاج', 'Glass', '#9fd8e0'],
};

/** Simulated circuit: battery + switch + bulb (+ a material slot), with animated current. */
export function CircuitLab({ experiment, onOutcome }: { experiment: Experiment; onOutcome: (o: LabOutcome) => void }) {
  const { lang } = useI18n();
  const materials = (experiment.config.materials as string[]) ?? null;
  const conductors = new Set((experiment.config.conductors as string[]) ?? []);
  const maxB = (experiment.config.max_batteries as number) ?? 3;
  const [batteries, setBatteries] = useState(1);
  const [closed, setClosed] = useState(false);
  const [material, setMaterial] = useState<string | null>(materials ? materials[0] : null);
  const [tested, setTested] = useState<Record<string, boolean>>({});

  const conducts = material ? conductors.has(material) : true;
  const flowing = closed && batteries > 0 && conducts;
  const brightness = flowing ? batteries / maxB : 0;

  useEffect(() => {
    if (materials && closed && material) setTested((t) => ({ ...t, [material]: conductors.has(material) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed, material]);

  useEffect(() => {
    if (materials) {
      const all = materials.every((m) => m in tested);
      if (Object.keys(tested).length) onOutcome({ observations: { tested }, success: all });
    } else if (flowing) {
      onOutcome({ observations: { batteries, switch: 'closed', bulb: 'on', brightness: Math.round(brightness * 100) }, success: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tested, flowing, batteries]);

  const wire = 'M60 200 L60 60 L340 60 L340 200 L260 200 M180 200 L60 200';
  const name = (m: string) => (lang === 'ar' ? MATERIAL_NAMES[m]?.[0] : MATERIAL_NAMES[m]?.[1]) ?? m;

  return (
    <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
      <svg viewBox="0 0 400 260" className="w-full rounded-2xl bg-[#0b1f28]" role="img" aria-label="circuit">
        <path d={wire} fill="none" stroke={flowing ? '#47d6cc' : '#45606c'} strokeWidth={5} strokeLinejoin="round" filter={flowing ? 'url(#cg)' : undefined} />
        <defs>
          <filter id="cg"><feGaussianBlur stdDeviation="2.5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          <radialGradient id="bulbGlow"><stop offset="0%" stopColor="#ffe9a8" stopOpacity={0.95} /><stop offset="100%" stopColor="#e8ae45" stopOpacity={0} /></radialGradient>
        </defs>
        {/* electrons */}
        {flowing && Array.from({ length: 8 }).map((_, k) => (
          <circle key={k} r={3.5} fill="#eafffd">
            <animateMotion dur={`${3.2 - batteries * 0.6}s`} begin={`${-k * 0.4}s`} repeatCount="indefinite" path="M60 200 L60 60 L340 60 L340 200 L60 200" />
          </circle>
        ))}
        {/* batteries */}
        <g transform="translate(25 105)">
          {Array.from({ length: maxB }).map((_, k) => (
            <g key={k} transform={`translate(0 ${k * 34})`} opacity={k < batteries ? 1 : 0.2}>
              <rect width={70} height={26} rx={5} fill="#e8ae45" />
              <rect x={70} y={8} width={6} height={10} fill="#b9821f" />
              <text x={35} y={17} textAnchor="middle" fontSize={12} fill="#163847" fontWeight={800}>1.5V</text>
            </g>
          ))}
        </g>
        {/* bulb */}
        <g transform="translate(200 60)">
          <circle r={70 * brightness + 1} fill="url(#bulbGlow)" />
          <circle r={22} fill={flowing ? `rgba(255,233,168,${0.4 + brightness * 0.6})` : '#2b3e47'} stroke="#cfd8dc" strokeWidth={2} />
          <path d="M-8 2 q4 -10 8 0 q4 10 8 0" stroke={flowing ? '#ff9f1c' : '#6b7c84'} strokeWidth={2} fill="none" />
          <rect x={-10} y={20} width={20} height={12} fill="#9fb0b6" />
        </g>
        {/* switch */}
        <g transform="translate(180 200)" className="cursor-pointer" onClick={() => setClosed((c) => !c)}>
          <circle cx={0} cy={0} r={6} fill="#cfd8dc" />
          <circle cx={80} cy={0} r={6} fill="#cfd8dc" />
          <line x1={0} y1={0} x2={closed ? 80 : 66} y2={closed ? 0 : -38} stroke="#f3f0e6" strokeWidth={6} strokeLinecap="round" style={{ transition: 'all .3s' }} />
        </g>
        {/* material slot */}
        {material && (
          <g transform="translate(320 120)">
            <rect x={0} y={0} width={40} height={50} rx={6} fill={MATERIAL_NAMES[material]?.[2]} stroke="#f3f0e6" strokeWidth={1.5} />
            <text x={20} y={68} textAnchor="middle" fontSize={11} fill="#f3f0e6">{name(material)}</text>
          </g>
        )}
      </svg>

      <div className="space-y-4 md:w-56">
        <button className={`btn w-full ${closed ? 'btn-teal' : 'btn-ghost'}`} onClick={() => setClosed((c) => !c)} aria-pressed={closed}>
          {closed ? '🔌 ON' : '⭘ OFF'}
        </button>
        <label className="block text-sm">
          🔋 {batteries}
          <input type="range" min={0} max={maxB} value={batteries} onChange={(e) => setBatteries(Number(e.target.value))} className="w-full accent-[#e8ae45]" />
        </label>
        {materials && (
          <div className="space-y-2">
            {materials.map((m) => (
              <button key={m} className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-sm ${material === m ? 'border-orange bg-orange/10' : 'border-white/10'}`} onClick={() => setMaterial(m)}>
                <span>{name(m)}</span>
                <span>{m in tested ? (tested[m] ? '💡' : '🚫') : '?'}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
