import { DataView, SkeletonGrid } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { adminApi } from '../../services/endpoints';
import { BarChart } from './BarChart';

const TOTAL_ICONS: Record<string, string> = {
  students: '🧑‍🎓', grades: '🏫', subjects: '📘', lessons: '📖', questions: '❓', games: '🎮', labs: '🧪', books: '📚', assessments: '📝', completed_lessons: '✅',
};

export default function AdminDashboard() {
  const { t, L, lang } = useI18n();
  const dash = useApi(() => adminApi.dashboard(), []);
  return (
    <div>
      <h1 className="mb-6 text-3xl font-black">{t('dashboard')}</h1>
      <DataView state={dash} skeleton={<SkeletonGrid count={8} />}>
        {(d) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Object.entries(d.totals).map(([k, v], i) => (
                <div key={k} className="card fade-up p-4" style={{ animationDelay: `${i * 0.04}s` }}>
                  <p className="text-2xl">{TOTAL_ICONS[k] ?? '•'}</p>
                  <p className="text-3xl font-black">{v}</p>
                  <p className="text-xs text-cream/60">{k.replace('_', ' ')}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="card p-5">
                <p className="text-sm text-cream/60">{t('avgScore')}</p>
                <p className="text-5xl font-black text-teal-glow">{d.average_percent}%</p>
              </div>
              <div className="card p-5 lg:col-span-2">
                <p className="mb-3 font-bold">{t('last7')}</p>
                <BarChart data={d.activity_last_7_days.map((x) => ({ label: x.date.slice(5), value: x.attempts, tip: `${x.date} · avg ${x.average}%` }))} />
              </div>
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="card p-5">
                <p className="mb-3 font-bold">{t('perGrade')}</p>
                <BarChart color="#e8ae45" data={d.students_per_grade.map((g) => ({ label: String(g.number), value: g.students, tip: L(g, 'name') }))} />
              </div>
              <div className="card p-5">
                <p className="mb-3 font-bold">{t('weakSkills')}</p>
                {d.weakest_skills.length === 0 && <p className="text-sm text-cream/60">{t('empty')}</p>}
                {d.weakest_skills.map((s) => (
                  <div key={s.skill_id} className="mb-2">
                    <div className="flex justify-between text-sm"><span>{L(s, 'name')}</span><span className="text-cream/60">{Math.round(s.mastery * 100)}% · {s.students}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-white/10"><div className="h-full rounded-full bg-orange" style={{ width: `${s.mastery * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="card p-5">
                <p className="mb-3 font-bold">{t('topStudents')}</p>
                <ol className="space-y-2 text-sm">
                  {d.top_students.map((s, k) => (
                    <li key={s.username} className="flex justify-between"><span>{k + 1}. {s.name}</span><span className="text-orange">{s.points} · L{s.level}</span></li>
                  ))}
                </ol>
              </div>
              <div className="card p-5">
                <p className="mb-3 font-bold">{t('feedback')}</p>
                <ul className="space-y-2 text-sm">
                  {d.recent_feedback.map((f) => (
                    <li key={f.id}><span className="text-orange">{'★'.repeat(f.rating)}</span> {f.student}{f.lesson ? ` · ${f.lesson}` : ''}{f.comment && <p className="text-cream/60">“{f.comment}”</p>}</li>
                  ))}
                </ul>
              </div>
              <div className="card p-5">
                <p className="mb-3 font-bold">{t('logs')}</p>
                <ul className="space-y-1 text-xs text-cream/70">
                  {d.recent_logs.map((l) => (
                    <li key={l.id}>{new Date(l.created_at).toLocaleString(lang)} · {l.action} {l.entity_type} #{l.entity_id ?? ''}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </DataView>
    </div>
  );
}
