import { useI18n } from '../../../i18n/I18nContext';
import type { ClassTree } from '../../../services/support';

const STAGE_NAMES = [
  ['بذرة', 'Seed'], ['نبتة', 'Sprout'], ['شتلة', 'Sapling'], ['شجرة صغيرة', 'Young tree'], ['شجرة زيتون', 'Olive tree'], ['شجرة مباركة', 'Blessed tree'],
];

/** The class's shared olive tree: it grows with the points of every student in the grade. */
export function OliveTree({ tree, compact = false }: { tree: ClassTree; compact?: boolean }) {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const s = tree.stage;
  const trunkH = [0, 18, 40, 62, 80, 92][s];
  const crown = [0, 10, 22, 34, 46, 54][s];
  const olives = Array.from({ length: Math.min(tree.olives, s >= 3 ? 24 : 0) }, (_, i) => {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = crown * 0.75 * Math.sqrt((i + 1) / 25);
    return { x: 100 + Math.cos(a) * r, y: 150 - trunkH - 6 + Math.sin(a) * r * 0.7 };
  });
  const toNext = tree.next_stage_points ? tree.next_stage_points - tree.points : 0;
  return (
    <div className={`card fade-up ${compact ? 'p-3' : 'p-5'}`}>
      <div className="flex items-center gap-3">
        <svg viewBox="0 0 200 170" className={compact ? 'h-24 w-28' : 'h-44 w-52'} role="img" aria-label={tx('شجرة زيتون الصف', 'Class olive tree')}>
          <ellipse cx="100" cy="155" rx="70" ry="10" fill="#6b4a2b" opacity="0.6" />
          {s === 0 && <ellipse cx="100" cy="148" rx="7" ry="5" fill="#8a6a3d" className="animate-pulse" />}
          {s >= 1 && (
            <g style={{ transformOrigin: '100px 150px' }} className="tree-sway">
              <path d={`M100 152 C ${98} ${150 - trunkH / 2}, ${103} ${150 - trunkH * 0.7}, 100 ${150 - trunkH}`} stroke="#7a5532" strokeWidth={4 + s * 2} fill="none" strokeLinecap="round" />
              {s >= 3 && <path d={`M100 ${150 - trunkH * 0.55} q -18 -8 -26 -22`} stroke="#7a5532" strokeWidth={3 + s} fill="none" strokeLinecap="round" />}
              {s >= 3 && <path d={`M100 ${150 - trunkH * 0.65} q 18 -6 24 -20`} stroke="#7a5532" strokeWidth={3 + s} fill="none" strokeLinecap="round" />}
              {s === 1 && <path d="M100 132 q -10 -6 -14 -14 q 10 2 14 14 q 6 -12 16 -12 q -4 10 -16 12" fill="#7fb069" />}
              {s >= 2 && (
                <g fill="#6f9b5a">
                  <ellipse cx="100" cy={150 - trunkH - 4} rx={crown} ry={crown * 0.7} opacity="0.95" />
                  <ellipse cx={100 - crown * 0.6} cy={150 - trunkH + crown * 0.15} rx={crown * 0.6} ry={crown * 0.45} fill="#5d8a4c" />
                  <ellipse cx={100 + crown * 0.6} cy={150 - trunkH + crown * 0.1} rx={crown * 0.6} ry={crown * 0.45} fill="#86b072" />
                </g>
              )}
              {olives.map((o, i) => <ellipse key={i} cx={o.x} cy={o.y} rx="3" ry="4" fill={i % 3 ? '#2f3b1c' : '#4b5d23'} />)}
            </g>
          )}
        </svg>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-teal-glow">🫒 {tx('شجرة زيتون صفّنا', 'Our class olive tree')}</p>
          <p className="text-lg font-black">{tx(STAGE_NAMES[s][0], STAGE_NAMES[s][1])}</p>
          <p className="text-xs text-cream/70">{tree.points} {tx('نقطة من', 'points from')} {tree.members} {tx('طالب', 'students')} · {tx('مساهمتك', 'yours')}: {tree.my_points}</p>
          {tree.next_stage_points ? (
            <>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-teal-glow to-orange" style={{ width: `${Math.min(100, (tree.points / tree.next_stage_points) * 100)}%` }} />
              </div>
              {!compact && <p className="mt-1 text-xs text-cream/60">{tx(`باقي ${toNext} نقطة لتكبر الشجرة! كل درس بتخلّصه بيسقيها.`, `${toNext} more points to grow! Every lesson waters it.`)}</p>}
            </>
          ) : (
            <p className="mt-1 text-xs text-orange">{tx('شجرتكم كبرت كلّها! 🎉', 'Your tree is fully grown! 🎉')}</p>
          )}
        </div>
      </div>
    </div>
  );
}
