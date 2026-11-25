import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataView } from '../../../components/ui/States';
import { useVoice } from '../../../context/VoiceContext';
import { useApi } from '../../../hooks/useApi';
import { useI18n } from '../../../i18n/I18nContext';
import { supportApi, type PlacementStepResult, type PublicQuestion } from '../../../services/support';
import { PageHeader } from '../PageHeader';

const SUBJECT: Record<string, { icon: string; ar: string; en: string }> = {
  arabic: { icon: '📖', ar: 'اللغة العربية', en: 'Arabic' },
  math: { icon: '🔢', ar: 'الرياضيات', en: 'Mathematics' },
  english: { icon: '🔤', ar: 'اللغة الإنجليزية', en: 'English' },
};

/** «اختبار العودة»: a short, friendly placement test per core subject. It finds the level the
 * child really masters and opens the lower-grade lessons needed to close the gap. */
export default function ReturnPage() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const status = useApi(() => supportApi.placementStatus(), []);
  const [running, setRunning] = useState<string | null>(null);

  return (
    <div>
      <PageHeader icon="🧭" title={tx('اختبار العودة', 'Welcome-back check')}
        subtitle={tx('أسئلة قصيرة بتعرّفنا وين وصلت، مش امتحان! جاوب على قدّ ما بتعرف.', 'A few short questions to see where you are - not an exam!')} back="/app" />
      <DataView state={status}>
        {(s) =>
          running ? (
            <Runner subject={running} onFinish={() => { setRunning(null); status.reload(); }} />
          ) : (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                {s.subjects.map((sub) => {
                  const meta = SUBJECT[sub.subject_code];
                  return (
                    <div key={sub.subject_code} className="card fade-up p-5 text-center">
                      <span className="text-4xl">{meta.icon}</span>
                      <p className="mt-2 text-lg font-bold">{tx(meta.ar, meta.en)}</p>
                      {sub.done ? (
                        <p className="mt-1 text-sm text-teal-glow">
                          ✓ {tx('مستواك', 'Your level')}: {sub.placed_level === 0 ? tx('بداية الصف الأول', 'start of grade 1') : `${tx('الصف', 'grade')} ${sub.placed_level}`}
                        </p>
                      ) : (
                        <p className="mt-1 text-sm text-cream/60">{tx('حوالي ٥ دقائق', 'about 5 minutes')}</p>
                      )}
                      <button className={`btn mt-3 w-full ${sub.done ? 'btn-ghost' : 'btn-primary'}`} onClick={() => setRunning(sub.subject_code)}>
                        {sub.done ? tx('أعد الاختبار', 'Try again') : tx('ابدأ', 'Start')}
                      </button>
                    </div>
                  );
                })}
              </div>
              {s.plan.length > 0 && (
                <div className="card fade-up p-5">
                  <h2 className="text-lg font-black">🌱 {tx('خطّتك لسدّ الفجوة', 'Your catch-up plan')}</h2>
                  <p className="mb-3 text-sm text-cream/70">{tx('فتحنالك دروس من صفوف قبل، عشان ترجع قوي وتكمّل مع صفّك.', 'We opened lessons from earlier grades so you can catch up with your class.')}</p>
                  <div className="space-y-3">
                    {s.plan.map((p) => (
                      <div key={p.subject_code}>
                        <p className="font-bold">{SUBJECT[p.subject_code]?.icon} {tx(SUBJECT[p.subject_code]?.ar ?? p.subject_code, SUBJECT[p.subject_code]?.en ?? p.subject_code)}</p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          {p.steps.map((st) => (
                            <Link key={st.subject_id} to={`/app/subjects/${st.subject_id}`} className="chip hover:!bg-orange/30">
                              {st.icon} {tx(`الصف ${st.grade}`, `Grade ${st.grade}`)} · {st.lessons} {tx('دروس', 'lessons')}
                            </Link>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {!s.needs_placement && s.plan.length === 0 && (
                <p className="card p-5 text-center text-teal-glow">🎉 {tx('ممتاز! مستواك مناسب لصفّك، كمّل دروسك.', 'Great! You are ready for your grade.')}</p>
              )}
            </div>
          )
        }
      </DataView>
    </div>
  );
}

function Runner({ subject, onFinish }: { subject: string; onFinish: () => void }) {
  const { lang, L } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const [answers, setAnswers] = useState<{ question_id: number; selected_index: number }[]>([]);
  const [step, setStep] = useState<PlacementStepResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    supportApi.placementNext(subject, answers).then((r) => {
      if (!alive) return;
      setStep(r);
      if (r.done) speak(r.gap > 0 ? tx('خلصنا! هلّق بنعرف من وين نبلّش، وفتحنالك دروس بتساعدك.', 'Done! Now we know where to start.') : tx('يا سلام عليك! مستواك ممتاز.', 'Excellent work!'));
      else speak(L(r.question, 'prompt'));
    }).catch((e) => alive && setError(String(e.message ?? e)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, subject]);

  if (error) return <p className="card p-5 text-red-300">{error}</p>;
  if (!step) return <p className="card p-5 text-center text-cream/60">…</p>;
  if (step.done) {
    return (
      <div className="card fade-up mx-auto max-w-lg p-6 text-center">
        <p className="text-5xl">{step.gap > 0 ? '🌱' : '🏆'}</p>
        <p className="mt-3 text-xl font-black">
          {step.placed_level >= step.enrolled_grade ? tx('مستواك مناسب لصفّك!', 'You are at your grade level!')
            : step.placed_level === 0 ? tx('رح نبلّش مع بعض من الأساس', "We'll start together from the basics")
              : tx(`مستواك الحالي: الصف ${step.placed_level}`, `Your current level: grade ${step.placed_level}`)}
        </p>
        <p className="mt-1 text-sm text-cream/70">{tx('هاد مش علامة، هاد بس عشان نعرف نساعدك.', 'This is not a mark - it only helps us help you.')}</p>
        <button className="btn btn-primary mt-5" onClick={onFinish}>{tx('تمام', 'OK')}</button>
      </div>
    );
  }
  const q: PublicQuestion = step.question;
  return (
    <div className="card fade-up mx-auto max-w-xl p-6">
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-teal-glow transition-all" style={{ width: `${(step.asked / step.max) * 100}%` }} />
      </div>
      <p className="text-xl font-bold" data-speak={L(q, 'prompt')}>{L(q, 'prompt')}</p>
      <div className="mt-5 grid gap-3">
        {q.options.map((o, i) => (
          <button key={i} className="btn btn-ghost !justify-start !py-3 text-lg"
            onClick={() => { setStep(null); setAnswers((a) => [...a, { question_id: q.id, selected_index: i }]); }}>
            {lang === 'ar' ? o.ar : o.en}
          </button>
        ))}
      </div>
      <button className="mt-4 text-xs text-cream/50 underline" onClick={onFinish}>{tx('بكمّل بعدين', 'Continue later')}</button>
    </div>
  );
}
