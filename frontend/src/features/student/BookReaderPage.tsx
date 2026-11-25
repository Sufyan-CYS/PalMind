import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Logo } from '../../components/ui/Logo';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import type { Book } from '../../services/types';
import { PageHeader } from './PageHeader';

/** 3D flip-book reader: leaves rotate around the spine with real perspective. */
export default function BookReaderPage() {
  const { id } = useParams();
  const bookId = Number(id);
  const book = useApi(() => studentApi.book(bookId), [bookId]);
  const { L } = useI18n();
  return (
    <DataView state={book}>
      {(b) => (
        <div>
          <PageHeader icon="📖" title={L(b, 'title')} back="/app/books" />
          <FlipBook book={b} />
        </div>
      )}
    </DataView>
  );
}

function FlipBook({ book }: { book: Book }) {
  const { t, L, dir, lang } = useI18n();
  const rtl = dir === 'rtl';
  const pages = book.pages ?? [];

  const faces: ReactNode[] = [
    <div key="cover" className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-cream" style={{ background: `linear-gradient(135deg, ${book.cover_color}, #0d2530)` }}>
      <Logo size={46} />
      <p className="text-2xl font-black">{L(book, 'title')}</p>
      <p className="text-xs text-cream/60">{t('readBook')} →</p>
    </div>,
    ...pages.map((p) => (
      <div key={p.id} className="flex h-full flex-col bg-[linear-gradient(#f7f3e8,#efe8d6)] p-6 text-navy sm:p-8" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <span className="text-5xl">{p.icon}</span>
        <h3 className="mt-3 text-xl font-black">{L(p, 'title')}</h3>
        <p className="mt-3 leading-loose">{L(p, 'body')}</p>
        <span className="mt-auto text-center text-xs text-navy/50">{t('page')} {p.page_number}</span>
      </div>
    )),
  ];
  if (faces.length % 2 === 1) {
    faces.push(
      <div key="end" className="flex h-full items-center justify-center bg-navy text-6xl" style={{ background: `linear-gradient(135deg, #0d2530, ${book.cover_color})` }}>♾️</div>,
    );
  }
  const leaves = faces.length / 2;
  const [flipped, setFlipped] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
      const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === forward) setFlipped((f) => Math.min(leaves, f + 1));
      if (e.key === backward) setFlipped((f) => Math.max(0, f - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [leaves, rtl]);

  const angle = rtl ? 180 : -180;
  const shift = flipped === 0 ? (rtl ? '25%' : '-25%') : flipped === leaves ? (rtl ? '-25%' : '25%') : '0%';

  return (
    <div className="flex flex-col items-center">
      <div className="book-stage w-full max-w-3xl py-6">
        <div className="relative mx-auto aspect-[3/2] w-full transition-transform duration-700" style={{ transform: `translateX(${shift}) rotateX(8deg)`, transformStyle: 'preserve-3d' }}>
          {Array.from({ length: leaves }).map((_, k) => {
            const isFlipped = k < flipped;
            const z = isFlipped ? k : leaves - k;
            return (
              <div
                key={k}
                className="book-page absolute top-0 h-full w-1/2 cursor-pointer"
                style={{
                  [rtl ? 'right' : 'left']: '50%',
                  transformOrigin: rtl ? 'right center' : 'left center',
                  transform: isFlipped ? `rotateY(${angle}deg)` : 'rotateY(0deg)',
                  zIndex: z,
                }}
                onClick={() => setFlipped(isFlipped ? k : k + 1)}
                role="button"
                aria-label={isFlipped ? t('prev') : t('nextPage')}
              >
                <div className="absolute inset-0 overflow-hidden rounded-e-xl shadow-xl" style={{ backfaceVisibility: 'hidden' }}>
                  {faces[k * 2]}
                  <div className={`pointer-events-none absolute inset-y-0 ${rtl ? 'right-0 bg-gradient-to-l' : 'left-0 bg-gradient-to-r'} w-8 from-black/25 to-transparent`} />
                </div>
                <div className="absolute inset-0 overflow-hidden rounded-s-xl shadow-xl" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
                  {faces[k * 2 + 1]}
                  <div className={`pointer-events-none absolute inset-y-0 ${rtl ? 'left-0 bg-gradient-to-r' : 'right-0 bg-gradient-to-l'} w-8 from-black/25 to-transparent`} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button className="btn btn-ghost" disabled={flipped === 0} onClick={() => setFlipped((f) => f - 1)}>{t('prev')}</button>
        <span className="text-sm text-cream/60">{flipped}/{leaves}</span>
        <button className="btn btn-primary" disabled={flipped === leaves} onClick={() => setFlipped((f) => f + 1)}>{t('nextPage')}</button>
      </div>
    </div>
  );
}
