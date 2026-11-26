import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import { PageHeader } from '../PageHeader';
import {
  FEELINGS, FEELING_MAYBE_AR, FEELING_OK_AR, GROUNDING, GROUNDING_DONE_AR, GROUNDING_INTRO_AR, HOPE_STORIES,
  SAFE_PLACE_AR, SAFE_PLACE_EN, SITUATIONS,
} from './safeCornerContent';
import { CalmPage } from './Wellbeing';

type Tab = 'breath' | 'ground' | 'place' | 'stories' | 'feelings';

/** «ركن الأمان»: calming tools a child can use alone, any time. No diagnosis - always a trusted adult nearby. */
export default function SafeCorner() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(window.location.search).get('tab') as Tab) || 'breath');
  const tabs: [Tab, string, string, string][] = [
    ['breath', '🌬️', 'تنفّس', 'Breathe'], ['ground', '🖐️', '٥-٤-٣-٢-١', '5-4-3-2-1'], ['place', '🏡', 'مكاني الآمن', 'Safe place'],
    ['stories', '📖', 'قصص أمل', 'Hope stories'], ['feelings', '🎭', 'قاموس المشاعر', 'Feelings'],
  ];
  return (
    <div>
      <PageHeader icon="🕊️" title={tx('ركن الأمان', 'Safe corner')} subtitle={tx('أدوات صغيرة بتساعدك تهدى وتحس بالأمان، بأي وقت.', 'Small tools to feel calm and safe, any time.')} back="/app" />
      <div className="mb-5 flex flex-wrap gap-2" role="tablist">
        {tabs.map(([id, icon, ar, en]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`rounded-full px-4 py-2 text-sm font-bold transition ${tab === id ? 'bg-cream text-navy' : 'bg-white/10 text-cream/80 hover:bg-white/15'}`}>
            {icon} {tx(ar, en)}
          </button>
        ))}
        <Link to="/app/journal" className="rounded-full bg-orange/20 px-4 py-2 text-sm font-bold text-orange">📔 {tx('دفتري', 'My journal')}</Link>
      </div>
      {tab === 'breath' && <CalmPage embedded />}
      {tab === 'ground' && <Grounding />}
      {tab === 'place' && <SafePlace />}
      {tab === 'stories' && <Stories />}
      {tab === 'feelings' && <Feelings />}
      <p className="mt-6 text-center text-xs text-cream/50">{tx('إذا ضلّك زعلان أو خايف، احكي مع معلّمك أو حدا كبير بتثق فيه. إنت مش لحالك.', 'If you still feel bad, talk to your teacher or an adult you trust. You are not alone.')}</p>
    </div>
  );
}

function Grounding() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const [step, setStep] = useState(-1);
  const [taps, setTaps] = useState(0);
  const s = GROUNDING[step];
  const go = (n: number) => {
    setStep(n);
    setTaps(0);
    if (n >= 0 && n < GROUNDING.length) speak(lang === 'ar' ? GROUNDING[n].ar : GROUNDING[n].en);
    if (n >= GROUNDING.length) speak(GROUNDING_DONE_AR);
  };
  return (
    <div className="card mx-auto max-w-xl p-8 text-center">
      {step < 0 && (
        <>
          <p className="text-6xl">🖐️</p>
          <p className="mt-4 text-lg">{tx(GROUNDING_INTRO_AR, 'When we feel scared or tense, five small steps bring us back to here and now.')}</p>
          <button className="btn btn-primary mt-5" onClick={() => { speak(GROUNDING_INTRO_AR); go(0); }}>{tx('يلّا نبلّش', "Let's start")}</button>
        </>
      )}
      {s && (
        <div className="fade-up" key={step}>
          <p className="text-7xl">{s.icon}</p>
          <p className="mt-3 text-5xl font-black text-orange">{s.n}</p>
          <p className="mt-3 text-xl font-bold">{tx(s.ar, s.en)}</p>
          <div className="mt-5 flex justify-center gap-3" aria-label={tx('عدّاد', 'counter')}>
            {Array.from({ length: s.n }).map((_, i) => (
              <button key={i} aria-label={`${i + 1}`} onClick={() => setTaps(Math.max(taps, i + 1))}
                className={`h-12 w-12 rounded-full border-2 text-lg font-bold transition ${i < taps ? 'border-teal-glow bg-teal text-cream' : 'border-white/30'}`}>{i + 1}</button>
            ))}
          </div>
          <button className="btn btn-primary mt-6" onClick={() => go(step + 1)}>{tx('خلصت ←', 'Done ←')}</button>
        </div>
      )}
      {step >= GROUNDING.length && (
        <div className="fade-up">
          <p className="text-6xl">🌟</p>
          <p className="mt-3 text-xl font-bold">{tx(GROUNDING_DONE_AR, 'Well done! You are back to here and now.')}</p>
          <button className="btn btn-ghost mt-5" onClick={() => go(-1)}>{tx('مرّة كمان', 'Again')}</button>
        </div>
      )}
    </div>
  );
}

