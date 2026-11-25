import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DataView, SkeletonGrid } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { studentApi } from '../../services/endpoints';
import type { Messages } from '../../i18n/messages';
import type { Recommendation } from '../../services/types';
import { PageHeader } from './PageHeader';

const STATUS: Record<string, { label: keyof Messages; cls: string; dot: string }> = {
  review: { label: 'review', cls: 'border-orange/60 bg-orange/10', dot: 'bg-orange' },
  next: { label: 'nextStep', cls: 'border-teal-glow/60 bg-teal/15', dot: 'bg-teal-glow' },
  upcoming: { label: 'upcoming', cls: 'border-white/10 bg-white/5 opacity-75', dot: 'bg-white/30' },
  done: { label: 'done', cls: 'border-indigo/50 bg-indigo/10', dot: 'bg-indigo' },
};

const recLink = (r: Recommendation) =>
  r.target_type === 'lesson' ? `/app/lessons/${r.target_id}` : r.target_type === 'game' ? `/app/games/${r.target_id}` : r.target_type === 'lab' ? `/app/labs/${r.target_id}` : `/app/books/${r.target_id}`;

export default function PathPage() {
  const { t, L } = useI18n();
  const path = useApi(() => studentApi.path(), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const refresh = async () => {
    setBusy(true);
    setErr(null);
    try {
      path.setData(await studentApi.refreshPath());
    } catch (e) {
      setErr(e instanceof ApiError ? (e.isOffline ? t('offline') : e.message) : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader icon="🧭" title={t('pathTitle')} back="/app" actions={<button className="btn btn-teal" onClick={refresh} disabled={busy}>↻ {t('refresh')}</button>} />
      {err && <p role="alert" className="mb-4 text-sm text-red-300">{err}</p>}
      <DataView state={path} skeleton={<SkeletonGrid />}>
        {(p) => (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <div className="card fade-up mb-5 border-teal/40 p-5">
                <p className="text-xs text-teal-glow">{t('todaysFocus')}</p>
                <p className="mt-1 text-lg font-bold">{L(p, 'focus')}</p>
              </div>
              <ol className="space-y-3">
                {p.steps.map((s, k) => {
                  const st = STATUS[s.status];
                  return (
                    <li key={`${s.lesson.id}`} className="fade-up" style={{ animationDelay: `${Math.min(k, 12) * 0.05}s` }}>
                      <Link to={`/app/lessons/${s.lesson.id}`} className={`flex items-center gap-3 rounded-2xl border p-4 transition hover:-translate-y-0.5 ${st.cls}`}>
                        <span className={`h-3 w-3 shrink-0 rounded-full ${st.dot}`} />
                        <span className="text-2xl">{s.subject_icon}</span>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold">{L(s.lesson, 'title')}</p>
                          <p className="text-xs text-cream/70">{L(s, 'subject_name')} · {L(s, 'reason')}</p>
                        </div>
                        <span className="chip shrink-0">{t(st.label)}</span>
                        <span className="w-12 shrink-0 text-end text-xs text-cream/60">{Math.round(s.mastery * 100)}%</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </div>
            <aside>
              <h2 className="mb-3 font-bold">✨ {t('recommendations')}</h2>
              <ul className="space-y-3">
                {p.recommendations.map((r) => (
                  <li key={r.id} className="card fade-up p-4">
                    <p className="text-sm">{L(r, 'message')}</p>
                    <div className="mt-3 flex gap-2">
                      <Link to={recLink(r)} className="btn btn-primary !py-1.5 text-xs">{t('open')}</Link>
                      <button
                        className="btn btn-ghost !py-1.5 text-xs"
                        onClick={async () => {
                          try {
                            await studentApi.dismissRec(r.id);
                            path.setData({ ...p, recommendations: p.recommendations.filter((x) => x.id !== r.id) });
                          } catch {
                            /* offline: keep it */
                          }
                        }}
                      >
                        {t('dismiss')}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        )}
      </DataView>
    </div>
  );
}
