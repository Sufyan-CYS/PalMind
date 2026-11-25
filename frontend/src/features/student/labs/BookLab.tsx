import { useRef, useState } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import type { Experiment } from '../../../services/types';
import type { LabOutcome } from '../LabPage';

/** Hosts the interactive 3D pop-up science book (a self-contained offline page in /books). */
export function BookLab({ experiment, onOutcome }: { experiment: Experiment; onOutcome: (o: LabOutcome) => void }) {
  const { lang } = useI18n();
  const url = String(experiment.config.url ?? '/books/science-popup/index.html');
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [done, setDone] = useState(false);
  const ar = lang === 'ar';

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#2a211a]" style={{ height: 'min(72vh, 640px)' }}>
        {!loaded && (
          <div className="absolute inset-0 flex items-center justify-center text-cream/80">
            <span className="animate-pulse text-lg">📖 {ar ? 'جارٍ فتح الكتاب…' : 'Opening the book…'}</span>
          </div>
        )}
        <iframe
          ref={frame}
          src={url}
          title={ar ? 'كتاب العلوم المنبثق' : 'Pop-up science book'}
          className={`h-full w-full transition-opacity duration-700 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          onLoad={() => setLoaded(true)}
          allow="fullscreen"
          sandbox="allow-scripts allow-same-origin"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-ghost" onClick={() => frame.current?.requestFullscreen?.()}>
          ⛶ {ar ? 'ملء الشاشة' : 'Full screen'}
        </button>
        <button
          className={`btn ${done ? 'btn-teal' : 'btn-primary'}`}
          disabled={done}
          onClick={() => {
            setDone(true);
            onOutcome({ observations: { book: 'science-popup', explored: true }, success: true });
          }}
        >
          {done ? '✓ ' : '📚 '}
          {ar ? 'أنهيت استكشاف الكتاب' : 'I explored the book'}
        </button>
      </div>
    </div>
  );
}
