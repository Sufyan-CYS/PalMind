import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { reportsApi, type LessonPlan } from '../../services/support';

/** Shared header for printable class reports: grade picker, print, back. */
export function ReportHeader({ title, grade, setGrade }: { title: string; grade: number; setGrade: (g: number) => void }) {
  return (
    <div className="no-print mb-4 flex flex-wrap items-center gap-2">
      <Link to="/admin/class" className="btn btn-ghost">→ لوحة الصف</Link>
      <h1 className="me-auto text-2xl font-black">{title}</h1>
      <select className="input !w-auto" value={grade} onChange={(e) => setGrade(Number(e.target.value))} aria-label="الصف">
        {[1, 2, 3, 4, 5, 6].map((g) => <option key={g} value={g}>الصف {g}</option>)}
      </select>
      <button className="btn btn-primary" onClick={() => window.print()}>🖨️ طباعة</button>
    </div>
  );
}

export function useGrade(): [number, (g: number) => void] {
  const [params, setParams] = useSearchParams();
  const g = Number(params.get('grade') || 1);
  return [g, (n) => setParams({ grade: String(n) })];
}

const fmt = (v: number | null | undefined, suffix = '') => (v === null || v === undefined ? '—' : `${v}${suffix}`);
const arrow = (a: number | null, b: number | null) => (a === null || b === null ? '' : b > a ? ' ▲' : b < a ? ' ▼' : ' ＝');

