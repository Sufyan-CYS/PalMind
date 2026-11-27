import { useState } from 'react';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { Link } from 'react-router';
import { careApi, reportsApi, teacherApi, type SafeguardAlert, type Worksheet } from '../../services/support';
import { LessonPlanView } from './ClassReports';
import { MOODS } from '../student/support/Wellbeing';

function cellColor(m: number | null) {
  if (m === null) return 'rgba(255,255,255,0.05)';
  if (m < 0.4) return '#c2410c';
  if (m < 0.6) return '#ea9a3b';
  if (m < 0.8) return '#2a9690';
  return '#47d6cc';
}

/** Teacher class view: who masters what (heatmap), who needs help together (groups), and a
 * printable worksheet per weak skill - plus gentle wellbeing signals (never a diagnosis). */
export default function ClassDashboard() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [grade, setGrade] = useState(1);
  const [subject, setSubject] = useState('');
  const overview = useApi(() => teacherApi.classOverview(grade, subject || undefined), [grade, subject]);
  const wellbeing = useApi(() => teacherApi.wellbeing(), []);
  const [sheet, setSheet] = useState<Worksheet | null>(null);
  const [planFor, setPlanFor] = useState<{ id: number; name: string } | null>(null);
  const [thanked, setThanked] = useState<Record<number, boolean>>({});

  const openSheet = async (skillId: number) => {
    const r = await teacherApi.worksheet(grade, skillId);
    setSheet(r.data);
  };

  if (sheet) return <WorksheetView sheet={sheet} onClose={() => setSheet(null)} />;
  if (planFor) return <LessonPlanView grade={grade} skillId={planFor.id} skillName={planFor.name} onClose={() => setPlanFor(null)} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-black">🗺️ {tx('لوحة الصف', 'Class view')}</h1>
        <select className="input !w-auto" value={grade} onChange={(e) => setGrade(Number(e.target.value))} aria-label={tx('الصف', 'Grade')}>
          {[1, 2, 3, 4, 5, 6].map((g) => <option key={g} value={g}>{tx(`الصف ${g}`, `Grade ${g}`)}</option>)}
        </select>
        <select className="input !w-auto" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label={tx('المادة', 'Subject')}>
          <option value="">{tx('كل المواد', 'All subjects')}</option>
          {['arabic', 'math', 'english', 'science', 'islamic', 'national', 'social'].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <div className="flex flex-wrap gap-2">
          <Link className="btn btn-ghost !py-1.5 text-sm" to={`/admin/class/impact?grade=${grade}`}>📈 {tx('تقرير الأثر', 'Impact')}</Link>
          <Link className="btn btn-ghost !py-1.5 text-sm" to={`/admin/class/plan?grade=${grade}`}>🗓️ {tx('خطة الأسبوع', 'Weekly plan')}</Link>
          <Link className="btn btn-ghost !py-1.5 text-sm" to={`/admin/class/home?grade=${grade}`}>🏠 {tx('بطاقات البيت', 'Home cards')}</Link>
          <Link className="btn btn-ghost !py-1.5 text-sm" to={`/admin/class/levels?grade=${grade}`}>📋 {tx('اختبار المستوى', 'Level check')}</Link>
          <Link className="btn btn-ghost !py-1.5 text-sm" to={`/admin/class/parents?grade=${grade}`}>💬 {tx('رسائل الأهل', 'Parent messages')}</Link>
          <Link className="btn btn-ghost !py-1.5 text-sm" to={`/admin/class/devices?grade=${grade}`}>🔋 {tx('أجهزة الصف', 'Class devices')}</Link>
        </div>
      </div>

      <SafeguardPanel />

      <DataView state={wellbeing}>
        {(w) => (
          <section className="card p-5">
            <h2 className="font-bold">💛 {tx('مزاج الصف هذا الأسبوع', 'Class mood this week')}</h2>
            <div className="mt-2 flex flex-wrap gap-3 text-sm">
              {MOODS.map((m) => <span key={m.mood} className="chip">{m.emoji} {tx(m.ar, m.en)}: {w.totals[m.mood] ?? 0}</span>)}
            </div>
            {w.alerts.length > 0 ? (
              <div className="mt-3 rounded-xl bg-orange/10 p-3 text-sm">
                <p className="font-semibold text-orange">{tx('طلاب يحتاجون اهتمامًا (٣ أيام أو أكثر بمزاج منخفض):', 'Students who may need attention (3+ low days):')}</p>
                <ul className="mt-1 list-disc ps-5">
                  {w.alerts.map((a) => <li key={a.user_id}>{a.name} — {a.low}/{a.days} {tx('أيام', 'days')}</li>)}
                </ul>
                <p className="mt-2 text-xs text-cream/60">{tx('هذه إشارة للاطمئنان على الطالب وليست تشخيصًا. تواصل مع المرشد التربوي عند الحاجة.', 'This is a signal to check in, not a diagnosis. Involve the school counsellor if needed.')}</p>
              </div>
            ) : <p className="mt-2 text-sm text-cream/60">{tx('لا توجد إشارات مقلقة.', 'No worrying signals.')}</p>}
          </section>
        )}
      </DataView>

      <DataView state={overview}>
        {(o) => (
          <>
            <section className="card overflow-x-auto p-5">
              <h2 className="mb-3 font-bold">🔥 {tx('خريطة إتقان المهارات', 'Skill mastery heatmap')} — {tx(o.grade.name_ar, o.grade.name_en)}</h2>
              {o.students.length === 0 || o.skills.length === 0 ? <p className="text-cream/60">{tx('لا توجد بيانات بعد.', 'No data yet.')}</p> : (
                <table className="text-xs" role="table">
                  <thead>
                    <tr>
                      <th className="sticky start-0 bg-navy p-1 text-start">{tx('الطالب', 'Student')}</th>
                      {o.skills.map((s) => (
                        <th key={s.id} className="p-1 align-bottom" title={`${tx(s.subject_ar, s.subject_en)}: ${tx(s.name_ar, s.name_en)}`}>
                          <span className="block max-h-28 w-6 overflow-hidden text-ellipsis whitespace-nowrap [writing-mode:vertical-rl]">{tx(s.name_ar, s.name_en)}</span>
                        </th>
                      ))}
                      <th className="p-1">{tx('الاختبار', 'Placement')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.students.map((r) => (
                      <tr key={r.user_id}>
                        <td className="sticky start-0 whitespace-nowrap bg-navy p-1 font-semibold">{r.name}</td>
                        {r.cells.map((m, i) => (
                          <td key={i} className="p-0.5">
                            <div className="h-6 w-6 rounded" style={{ background: cellColor(m) }} title={m === null ? tx('لم يتدرّب', 'not practised') : `${Math.round(m * 100)}%`} />
                          </td>
                        ))}
                        <td className="whitespace-nowrap p-1 text-cream/70">
                          {Object.entries(r.placement).map(([c, lvl]) => `${c}:${lvl}`).join(' ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-cream/70">
                {[[null, tx('لم يتدرّب', 'not practised')], [0.2, '< 40%'], [0.5, '40–60%'], [0.7, '60–80%'], [0.9, '≥ 80%']].map(([v, label]) => (
                  <span key={String(label)} className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded" style={{ background: cellColor(v as number | null) }} />{label}</span>
                ))}
              </div>
            </section>

            <section className="card p-5">
              <h2 className="mb-3 font-bold">👥 {tx('مجموعات الدعم', 'Support groups')}</h2>
              {o.remediation_groups.length === 0 ? <p className="text-cream/60">{tx('لا توجد مهارات ضعيفة حاليًا 🎉', 'No weak skills right now 🎉')}</p> : (
                <div className="grid gap-3 md:grid-cols-2">
                  {o.remediation_groups.map((g) => (
                    <div key={g.skill.id} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                      <p className="text-xs text-teal-glow">{tx(g.skill.subject_ar, g.skill.subject_en)}</p>
                      <p className="font-bold">{tx(g.skill.name_ar, g.skill.name_en)}</p>
                      <p className="mt-1 text-sm text-cream/80">{g.students.map((s) => `${s.name} (${Math.round(s.mastery * 100)}%)`).join('، ')}</p>
                      {g.buddies && g.buddies.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                          <span className="text-teal-glow">🤝 {tx('أصدقاء معلّمون:', 'Peer buddies:')}</span>
                          {g.buddies.map((b) => (
                            <button key={b.user_id} className="chip hover:!bg-orange/30" disabled={thanked[b.user_id]}
                              onClick={async () => { await reportsApi.peerTutor(b.user_id); setThanked({ ...thanked, [b.user_id]: true }); }}>
                              {b.name} {thanked[b.user_id] ? '✓' : `· ${tx('وسام معلّم صغير', 'little-teacher badge')}`}
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button className="btn btn-ghost !py-1.5 text-xs" onClick={() => void openSheet(g.skill.id)}>🖨️ {tx('ورقة عمل', 'Worksheet')}</button>
                        <button className="btn btn-ghost !py-1.5 text-xs" onClick={() => setPlanFor({ id: g.skill.id, name: g.skill.name_ar })}>📋 {tx('خطة حصة (ذكاء محلي)', 'Lesson plan (AI)')}</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </DataView>
    </div>
  );
}

function WorksheetView({ sheet, onClose }: { sheet: Worksheet; onClose: () => void }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const [key, setKey] = useState(false);
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => window.print()}>🖨️ {ar ? 'طباعة' : 'Print'}</button>
        <button className="btn btn-ghost" onClick={() => setKey(!key)}>{key ? (ar ? 'إخفاء الإجابات' : 'Hide answers') : (ar ? 'إظهار مفتاح الإجابات' : 'Show answer key')}</button>
        <button className="btn btn-ghost" onClick={onClose}>{ar ? 'رجوع' : 'Back'}</button>
      </div>
      <article className="print-sheet mx-auto max-w-3xl rounded-2xl bg-cream p-8 text-navy" dir={ar ? 'rtl' : 'ltr'}>
        <header className="mb-6 border-b-2 border-navy/30 pb-3">
          <p className="text-sm">PalMind — {ar ? `الصف ${sheet.grade_number}` : `Grade ${sheet.grade_number}`} · {ar ? sheet.skill.subject_ar : sheet.skill.subject_en}</p>
          <h1 className="text-2xl font-black">{ar ? 'ورقة عمل' : 'Worksheet'}: {ar ? sheet.skill.name_ar : sheet.skill.name_en}</h1>
          <p className="mt-2 text-sm">{ar ? 'الاسم: ....................................   التاريخ: ..............' : 'Name: ..............................   Date: ............'}</p>
        </header>
        <ol className="space-y-5">
          {sheet.questions.map((q) => (
            <li key={q.n} className="break-inside-avoid">
              <p className="font-bold">{q.n}. {ar ? q.prompt_ar : q.prompt_en}</p>
              <div className="mt-2 flex flex-wrap gap-x-8 gap-y-1">
                {q.options.map((o, i) => (
                  <span key={i} className={key && i === q.answer_index ? 'font-black underline' : ''}>○ {ar ? o.ar : o.en}</span>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </article>
    </div>
  );
}


const CATEGORY: Record<SafeguardAlert['category'], [string, string]> = {
  self_harm: ['كلام عن إيذاء النفس', 'Talk of self-harm'],
  abuse: ['ذكر تعرّض لأذى', 'Mentions being hurt'],
  danger: ['شعور بالخطر', 'Feels in danger'],
};

/** Safeguarding: worrying messages a child wrote to the mentor. A caring adult should follow up today. */
function SafeguardPanel() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const alerts = useApi(() => careApi.alerts(), []);
  const [notes, setNotes] = useState<Record<number, string>>({});
  if (!Array.isArray(alerts.data) || alerts.data.length === 0) return null;
  return (
    <section className="card border-2 !border-red-400/60 p-5" role="alert">
      <h2 className="font-black text-red-300">🛟 {tx('تنبيهات حماية — تحتاج متابعة اليوم', 'Safeguarding alerts - follow up today')}</h2>
      <p className="mt-1 text-xs text-cream/60">{tx('الطفل تلقّى ردًّا لطيفًا يطمئنه بأن معلّمه سيعرف. تواصل معه بهدوء وفي مكان خاص، وأشرك المرشد التربوي وفق إجراءات الحماية في مدرستك. هذا ليس تشخيصًا.', 'The child was told kindly that their teacher will know. Talk to them calmly and privately, and involve the school counsellor following your child-protection procedure. This is not a diagnosis.')}</p>
      <ul className="mt-3 space-y-3">
        {alerts.data.map((a) => (
          <li key={a.id} className="rounded-xl bg-red-400/10 p-3">
            <p className="font-bold">{a.student} · <span className="text-red-200">{tx(...CATEGORY[a.category])}</span> · <span className="text-xs text-cream/60">{new Date(a.created_at).toLocaleString(lang === 'ar' ? 'ar' : 'en')}</span></p>
            <p className="mt-1 text-sm" dir="auto">«{a.excerpt}»</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <input className="input !w-auto flex-1" placeholder={tx('ملاحظة المتابعة (اختياري)', 'Follow-up note (optional)')} value={notes[a.id] ?? ''}
                onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} aria-label={tx('ملاحظة', 'Note')} />
              <button className="btn btn-primary !py-1.5 text-sm" onClick={async () => { await careApi.resolveAlert(a.id, notes[a.id] ?? ''); alerts.reload(); }}>
                ✓ {tx('تمت المتابعة', 'Followed up')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
