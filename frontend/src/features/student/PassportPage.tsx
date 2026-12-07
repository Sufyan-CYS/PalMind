import { Logo } from '../../components/ui/Logo';
import { DataView, ProgressRing } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import { PageHeader } from './PageHeader';
import { OliveTree } from './support/OliveTree';
import { ProgressCard } from './support/ProgressCard';
import { supportApi } from '../../services/support';

/** جواز العودة إلى التعلم - a passport-styled record of points, stamps and achievements. */
export default function PassportPage() {
  const { t, L, lang } = useI18n();
  const passport = useApi(() => studentApi.passport(), []);
  const progress = useApi(() => studentApi.progress(), []);
  const tree = useApi(() => supportApi.tree(), []);

  return (
    <div>
      <PageHeader icon="🛂" title={t('passportTitle')} back="/app" />
      <DataView state={passport}>
        {(p) => {
          const levelBase = (p.level - 1) * 200;
          const ratio = (p.points - levelBase) / (p.next_level_points - levelBase);
          return (
            <div className="grid gap-6 lg:grid-cols-5">
              {/* the passport booklet */}
              <div className="fade-up lg:col-span-3">
                <div className="relative overflow-hidden rounded-3xl border border-orange/40 bg-[linear-gradient(135deg,#163847,#0f2a36_55%,#1d4a58)] p-6 shadow-2xl">
                  <div className="absolute -end-10 -top-10 h-48 w-48 rounded-full bg-teal/20 blur-2xl" />
                  <div className="flex items-start justify-between">
                    <Logo size={42} />
                    <div className="text-end text-xs text-cream/60">
                      <p>{t('passportNo')}</p>
                      <p className="font-mono text-base tracking-widest text-orange" dir="ltr">{p.passport_number}</p>
                    </div>
                  </div>
                  <div className="mt-6 flex items-center gap-5">
                    <div className="flex h-24 w-20 items-center justify-center rounded-xl border-2 border-cream/30 bg-cream/10 text-5xl">{p.avatar_emoji}</div>
                    <div>
                      <p className="text-2xl font-black">{p.student_name}</p>
                      <p className="text-cream/70">{L(p, 'grade_name')}</p>
                      <p className="mt-1 text-xs text-cream/50">{t('issued')}: {new Date(p.issued_at).toLocaleDateString(lang === 'ar' ? 'ar' : 'en')}</p>
                    </div>
                    <div className="ms-auto text-center">
                      <ProgressRing value={ratio} size={78} color="#e8ae45" label={t('nextLevel')} />
                      <p className="mt-1 text-xs">{t('level')} {p.level}</p>
                    </div>
                  </div>
                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      ['⭐', p.points, t('points')],
                      ['🔥', p.streak_days, t('streak')],
                      ['🎓', p.lessons_completed, t('lessonsDone')],
                      ['🧪', p.labs_completed, t('labsDone')],
                    ].map(([icon, v, label]) => (
                      <div key={String(label)} className="rounded-2xl bg-white/5 p-3 text-center">
                        <p className="text-xl">{icon}</p>
                        <p className="text-2xl font-black">{v}</p>
                        <p className="text-[11px] text-cream/60">{label}</p>
                      </div>
                    ))}
                  </div>
                  <h3 className="mt-6 mb-3 font-bold">{t('stamps')}</h3>
                  <div className="flex flex-wrap gap-4">
                    {p.stamps.map((s, k) => (
                      <div key={s.subject_id} className="fade-up flex flex-col items-center gap-1" style={{ animationDelay: `${k * 0.1}s` }}>
                        <div
                          className={`flex h-20 w-20 items-center justify-center rounded-full border-4 border-dashed text-3xl transition ${s.stamped ? 'rotate-[-12deg]' : 'opacity-40 grayscale'}`}
                          style={{ borderColor: s.color === '#163847' ? '#f3f0e6' : s.color, background: s.stamped ? `${s.color}33` : 'transparent' }}
                        >
                          {s.icon}
                        </div>
                        <p className="text-xs">{L(s, 'name')}</p>
                        <p className="text-[10px] text-cream/50">{s.done}/{s.total}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-6 lg:col-span-2">
                <div className="card p-5">
                  <h3 className="mb-3 font-bold">🏅 {t('achievements')}</h3>
                  {p.achievements.length === 0 && <p className="text-sm text-cream/60">{t('empty')}</p>}
                  <ul className="grid grid-cols-2 gap-2">
                    {p.achievements.map((a) => (
                      <li key={a.code} className="fade-up rounded-xl bg-white/5 p-3 text-center">
                        <p className="text-3xl">{a.icon}</p>
                        <p className="text-xs font-semibold">{L(a, 'title')}</p>
                      </li>
                    ))}
                  </ul>
                </div>
                {progress.data && (
                  <div className="card p-5">
                    <h3 className="mb-3 font-bold">📈 {t('mastery')}</h3>
                    {progress.data.subjects.map((s) => (
                      <div key={s.subject_id} className="mb-3">
                        <div className="flex justify-between text-sm">
                          <span>{s.icon} {L(s, 'name')}</span>
                          <span className="text-cream/60">{Math.round(s.mastery * 100)}%</span>
                        </div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${s.mastery * 100}%`, background: s.color === '#163847' ? '#f3f0e6' : s.color }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        }}
      </DataView>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {tree.data && <OliveTree tree={tree.data} />}
        <ProgressCard />
      </div>
    </div>
  );
}
