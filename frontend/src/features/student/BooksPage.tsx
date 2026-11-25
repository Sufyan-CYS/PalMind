import { Link } from 'react-router-dom';
import { DataView, SkeletonGrid } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import { PageHeader } from './PageHeader';

/** Library shelf: each book is a 3D CSS object that opens on hover. */
export default function BooksPage() {
  const { t, L } = useI18n();
  const books = useApi(() => studentApi.books(), []);
  return (
    <div>
      <PageHeader icon="📚" title={t('books')} back="/app" />
      <DataView state={books} skeleton={<SkeletonGrid />}>
        {(list) => (
          <div className="grid grid-cols-2 gap-10 py-6 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((b, k) => (
              <Link key={b.id} to={`/app/books/${b.id}`} className="book-stage group fade-up mx-auto block" style={{ animationDelay: `${k * 0.08}s` }} aria-label={L(b, 'title')}>
                <div
                  className="relative h-56 w-40 transition-transform duration-700 group-hover:[transform:rotateY(-28deg)_rotateX(6deg)]"
                  style={{ transformStyle: 'preserve-3d', transform: 'rotateY(-18deg) rotateX(4deg)' }}
                >
                  {/* pages block */}
                  <div className="absolute top-1 h-[calc(100%-8px)] w-6 bg-[repeating-linear-gradient(90deg,#f3f0e6,#f3f0e6_2px,#d9d3c1_3px)]" style={{ transform: 'translateZ(-12px) rotateY(90deg)', right: '-12px' }} />
                  <div className="absolute inset-0 rounded-e-lg bg-[#e9e3d2]" style={{ transform: 'translateZ(-24px)' }} />
                  {/* cover */}
                  <div className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-e-lg p-4 shadow-2xl" style={{ background: `linear-gradient(135deg, ${b.cover_color}, #0d2530)` }}>
                    <span className="absolute inset-y-0 start-0 w-3 bg-black/25" />
                    <span className="text-xs font-bold tracking-widest text-cream/60">PALMIND</span>
                    <p className="text-lg leading-snug font-black text-cream">{L(b, 'title')}</p>
                    <span className="text-xs text-orange">{t('readBook')} →</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </DataView>
    </div>
  );
}
