import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext';

export function PageHeader({ icon, title, subtitle, back, actions }: { icon?: string; title: string; subtitle?: string; back?: string; actions?: ReactNode }) {
  const { t, dir } = useI18n();
  return (
    <div className="fade-up mb-6 flex flex-wrap items-center gap-4">
      {back && (
        <Link to={back} className="btn btn-ghost !h-10 !w-10 !p-0" aria-label={t('back2')}>
          {dir === 'rtl' ? '→' : '←'}
        </Link>
      )}
      {icon && <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 text-3xl">{icon}</span>}
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-black sm:text-3xl">{title}</h1>
        {subtitle && <p className="text-sm text-cream/60">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}
