import { Link, useParams } from 'react-router-dom';
import { DataView, ProgressRing, SkeletonGrid } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import { PageHeader } from './PageHeader';

export default function SubjectPage() {
  const { id } = useParams();
  const subjectId = Number(id);
  const { t, L } = useI18n();
  const subject = useApi(() => studentApi.subject(subjectId), [subjectId]);
  const lessons = useApi(() => studentApi.lessons(subjectId), [subjectId]);

  return (
    <div>
      <DataView state={subject}>
        {(s) => <PageHeader icon={s.icon} title={L(s, 'name')} subtitle={`${s.lessons_count} ${t('lessons')}`} back="/app" />}
      </DataView>
      <DataView state={lessons} skeleton={<SkeletonGrid />}>
        {(list) => (
          <ol className="relative space-y-4 border-s-2 border-dashed border-teal/40 ps-6">
            {list.map((l, k) => {
              const status = l.status === 'completed' ? t('completed') : l.status === 'in_progress' ? t('inProgress') : t('new');
              return (
                <li key={l.id} className="fade-up relative" style={{ animationDelay: `${k * 0.07}s` }}>
                  <span className={`absolute -start-[34px] top-5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${l.status === 'completed' ? 'bg-teal-glow text-navy' : 'bg-navy border-2 border-teal'}`}>
                    {l.status === 'completed' ? '✓' : k + 1}
                  </span>
                  <Link to={`/app/lessons/${l.id}`} className="card flex items-center gap-4 p-5 transition hover:-translate-y-0.5 hover:border-orange/50">
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-bold">{L(l, 'title')}</p>
                      <p className="mt-1 text-sm text-cream/70">{L(l, 'summary')}</p>
                      <div className="mt-2 flex gap-2">
                        <span className="chip">{status}</span>
                        <span className="chip">{t('difficulty')}: {'●'.repeat(l.difficulty)}</span>
                      </div>
                    </div>
                    {l.best_percent != null && <ProgressRing value={l.best_percent / 100} />}
                  </Link>
                </li>
              );
            })}
          </ol>
        )}
      </DataView>
    </div>
  );
}
