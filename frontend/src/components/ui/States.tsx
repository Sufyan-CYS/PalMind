import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import type { ApiError } from '../../services/api';
import type { ApiState } from '../../hooks/useApi';

export function Spinner({ label }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-3 py-16 text-cream/70">
      <span className="relative h-12 w-12">
        <span className="absolute inset-0 animate-spin rounded-full border-4 border-teal/20 border-t-teal-glow" />
        <span className="absolute inset-3 animate-ping rounded-full bg-orange/40" />
      </span>
      {label && <span className="text-sm">{label}</span>}
    </div>
  );
}

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton h-32 rounded-2xl" />
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError | Error | string; onRetry?: () => void }) {
  const { t } = useI18n();
  const offline = typeof error === 'object' && 'status' in error && error.status === 0;
  const msg = typeof error === 'string' ? error : offline ? t('offline') : error.message;
  return (
    <div role="alert" className="card mx-auto my-10 max-w-md p-6 text-center">
      <div className="mb-2 text-4xl">{offline ? '📡' : '⚠️'}</div>
      <h3 className="mb-1 font-bold">{t('error')}</h3>
      <p className="mb-4 text-sm text-cream/70">{msg}</p>
      {onRetry && (
        <button className="btn btn-teal" onClick={onRetry}>
          {t('retry')}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ text }: { text?: string }) {
  const { t } = useI18n();
  return <p className="py-10 text-center text-cream/60">{text ?? t('empty')}</p>;
}

/** Renders loading / error / content for a `useApi` state, plus an "offline copy" ribbon. */
export function DataView<T>({ state, children, skeleton }: { state: ApiState<T>; children: (data: T) => ReactNode; skeleton?: ReactNode }) {
  const { t } = useI18n();
  if (state.loading && !state.data) return <>{skeleton ?? <Spinner label={t('loading')} />}</>;
  if (state.error && !state.data) return <ErrorState error={state.error} onRetry={state.reload} />;
  if (!state.data) return <EmptyState />;
  return (
    <>
      {state.fromCache && (
        <div className="mb-4 rounded-xl border border-orange/30 bg-orange/10 px-4 py-2 text-sm text-orange">📡 {t('offlineData')}</div>
      )}
      {children(state.data)}
    </>
  );
}

export function ProgressRing({ value, size = 56, stroke = 6, color = '#47d6cc', label }: { value: number; size?: number; stroke?: number; color?: string; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `${Math.round(v * 100)}%`}>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,.12)" strokeWidth={stroke} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={stroke}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - v)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset 1s ease' }}
      />
      <text x="50%" y="52%" dominantBaseline="middle" textAnchor="middle" fill="#f3f0e6" fontSize={size * 0.26} fontWeight={700}>
        {Math.round(v * 100)}%
      </text>
    </svg>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="card fade-up max-h-[90vh] w-full max-w-lg overflow-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="btn-ghost btn !px-3 !py-1" onClick={onClose} aria-label="close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
