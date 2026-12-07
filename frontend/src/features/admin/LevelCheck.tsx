import { useState } from 'react';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { literacyApi, type Domain, type LevelCards, type LevelInfo } from '../../services/support';
import { ReportHeader, useGrade } from './ClassReports';

/**
 * «اختبار المستوى السريع»: a two-minute one-to-one check modelled on ASER / Teaching at the Right Level.
 * The teacher shows each card to the child and taps «نجح» or «ما نجح»; the ladder decides the next card.
 */
type Step = 'paragraph' | 'story' | 'words' | 'letters' | 'n1_9' | 'n10_99' | 'subtraction' | 'division';

const FIRST: Record<Domain, Step> = { reading: 'paragraph', math: 'n1_9' };
// next step (or final level) after pass / fail
const LADDER: Record<Step, { pass: Step | number; fail: Step | number }> = {
  paragraph: { pass: 'story', fail: 'words' },
  story: { pass: 4, fail: 3 },
  words: { pass: 2, fail: 'letters' },
  letters: { pass: 1, fail: 0 },
  n1_9: { pass: 'n10_99', fail: 0 },
  n10_99: { pass: 'subtraction', fail: 1 },
  subtraction: { pass: 'division', fail: 2 },
  division: { pass: 4, fail: 3 },
};
const ASK: Record<Step, string> = {
  paragraph: 'اطلب من الطفل يقرأ الفقرة. نجح إذا قرأها بثلاثة أخطاء أو أقل.',
  story: 'اطلب منه يقرأ القصة. نجح إذا قرأها بثلاثة أخطاء أو أقل.',
  words: 'خلّيه يختار 5 كلمات ويقرأها. نجح إذا قرأ 4 صحيحة على الأقل.',
  letters: 'خلّيه يختار 5 حروف ويسمّيها. نجح إذا عرف 4 على الأقل.',
  n1_9: 'خلّيه يقرأ 5 أعداد. نجح إذا عرف 4 على الأقل.',
  n10_99: 'خلّيه يقرأ 5 أعداد. نجح إذا عرف 4 على الأقل.',
  subtraction: 'خلّيه يحلّ المسألتين على ورقة. نجح إذا حلّ الثنتين صح.',
  division: 'خلّيه يحلّ مسألة القسمة على ورقة. نجح إذا حلّها صح.',
};

function Card({ step, cards }: { step: Step; cards: LevelCards['cards'] }) {
  const big = 'rounded-2xl bg-cream p-6 text-navy shadow-inner';
  if (step === 'paragraph' || step === 'story') {
    return <p className={`${big} text-3xl leading-[2.2]`} dir="rtl">{step === 'paragraph' ? cards.paragraph : cards.story}</p>;
  }
  const grid = (items: (string | number)[], size = 'text-5xl') => (
    <div className={`${big} grid grid-cols-5 gap-4 text-center font-bold ${size}`} dir={typeof items[0] === 'number' ? 'ltr' : 'rtl'}>
      {items.map((x, i) => <span key={i}>{x}</span>)}
    </div>
  );
  if (step === 'words') return grid(cards.words, 'text-4xl');
  if (step === 'letters') return grid(cards.letters);
  if (step === 'n1_9') return grid(cards.numbers_1_9);
  if (step === 'n10_99') return grid(cards.numbers_10_99);
  if (step === 'subtraction') {
    return (
      <div className={`${big} flex justify-around text-5xl font-bold`} dir="ltr">
        {cards.subtraction.map(([a, b]) => <pre key={a} className="text-right font-mono">{`  ${a}\n- ${b}\n────`}</pre>)}
      </div>
    );
  }
  const [a, b] = cards.division;
  return <div className={`${big} text-center font-mono text-6xl font-bold`} dir="ltr">{a} ÷ {b}</div>;
}