/** Impact report: start vs now, from real platform data only (for the teacher, the school and the jury). */
export function ImpactReport() {
  const [grade, setGrade] = useGrade();
  const data = useApi(() => reportsApi.impact(grade), [grade]);
  return (
    <div>
      <ReportHeader title="📈 تقرير الأثر: قبل وبعد" grade={grade} setGrade={setGrade} />
      <DataView state={data}>
        {(d) => (
          <article className="print-sheet mx-auto max-w-5xl rounded-2xl bg-cream p-6 text-navy" dir="rtl">
            <h2 className="text-xl font-black">تقرير الأثر — {d.grade.name_ar}</h2>
            <p className="text-sm">كل الأرقام من استخدام الأطفال الحقيقي للمنصّة. «—» تعني أن البيانات لم تكتمل بعد.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <Stat label="طلاب نشطون" value={`${d.summary.active} / ${d.summary.students}`} />
              <Stat label="دروس مكتملة" value={String(d.summary.lessons_completed)} />
              <Stat label="معدّل الاختبارات: البداية ← الآن" value={`${fmt(d.summary.quiz_start_avg, '%')} ← ${fmt(d.summary.quiz_now_avg, '%')}`}
                sub={d.summary.quiz_compared ? `تحسّن ${d.summary.quiz_improved} من ${d.summary.quiz_compared}` : undefined} />
              <Stat label="طلاقة القراءة (كلمة/دقيقة)" value={`${fmt(d.summary.wcpm_start_avg)} ← ${fmt(d.summary.wcpm_now_avg)}`}
                sub={d.summary.wcpm_compared ? `${d.summary.wcpm_compared} طالب قرأ أكثر من مرة` : undefined} />
            </div>
            <table className="mt-5 w-full text-sm">
              <thead><tr className="border-b-2 border-navy/30 text-start">
                <th className="p-2 text-start">الطالب</th><th className="p-2">دروس</th><th className="p-2">الاختبارات: بداية ← الآن</th>
                <th className="p-2">القراءة: بداية ← الآن</th><th className="p-2">اختبار العودة (المستوى)</th>
              </tr></thead>
              <tbody>
                {d.students.map((r) => (
                  <tr key={r.user_id} className="border-b border-navy/10">
                    <td className="p-2 font-bold">{r.name}</td>
                    <td className="p-2 text-center">{r.lessons_completed}</td>
                    <td className="p-2 text-center">{fmt(r.quiz_start, '%')} ← {fmt(r.quiz_now, '%')}{arrow(r.quiz_start, r.quiz_now)}</td>
                    <td className="p-2 text-center">{fmt(r.wcpm_start)} ← {fmt(r.wcpm_now)}{arrow(r.wcpm_start, r.wcpm_now)}</td>
                    <td className="p-2 text-center">{Object.entries(r.placement).map(([c, v]) => `${c}: ${v.start}${v.now !== null ? `←${v.now}` : ''}`).join(' · ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        )}
      </DataView>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-navy/20 p-3 text-center">
      <p className="text-xs">{label}</p><p className="mt-1 text-xl font-black">{value}</p>{sub && <p className="text-xs">{sub}</p>}
    </div>
  );
}

/** Weekly plan per support group (Teaching at the Right Level) with peer buddies. */
export function WeeklyPlanReport() {
  const [grade, setGrade] = useGrade();
  const data = useApi(() => reportsApi.weekly(grade), [grade]);
  return (
    <div>
      <ReportHeader title="🗓️ خطة الأسبوع لمجموعات الدعم" grade={grade} setGrade={setGrade} />
      <DataView state={data}>
        {(d) => d.plans.length === 0 ? <p className="card p-5 text-cream/70">لا توجد مجموعات دعم حاليًا 🎉</p> : (
          <div className="space-y-5">
            {d.plans.map((p) => (
              <article key={p.skill.id} className="print-sheet break-inside-avoid rounded-2xl bg-cream p-6 text-navy" dir="rtl">
                <h2 className="text-lg font-black">{p.skill.subject_ar}: {p.skill.name_ar}</h2>
                <p className="text-sm">المجموعة: {p.students.map((s) => s.name).join('، ')}</p>
                {p.buddies.length > 0 && <p className="text-sm">🤝 الأصدقاء المعلّمون: {p.buddies.map((s) => s.name).join('، ')}</p>}
                <ol className="mt-3 space-y-1">
                  {p.days.map((day) => <li key={day.day}><b>اليوم {day.day} — {day.title}:</b> {day.detail}</li>)}
                </ol>
              </article>
            ))}
          </div>
        )}
      </DataView>
    </div>
  );
}

/** Printable cards that tell caregivers one or two simple home activities for their child. */
export function HomeCardsReport() {
  const [grade, setGrade] = useGrade();
  const data = useApi(() => reportsApi.homeCards(grade), [grade]);
  return (
    <div>
      <ReportHeader title="🏠 بطاقات أنشطة البيت" grade={grade} setGrade={setGrade} />
      <DataView state={data}>
        {(d) => (
          <div className="grid gap-4 md:grid-cols-2">
            {d.cards.map((c) => (
              <article key={c.user_id} className="print-sheet break-inside-avoid rounded-2xl border-2 border-dashed border-navy/30 bg-cream p-5 text-navy" dir="rtl">
                <p className="text-sm">PalMind · رسالة إلى أهل</p>
                <h2 className="text-lg font-black">{c.name}</h2>
                {c.skills.length === 0 ? <p className="mt-2">طفلكم يتقدّم بشكل جميل! استمرّوا بالتشجيع والقراءة معًا.</p> : (
                  <ul className="mt-2 list-disc space-y-1 ps-5">{c.skills.map((s) => <li key={s.name_ar}><b>{s.subject_ar} — {s.name_ar}:</b> {s.activity}</li>)}</ul>
                )}
                <p className="mt-3 text-sm">💛 {d.note}</p>
              </article>
            ))}
          </div>
        )}
      </DataView>
    </div>
  );
}

/** AI lesson plan for one skill (local model, or a ready template when the model is off). */
export function LessonPlanView({ grade, skillId, skillName, onClose }: { grade: number; skillId: number; skillName: string; onClose: () => void }) {
  const [plan, setPlan] = useState<LessonPlan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    reportsApi.lessonPlan(grade, skillId).then((p) => alive && setPlan(p)).catch((e) => alive && setErr(String(e.message ?? e)));
    return () => { alive = false; };
  }, [grade, skillId]);
  return (
    <div>
      <div className="no-print mb-4 flex gap-2">
        <button className="btn btn-primary" onClick={() => window.print()}>🖨️ طباعة</button>
        <button className="btn btn-ghost" onClick={onClose}>رجوع</button>
      </div>
      {err && <p className="text-red-300">{err}</p>}
      {!plan && !err && <p className="card p-5 text-cream/70">⏳ المساعد يكتب الخطة…</p>}
      {plan && (
        <article className="print-sheet mx-auto max-w-3xl rounded-2xl bg-cream p-8 leading-loose text-navy" dir="rtl">
          <p className="text-xs">{plan.source === 'ai' ? 'مسودّة من الذكاء الاصطناعي المحلي — راجعها وعدّلها' : 'خطة جاهزة (النموذج غير متوفر)'}</p>
          <h2 className="text-xl font-black">خطة حصة: {skillName}</h2>
          <p><b>الهدف:</b> {plan.objective}</p>
          <p><b>البداية الهادئة:</b> {plan.warmup}</p>
          <p className="mt-2 font-bold">الخطوات:</p>
          <ol className="list-decimal ps-6">{plan.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="mt-2"><b>نشاط بالأزواج:</b> {plan.pairs_activity}</p>
          <p><b>التحقق من الفهم:</b> {plan.check}</p>
          <p><b>دعم من يجد صعوبة:</b> {plan.support}</p>
          <p><b>الختام:</b> {plan.closing}</p>
        </article>
      )}
    </div>
  );
}
