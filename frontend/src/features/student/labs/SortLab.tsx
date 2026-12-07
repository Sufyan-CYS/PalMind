import { useState } from 'react';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import type { Experiment } from '../../../services/types';
import type { LabOutcome } from '../LabPage';

interface Category { id: string; emoji: string; ar: string; en: string }
interface Item { emoji: string; ar: string; en: string; cat: string }

/** Tap (or drag) each picture into the right group - e.g. which sense do we use? */
export function SortLab({ experiment, onOutcome }: { experiment: Experiment; onOutcome: (o: LabOutcome) => void }) {
  const { t, lang } = useI18n();
  const { speak } = useVoice();
  const cats = (experiment.config.categories as Category[]) ?? [];
  const items = (experiment.config.items as Item[]) ?? [];
  const [placed, setPlaced] = useState<Record<number, string>>({});
  const [picked, setPicked] = useState<number | null>(null);
  const [shake, setShake] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const name = (x: { ar: string; en: string }) => (lang === 'ar' ? x.ar : x.en);

  const drop = (cat: string, itemIdx = picked) => {
    if (itemIdx === null) return;
    const item = items[itemIdx];
    if (item.cat === cat) {
      const next = { ...placed, [itemIdx]: cat };
      setPlaced(next);
      setPicked(null);
      speak(name(item));
      if (Object.keys(next).length === items.length) {
        onOutcome({ observations: { items: items.length, mistakes }, success: true });
        speak(t('traceGreat'));
      }
    } else {
      setMistakes((m) => m + 1);
      setShake(cat);
      window.setTimeout(() => setShake(null), 500);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex min-h-20 flex-wrap justify-center gap-2 rounded-2xl bg-white/5 p-3" aria-label="items">
        {items.map((it, i) =>
          placed[i] ? null : (
            <button
              key={i}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
              onClick={() => setPicked(i === picked ? null : i)}
              className={`flex flex-col items-center rounded-2xl border p-2 transition hover:-translate-y-1 ${picked === i ? 'scale-110 border-orange bg-orange/20' : 'border-white/10 bg-navy'}`}
            >
              <span className="text-4xl">{it.emoji}</span>
              <span className="text-xs">{name(it)}</span>
            </button>
          ),
        )}
        {Object.keys(placed).length === items.length && <p className="py-4 text-xl font-bold text-teal-glow">🌟 {t('success')}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cats.map((c) => (
          <div
            key={c.id}
            role="button"
            tabIndex={0}
            onClick={() => drop(c.id)}
            onKeyDown={(e) => e.key === 'Enter' && drop(c.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => drop(c.id, Number(e.dataTransfer.getData('text/plain')))}
            className={`min-h-28 rounded-2xl border-2 border-dashed p-3 transition ${picked !== null ? 'border-orange/70 bg-orange/5' : 'border-teal/40'} ${shake === c.id ? 'animate-[wiggle_.4s] border-red-400 bg-red-500/10' : ''}`}
            aria-label={name(c)}
          >
            <p className="font-bold">{c.emoji} {name(c)}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {items.map((it, i) => placed[i] === c.id && <span key={i} className="fade-up text-2xl" title={name(it)}>{it.emoji}</span>)}
            </div>
          </div>
        ))}
      </div>
      <p className="text-center text-xs text-cream/60">{t('sortHint')} · ❌ {mistakes}</p>
    </div>
  );
}