function Wizard({ name, userId, domain, cardSet, onDone }: {
  name: string; userId: number; domain: Domain; cardSet: 'A' | 'B'; onDone: (saved: boolean) => void;
}) {
  const cards = useApi(() => literacyApi.cards(cardSet), [cardSet]);
  const [step, setStep] = useState<Step>(FIRST[domain]);
  const [level, setLevel] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answer = (ok: boolean) => {
    const next = ok ? LADDER[step].pass : LADDER[step].fail;
    if (typeof next === 'number') setLevel(next);
    else setStep(next);
  };
  const save = async () => {
    if (level === null) return;
    setBusy(true);
    try {
      await literacyApi.saveLevel({ student_user_id: userId, domain, level, card_set: cardSet });
      onDone(true);
    } catch (e) {
      setError(String((e as Error).message));
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-navy-night/90 p-4" role="dialog" aria-modal="true" aria-label={`اختبار ${name}`}>
      <div className="card mx-auto max-w-4xl space-y-4 p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black">{domain === 'reading' ? '📖 القراءة' : '🔢 الرياضيات'} — {name} <span className="text-sm text-cream/60">(مجموعة {cardSet})</span></h2>
          <button className="btn btn-ghost !py-1" onClick={() => onDone(false)}>✕ إلغاء</button>
        </div>
        <DataView state={cards}>
          {(c) => level === null ? (
            <>
              <p className="rounded-xl bg-orange/15 p-3 text-sm text-orange">👩‍🏫 {ASK[step]}</p>
              <Card step={step} cards={c.cards} />
              <div className="grid grid-cols-2 gap-3">
                <button className="btn btn-teal py-4 text-xl" onClick={() => answer(true)}>✓ نجح</button>
                <button className="btn btn-ghost py-4 text-xl" onClick={() => answer(false)}>✗ ما نجح</button>
              </div>
            </>
          ) : (
            <div className="space-y-4 text-center" role="status">
              <p className="text-cream/70">مستوى {name}:</p>
              <p className="text-4xl font-black text-orange">{c.levels[domain][level].ar}</p>
              {error && <p role="alert" className="text-red-300">{error}</p>}
              <button className="btn btn-primary" disabled={busy} onClick={save}>💾 احفظ النتيجة</button>
            </div>
          )}
        </DataView>
      </div>
    </div>
  );
}

function Distribution({ title, levels, first, latest }: { title: string; levels: LevelInfo[]; first: number[]; latest: number[] }) {
  const total = Math.max(1, first.reduce((a, b) => a + b, 0));
  const bar = (counts: number[], label: string) => (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-xs">{label}</span>
      <div className="flex h-7 flex-1 overflow-hidden rounded-lg">
        {counts.map((n, i) => n > 0 && (
          <div key={i} className="flex items-center justify-center text-xs font-bold text-navy"
            style={{ width: `${(n / total) * 100}%`, background: ['#f3a68d', '#f6c87a', '#e8ae45', '#7fd3c9', '#47d6cc'][i] }}
            title={`${levels[i].ar}: ${n}`}>{n}</div>
        ))}
      </div>
    </div>
  );
  return (
    <div className="space-y-2">
      <h3 className="font-bold">{title}</h3>
      {bar(first, 'أول فحص')}
      {bar(latest, 'الآن')}
      <div className="flex flex-wrap gap-3 text-xs">
        {levels.map((l, i) => <span key={i} className="flex items-center gap-1"><i className="inline-block h-3 w-3 rounded" style={{ background: ['#f3a68d', '#f6c87a', '#e8ae45', '#7fd3c9', '#47d6cc'][i] }} />{l.ar}</span>)}
      </div>
    </div>
  );
}

export default function LevelCheckPage() {
  const [grade, setGrade] = useGrade();
  const [cardSet, setCardSet] = useState<'A' | 'B'>('A');
  const data = useApi(() => literacyApi.classLevels(grade), [grade]);
  const [testing, setTesting] = useState<{ userId: number; name: string; domain: Domain } | null>(null);
  const label = (levels: LevelInfo[], v: number | null) => (v === null ? '—' : levels[v].ar);
  return (
    <div>
      <ReportHeader title="📋 اختبار المستوى السريع" grade={grade} setGrade={setGrade} />
      <p className="no-print mb-4 text-sm text-cream/70">
        دقيقتين مع كل طفل لحاله: اعرض البطاقة على الشاشة، واكبس «نجح» أو «ما نجح». مستوحى من ASER و«التعليم حسب المستوى» (TaRL)، وبيعطي توزيع الصف «أول فحص / الآن» بنفس طريقة تقاريرهم.
        استعمل المجموعة B بالفحص الثاني عشان الطفل ما يحفظ الكلمات.
      </p>
      <div className="no-print mb-4 flex items-center gap-2 text-sm">
        مجموعة البطاقات:
        {(['A', 'B'] as const).map((s) => (
          <button key={s} className={`btn !py-1 ${cardSet === s ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setCardSet(s)}>{s}</button>
        ))}
      </div>
      <DataView state={data}>
        {(d) => (
          <div className="space-y-6">
            <section className="card grid gap-6 p-5 md:grid-cols-2">
              <Distribution title="📖 القراءة" levels={d.levels.reading} first={d.distribution.reading.first} latest={d.distribution.reading.latest} />
              <Distribution title="🔢 الرياضيات" levels={d.levels.math} first={d.distribution.math.first} latest={d.distribution.math.latest} />
            </section>
            <table className="w-full text-sm">
              <thead><tr className="text-cream/60"><th className="p-2 text-start">الطالب</th><th className="p-2">القراءة (أول ← الآن)</th><th className="p-2">الرياضيات (أول ← الآن)</th><th className="no-print p-2" /></tr></thead>
              <tbody>
                {d.students.map((s) => (
                  <tr key={s.user_id} className="border-t border-white/10">
                    <td className="p-2 font-bold">{s.name}</td>
                    <td className="p-2 text-center">{label(d.levels.reading, s.reading.first)} ← <b>{label(d.levels.reading, s.reading.latest)}</b></td>
                    <td className="p-2 text-center">{label(d.levels.math, s.math.first)} ← <b>{label(d.levels.math, s.math.latest)}</b></td>
                    <td className="no-print p-2 text-end">
                      <button className="btn btn-ghost !py-1 text-xs" onClick={() => setTesting({ userId: s.user_id, name: s.name, domain: 'reading' })}>📖 قراءة</button>{' '}
                      <button className="btn btn-ghost !py-1 text-xs" onClick={() => setTesting({ userId: s.user_id, name: s.name, domain: 'math' })}>🔢 رياضيات</button>
                    </td>
                  </tr>
                ))}
                {d.students.length === 0 && <tr><td colSpan={4} className="p-4 text-center text-cream/60">ما في طلاب بهالصف.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </DataView>
      {testing && (
        <Wizard {...testing} cardSet={cardSet} onDone={(saved) => { setTesting(null); if (saved) data.reload(); }} />
      )}
    </div>
  );
}
