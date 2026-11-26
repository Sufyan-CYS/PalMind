import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useOptionalAuth } from '../../../context/AuthContext';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import { supportLine } from '../../../components/guide/voiceLines';
import { supportApi, type Mood } from '../../../services/support';
import { PageHeader } from '../PageHeader';

export const MOODS: { mood: Mood; emoji: string; ar: string; en: string }[] = [
  { mood: 'happy', emoji: '😄', ar: 'مبسوط', en: 'Happy' },
  { mood: 'calm', emoji: '😌', ar: 'هادي', en: 'Calm' },
  { mood: 'tired', emoji: '🥱', ar: 'تعبان', en: 'Tired' },
  { mood: 'worried', emoji: '😟', ar: 'قلقان', en: 'Worried' },
  { mood: 'sad', emoji: '😢', ar: 'زعلان', en: 'Sad' },
  { mood: 'angry', emoji: '😠', ar: 'معصّب', en: 'Angry' },
];

const REPLY: Record<Mood, string> = {
  happy: 'يا سلام! خلّي هالبسمة معك وإنت بتتعلّم.',
  calm: 'حلو كتير، الهدوء بساعدنا نركّز.',
  tired: 'معلش يا بطل، خلّينا نبلّش بشي خفيف وسهل.',
  worried: 'أنا جنبك. تعال نتنفّس مع بعض شوي، وبعدين نكمّل.',
  sad: 'مش مشكلة تكون زعلان. إذا بدك، احكي مع معلّمك، وتعال نتنفّس مع بعض.',
  angry: 'بنفهمك. خلّينا نهدّي حالنا بتمرين تنفّس صغير.',
};

