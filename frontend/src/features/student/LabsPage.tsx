import { Link } from 'react-router-dom';
import { DataView, SkeletonGrid } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import { PageHeader } from './PageHeader';

const ICON: Record<string, string> = { circuit: '💡', density: '🌊', plant: '🌱', book3d: '📖', tracing: '✍️', mathlab: '🔢', sort: '👁️' };

export default function LabsPage() {
  const { t, L } = useI18n();
  const labs = useApi(() => studentApi.labs(), []);
  return (
    <div>
      <PageHeader icon="🧪" title={t('labs')} back="/app" />
      <DataView state={labs} skeleton={<SkeletonGrid count={3} />}>
        {(list) => (
          <div className="grid gap-5 md:grid-cols-3">
            {list.map((l, k) => (
              <Link key={l.id} to={`/app/labs/${l.id}`} className="card fade-up group overflow-hidden transition hover:-translate-y-1 hover:border-teal-glow" style={{ animationDelay: `${k * 0.08}s` }}>
                <div className="flex h-36 items-center justify-center bg-[radial-gradient(circle,#2a969055,transparent_70%)] text-7xl transition group-hover:scale-110">{ICON[l.lab_type]}</div>
                <div className="p-5">
                  <p className="text-lg font-bold">{L(l, 'title')}</p>
                  <p className="mt-1 text-sm text-cream/70">{L(l, 'description')}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </DataView>
    </div>
  );
}
