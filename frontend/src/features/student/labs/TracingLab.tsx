import { NotebookCheck } from '../support/NotebookCheck';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import type { Experiment } from '../../../services/types';
import type { LabOutcome } from '../LabPage';

const SIZE = 320;
const PEN = 16;

/** Compare the child's strokes with the letter: how much of the letter was covered (coverage)
 *  and how much of the drawing stayed on the letter (precision). */
export function scoreTracing(letterMask: Uint8ClampedArray, drawn: Uint8ClampedArray, near: Uint8ClampedArray) {
  let letter = 0;
  let covered = 0;
  let ink = 0;
  let inside = 0;
  for (let i = 3; i < letterMask.length; i += 4) {
    const isLetter = letterMask[i] > 0;
    const isInk = drawn[i] > 0;
    if (isLetter) {
      letter++;
      if (isInk) covered++;
    }
    if (isInk) {
      ink++;
      if (near[i] > 0) inside++;
    }
  }
  return { coverage: letter ? covered / letter : 0, precision: ink ? inside / ink : 0 };
}

export function TracingLab({ experiment, onOutcome }: { experiment: Experiment; onOutcome: (o: LabOutcome) => void }) {
  const { t } = useI18n();
  const { speak } = useVoice();
  const letters = (experiment.config.letters as string[]) ?? ['ب'];
  const font = String(experiment.config.font ?? 'Amiri, "Segoe UI", serif');
  const [idx, setIdx] = useState(0);
  const [result, setResult] = useState<{ coverage: number; precision: number; ok: boolean } | null>(null);
  const [passed, setPassed] = useState<Record<string, number>>({});
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<[number, number] | null>(null);
  const letter = letters[idx];

  const drawGuide = useCallback(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.fillStyle = '#0f2731';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.font = `bold 230px ${font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(243,240,230,.65)';
    ctx.strokeText(letter, SIZE / 2, SIZE / 2 + 10);
    ctx.fillStyle = 'rgba(71,214,204,.12)';
    ctx.fillText(letter, SIZE / 2, SIZE / 2 + 10);
    ctx.setLineDash([]);
  }, [letter, font]);

  const inkLayer = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    inkLayer.current = document.createElement('canvas');
    inkLayer.current.width = inkLayer.current.height = SIZE;
    drawGuide();
    setResult(null);
  }, [drawGuide]);

  const pos = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
  };
  const line = (a: [number, number], b: [number, number]) => {
    for (const c of [canvas.current, inkLayer.current]) {
      const ctx = c?.getContext('2d');
      if (!ctx) continue;
      ctx.strokeStyle = c === canvas.current ? '#e8ae45' : '#000';
      ctx.lineWidth = PEN;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.stroke();
    }
  };

  const check = () => {
    const mask = document.createElement('canvas');
    mask.width = mask.height = SIZE;
    const m = mask.getContext('2d');
    const near = document.createElement('canvas');
    near.width = near.height = SIZE;
    const n = near.getContext('2d');
    const ink = inkLayer.current?.getContext('2d');
    if (!m || !n || !ink) return;
    for (const [ctx, extra] of [[m, 0], [n, PEN * 1.6]] as const) {
      ctx.font = `bold 230px ${font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ctx.strokeStyle = '#000';
      ctx.fillText(letter, SIZE / 2, SIZE / 2 + 10);
      if (extra) {
        ctx.lineWidth = extra;
        ctx.lineJoin = 'round';
        ctx.strokeText(letter, SIZE / 2, SIZE / 2 + 10);
      }
    }
    const s = scoreTracing(m.getImageData(0, 0, SIZE, SIZE).data, ink.getImageData(0, 0, SIZE, SIZE).data, n.getImageData(0, 0, SIZE, SIZE).data);
    const ok = s.coverage >= 0.5 && s.precision >= 0.6;
    setResult({ ...s, ok });
    speak(ok ? t('traceGreat') : t('traceAgain'));
    if (ok) {
      const next = { ...passed, [letter]: Math.round(s.coverage * 100) };
      setPassed(next);
      const done = Object.keys(next).length;
      onOutcome({ observations: { traced: next }, success: done >= Math.min(3, letters.length) });
    }
  };

  const clear = () => {
    inkLayer.current?.getContext('2d')?.clearRect(0, 0, SIZE, SIZE);
    drawGuide();
    setResult(null);
  };

  return (
    <div className="grid gap-6 md:grid-cols-[auto_1fr]">
      <canvas
        ref={canvas}
        width={SIZE}
        height={SIZE}
        className="mx-auto w-full max-w-[320px] touch-none rounded-2xl border-2 border-teal/50"
        aria-label={`${t('traceLetter')} ${letter}`}
        onPointerDown={(e) => {
          drawing.current = true;
          last.current = pos(e);
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drawing.current || !last.current) return;
          const p = pos(e);
          line(last.current, p);
          last.current = p;
        }}
        onPointerUp={() => {
          drawing.current = false;
          last.current = null;
        }}
      />
      <div className="space-y-4">
        <p className="text-lg font-bold">✍️ {t('traceLetter')}: <span className="text-4xl text-orange">{letter}</span></p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={check}>{t('checkWord')}</button>
          <button className="btn btn-ghost" onClick={clear}>{t('clear')}</button>
          <button className="btn btn-ghost" onClick={() => setIdx((i) => (i + 1) % letters.length)}>{t('nextPage')} ←</button>
        </div>
        {result && (
          <div className={`fade-up rounded-xl p-3 ${result.ok ? 'bg-teal/20 text-teal-glow' : 'bg-orange/15 text-orange'}`} role="status">
            {result.ok ? `🌟 ${t('traceGreat')}` : `✏️ ${t('traceAgain')}`}
            <p className="text-xs text-cream/70">{t('traceCoverage')}: {Math.round(result.coverage * 100)}% · {t('tracePrecision')}: {Math.round(result.precision * 100)}%</p>
          </div>
        )}
        <NotebookCheck task={`اكتب حرف «${letter}» في الدفتر عدّة مرّات بخطّ واضح`} />
        <div className="flex flex-wrap gap-1" aria-label="letters">
          {letters.map((l, k) => (
            <button key={l} onClick={() => setIdx(k)} className={`h-10 w-10 rounded-lg text-xl ${k === idx ? 'bg-orange text-navy' : passed[l] ? 'bg-teal/40' : 'bg-white/5'}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