function SafePlace() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const lines = lang === 'ar' ? SAFE_PLACE_AR : SAFE_PLACE_EN;
  const [i, setI] = useState(-1);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (i < 0 || i >= lines.length) return;
    speak(lines[i], { onEnd: () => { timer.current = window.setTimeout(() => setI((k) => k + 1), 2500); } });
    return () => { if (timer.current) window.clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);
  const done = i >= lines.length;
  return (
    <div className="card relative mx-auto max-w-2xl overflow-hidden p-10 text-center">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-teal/20 via-transparent to-orange/10" />
      <p className="relative text-6xl">{done ? '🌅' : '🏡'}</p>
      <p className="relative mt-5 min-h-[6rem] text-2xl leading-relaxed" aria-live="polite">
        {i < 0 ? tx('تمرين تخيّل هادي: حكيم بياخدك على مكانك الآمن.', 'A calm imagination exercise: Hakeem takes you to your safe place.') : done ? tx('برافو عليك. مكانك الآمن دايماً معك.', 'Well done. Your safe place is always with you.') : lines[i]}
      </p>
      {(i < 0 || done) && <button className="btn btn-primary relative mt-4" onClick={() => setI(0)}>{done ? tx('مرّة كمان', 'Again') : tx('ابدأ', 'Start')}</button>}
      {!done && i >= 0 && <button className="btn btn-ghost relative mt-4" onClick={() => setI(lines.length)}>{tx('وقّف', 'Stop')}</button>}
    </div>
  );
}

function Stories() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const [open, setOpen] = useState<string | null>(null);
  const story = HOPE_STORIES.find((s) => s.id === open);
  if (story) {
    return (
      <div className="card fade-up mx-auto max-w-2xl p-8">
        <div className="flex items-center gap-3"><span className="text-5xl">{story.icon}</span><h2 className="text-2xl font-black">{story.titleAr}</h2></div>
        <div className="mt-5 space-y-3 text-xl leading-loose" dir="rtl">{story.ar.map((p, k) => <p key={k}>{p}</p>)}</div>
        <div className="mt-6 flex gap-3">
          <button className="btn btn-primary" onClick={() => story.ar.forEach((p, k) => speak(p, { queue: k > 0 }))}>🔊 {tx('اسمع القصة', 'Listen')}</button>
          <button className="btn btn-ghost" onClick={() => setOpen(null)}>{tx('قصص ثانية', 'Other stories')}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {HOPE_STORIES.map((s) => (
        <button key={s.id} className="card p-6 text-center transition hover:-translate-y-1 hover:border-orange/60" onClick={() => setOpen(s.id)}>
          <p className="text-6xl">{s.icon}</p>
          <p className="mt-3 text-lg font-bold">{tx(s.titleAr, s.titleEn)}</p>
        </button>
      ))}
    </div>
  );
}

function Feelings() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const [sel, setSel] = useState<string | null>(null);
  const [game, setGame] = useState(false);
  const [q, setQ] = useState(0);
  const [reply, setReply] = useState<string | null>(null);
  const f = FEELINGS.find((x) => x.id === sel);
  if (game) {
    const sit = SITUATIONS[q % SITUATIONS.length];
    return (
      <div className="card mx-auto max-w-2xl p-8 text-center">
        <p className="text-sm text-teal-glow">{tx('شو ممكن يكون حاسس؟', 'How might they feel?')}</p>
        <p className="mt-2 text-2xl font-bold">{sit.ar}</p>
        <div className="mt-5 grid grid-cols-4 gap-3">
          {FEELINGS.map((x) => (
            <button key={x.id} className="rounded-2xl border border-white/10 bg-white/5 p-3 hover:border-orange/60"
              onClick={() => { const r = sit.likely.includes(x.id) ? FEELING_OK_AR : FEELING_MAYBE_AR; setReply(r); speak(r); }}>
              <span className="text-4xl">{x.emoji}</span><span className="mt-1 block text-sm">{tx(x.ar, x.en)}</span>
            </button>
          ))}
        </div>
        {reply && <p className="fade-up mt-4 text-lg text-teal-glow" role="status">{reply}</p>}
        <div className="mt-5 flex justify-center gap-3">
          <button className="btn btn-primary" onClick={() => { setQ(q + 1); setReply(null); }}>{tx('موقف ثاني ←', 'Next ←')}</button>
          <button className="btn btn-ghost" onClick={() => setGame(false)}>{tx('القاموس', 'Dictionary')}</button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FEELINGS.map((x) => (
          <button key={x.id} onClick={() => { setSel(x.id); speak(`${x.ar}. ${x.when} ${x.body} ${x.help}`); }}
            className={`card p-4 text-center transition hover:-translate-y-1 ${sel === x.id ? '!border-orange' : ''}`}>
            <span className="text-5xl">{x.emoji}</span><span className="mt-2 block font-bold">{tx(x.ar, x.en)}</span>
          </button>
        ))}
      </div>
      {f && (
        <div className="card fade-up mt-4 p-6" dir="rtl">
          <p className="text-2xl font-black">{f.emoji} {f.ar}</p>
          <p className="mt-3"><b>{tx('بحس فيه:', 'When:')}</b> {f.when}</p>
          <p className="mt-1"><b>{tx('جسمي بيحكيلي:', 'My body:')}</b> {f.body}</p>
          <p className="mt-1 text-teal-glow"><b>{tx('شو بقدر أعمل؟', 'What can I do?')}</b> {f.help}</p>
        </div>
      )}
      <button className="btn btn-primary mt-5" onClick={() => { setGame(true); setReply(null); }}>🎲 {tx('لعبة: شو حاسس؟', 'Game: how do they feel?')}</button>
    </div>
  );
}
