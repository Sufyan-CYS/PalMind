import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import type { GameFinish } from '../GamePlayPage';

interface Card { id: number; pair: number; text: string }

/** Flip cards and match pairs (term <-> meaning). */
export function MemoryGame({ config, onFinish }: { config: Record<string, unknown>; onFinish: (f: GameFinish) => void }) {
  const { t } = useI18n();
  const pairs = (config.pairs as [string, string][]) ?? [];
  const cards = useMemo<Card[]>(() => {
    const list: Card[] = [];
    pairs.forEach(([a, b], k) => {
      list.push({ id: k * 2, pair: k, text: a });
      list.push({ id: k * 2 + 1, pair: k, text: b });
    });
    return list.sort(() => Math.random() - 0.5);
  }, [pairs]);
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const start = useRef(Date.now());
  const done = useRef(false);

  useEffect(() => {
    if (open.length !== 2) return;
    const [a, b] = open.map((id) => cards.find((c) => c.id === id)!);
    const id = window.setTimeout(() => {
      if (a.pair === b.pair) setMatched((m) => new Set(m).add(a.pair));
      setOpen([]);
    }, a.pair === b.pair ? 350 : 850);
    setMoves((m) => m + 1);
    return () => window.clearTimeout(id);
  }, [open, cards]);

  useEffect(() => {
    if (!done.current && pairs.length > 0 && matched.size === pairs.length) {
      done.current = true;
      // perfect play = pairs moves; each extra move costs a little
      const score = Math.max(1, pairs.length * 2 - Math.max(0, moves - pairs.length));
      onFinish({ score: Math.min(score, pairs.length * 2), max: pairs.length * 2, seconds: (Date.now() - start.current) / 1000 });
    }
  }, [matched, pairs.length, moves, onFinish]);

  return (
    <div>
      <p className="mb-4 text-center text-sm text-cream/70">{t('moves')}: {moves} · ✅ {matched.size}/{pairs.length}</p>
      <div className="mx-auto grid max-w-2xl grid-cols-3 gap-3 sm:grid-cols-4">
        {cards.map((c) => {
          const isOpen = open.includes(c.id) || matched.has(c.pair);
          return (
            <button
              key={c.id}
              aria-label={isOpen ? c.text : 'card'}
              disabled={isOpen || open.length === 2}
              onClick={() => setOpen((o) => [...o, c.id])}
              className="book-stage aspect-[4/3]"
            >
              <span className="relative block h-full w-full transition-transform duration-500" style={{ transformStyle: 'preserve-3d', transform: isOpen ? 'rotateY(180deg)' : 'none' }}>
                <span className="absolute inset-0 flex items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-teal to-indigo text-3xl" style={{ backfaceVisibility: 'hidden' }}>
                  ♾️
                </span>
                <span
                  className={`absolute inset-0 flex items-center justify-center rounded-2xl border p-2 text-center text-sm font-bold sm:text-base ${matched.has(c.pair) ? 'border-teal-glow bg-teal/30' : 'border-orange/50 bg-navy'}`}
                  style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                  dir="auto"
                >
                  {c.text}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