/** «كيف حاسس اليوم؟» - one tap a day. No diagnosis: it only lets the teacher notice and care. */
export function MoodCheckin() {
  const { lang } = useI18n();
  const user = useOptionalAuth()?.user;
  const firstName = (user?.display_name ?? '').split(' ')[0];
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState<{ mood: Mood; calm: boolean } | null>(null);

  useEffect(() => {
    let skip = false;
    try { skip = sessionStorage.getItem('palmind.mood.asked') === new Date().toDateString(); } catch { /* private mode */ }
    if (skip) return;
    supportApi.moodToday().then((r) => {
      if (r.data.mood === null) {
        setOpen(true);
        const h = new Date().getHours();
        const day = Math.floor(Date.now() / 86400000);
        const hello = firstName ? (lang === 'ar' ? `يا هلا يا ${firstName}! ` : `Hi ${firstName}! `) : '';
        speak(`${hello}${supportLine('welcomeBack', lang, day)} ${supportLine(h < 15 ? 'morning' : 'evening', lang, day)}`);
      }
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    try { sessionStorage.setItem('palmind.mood.asked', new Date().toDateString()); } catch { /* ignore */ }
    setOpen(false);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-night/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={tx('كيف حاسس اليوم؟', 'How do you feel today?')}>
      <div className="card fade-up w-full max-w-md p-6 text-center">
        {!answer ? (
          <>
            <p className="text-4xl">🦉</p>
            <h2 className="mt-2 text-xl font-black">{tx(`${new Date().getHours() < 15 ? 'صباح الخير' : 'مسا الخير'}${firstName ? ` يا ${firstName}` : ''}! كيف حاسس اليوم؟`, `Hi${firstName ? ` ${firstName}` : ''}! How do you feel today?`)}</h2>
            <div className="mt-5 grid grid-cols-3 gap-3">
              {MOODS.map((m) => (
                <button key={m.mood} className="flex flex-col items-center rounded-2xl border border-white/10 bg-white/5 p-3 transition hover:-translate-y-1 hover:border-orange/60"
                  data-speak={m.ar}
                  onClick={async () => {
                    const r = await supportApi.checkin(m.mood).catch(() => ({ mood: m.mood, suggest_calm: ['sad', 'angry', 'worried'].includes(m.mood) }));
                    setAnswer({ mood: m.mood, calm: r.suggest_calm });
                    speak(REPLY[m.mood]);
                  }}>
                  <span className="text-4xl">{m.emoji}</span>
                  <span className="mt-1 text-sm">{tx(m.ar, m.en)}</span>
                </button>
              ))}
            </div>
            <button className="mt-4 text-xs text-cream/50 underline" onClick={close}>{tx('مش هلّق', 'Not now')}</button>
          </>
        ) : (
          <>
            <p className="text-5xl">{MOODS.find((m) => m.mood === answer.mood)?.emoji}</p>
            <p className="mt-3 text-lg font-bold">{lang === 'ar' ? REPLY[answer.mood] : 'Thank you for telling us.'}</p>
            <div className="mt-5 flex justify-center gap-3">
              {answer.calm && <button className="btn btn-primary" onClick={() => { close(); navigate('/app/calm'); }}>🌬️ {tx('تمرين التنفّس', 'Breathing')}</button>}
              <button className="btn btn-ghost" onClick={close}>{tx('يلّا نتعلّم', "Let's learn")}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const PHASES = [
  { key: 'in', secs: 4, ar: 'شمّ الوردة... خُد نفس من أنفك', en: 'Smell the flower... breathe in', scale: 1.35 },
  { key: 'hold', secs: 3, ar: 'خلّي النفس جوّا شوي', en: 'Hold it gently', scale: 1.35 },
  { key: 'out', secs: 5, ar: 'وهلّق انفخ الشمعة بشويش', en: 'Now blow out the candle slowly', scale: 0.85 },
];
const ROUNDS = 5;

/** Calm corner: a guided breathing exercise with Hakeem's voice (4-3-5 seconds, five rounds). */
export function CalmPage({ embedded = false }: { embedded?: boolean }) {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const [running, setRunning] = useState(false);
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState(0);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!running) return;
    const p = PHASES[phase];
    speak(lang === 'ar' ? p.ar : p.en);
    timer.current = window.setTimeout(() => {
      if (phase < PHASES.length - 1) setPhase(phase + 1);
      else if (round < ROUNDS - 1) { setPhase(0); setRound(round + 1); }
      else { setRunning(false); setRound(ROUNDS); speak(supportLine('calmDone', lang)); }
    }, p.secs * 1000);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase, round]);

  const p = PHASES[phase];
  const finished = round >= ROUNDS;
  return (
    <div>
      {!embedded && <PageHeader icon="🌬️" title={tx('ركن الهدوء', 'Calm corner')} subtitle={tx('تمرين تنفّس صغير مع حكيم، بيساعدك تهدى وتركّز.', 'A short breathing exercise with Hakeem.')} back="/app" />}
      <div className="card mx-auto flex max-w-lg flex-col items-center p-8 text-center">
        <div className="relative flex h-64 w-64 items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-teal-glow/20 blur-2xl transition-transform ease-in-out"
            style={{ transform: `scale(${running ? p.scale : 1})`, transitionDuration: `${running ? p.secs : 1}s` }} />
          <div data-testid="breath-circle" className="flex h-44 w-44 items-center justify-center rounded-full border-4 border-teal-glow/70 bg-navy/60 text-6xl transition-transform ease-in-out"
            style={{ transform: `scale(${running ? p.scale : 1})`, transitionDuration: `${running ? p.secs : 1}s` }}>
            {finished ? '🌟' : p.key === 'out' ? '🕯️' : '🌸'}
          </div>
        </div>
        <p className="mt-4 min-h-[3.5rem] text-xl font-bold">{running ? (lang === 'ar' ? p.ar : p.en) : finished ? tx('برافو عليك! إنت قوي.', 'Well done!') : tx('جاهز؟ اضغط ابدأ', 'Ready? Press start')}</p>
        {running && <p className="text-sm text-cream/60">{round + 1} / {ROUNDS}</p>}
        <div className="mt-4 flex gap-3">
          {!running && <button className="btn btn-primary" onClick={() => { setRound(0); setPhase(0); setRunning(true); }}>{finished ? tx('مرّة كمان', 'Again') : tx('ابدأ', 'Start')}</button>}
          {running && <button className="btn btn-ghost" onClick={() => setRunning(false)}>{tx('وقّف', 'Stop')}</button>}
          {finished && <Link to="/app" className="btn btn-ghost">{tx('ارجع للمدينة', 'Back to the city')}</Link>}
        </div>
        <p className="mt-6 text-xs text-cream/50">{tx('إذا ضلّك زعلان أو خايف، احكي مع معلّمك أو حدا كبير بتثق فيه.', 'If you still feel bad, talk to your teacher or an adult you trust.')}</p>
      </div>
    </div>
  );
}
