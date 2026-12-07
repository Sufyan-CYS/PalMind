import { useEffect, useRef, useState } from 'react';
import { DataView } from '../../../components/ui/States';
import { useRecorder } from '../../../components/ui/useRecorder';
import { useVoice } from '../../../context/VoiceContext';
import { useApi } from '../../../hooks/useApi';
import { useI18n } from '../../../i18n/I18nContext';
import { careApi, type FluencyResult, type Passage } from '../../../services/support';
import { PageHeader } from '../PageHeader';

const COLORS = ['#163847', '#2a9690', '#e8ae45', '#5866a8', '#c8553d', '#6f9b5a', '#f3f0e6'];

/** «دفتري»: a private gratitude and drawing journal. Only the child sees what they write. */
export function JournalPage() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const prompt = useApi(() => careApi.journalPrompt(), []);
  const entries = useApi(() => careApi.journal(), []);
  const [text, setText] = useState('');
  const [color, setColor] = useState(COLORS[1]);
  const [drawn, setDrawn] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext?.('2d');
    if (!c || !ctx) return;
    ctx.fillStyle = '#fdfaf2';
    ctx.fillRect(0, 0, c.width, c.height);
  }, []);
  useEffect(() => { if (prompt.data) speak(prompt.data.prompt); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [prompt.data]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * e.currentTarget.width, ((e.clientY - r.top) / r.height) * e.currentTarget.height] as const;
  };
  const clear = () => {
    const c = canvas.current; const ctx = c?.getContext('2d');
    if (c && ctx) { ctx.fillStyle = '#fdfaf2'; ctx.fillRect(0, 0, c.width, c.height); }
    setDrawn(false);
  };
  const save = async () => {
    const png = drawn ? canvas.current?.toDataURL('image/png') ?? null : null;
    if (!text.trim() && !png) return;
    await careApi.addJournal({ prompt: prompt.data?.prompt ?? '', text, drawing_png: png });
    setText(''); clear();
    const ok = tx('حفظنا صفحتك! شكراً إنك شاركت إشي حلو.', 'Saved! Thank you for sharing something nice.');
    setMsg(ok); speak(ok);
    entries.reload();
  };

  return (
    <div>
      <PageHeader icon="📔" title={tx('دفتري', 'My journal')} subtitle={tx('مكانك الخاص: اكتب أو ارسم إشي حلو. ما حدا بيشوفه غيرك.', 'Your private place: write or draw something nice. Only you can see it.')} back="/app/calm" />
      <div className="card p-5">
        <p className="text-lg font-bold text-orange">✨ {prompt.data?.prompt ?? '…'}</p>
        <textarea className="input mt-3 min-h-24" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000}
          placeholder={tx('اكتب هون…', 'Write here…')} aria-label={tx('النص', 'Text')} dir="auto" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {COLORS.map((c) => <button key={c} aria-label={c} onClick={() => setColor(c)} className={`h-9 w-9 rounded-full border-2 ${color === c ? 'border-cream' : 'border-transparent'}`} style={{ background: c }} />)}
          <button className="btn btn-ghost !py-1.5 text-xs" onClick={clear}>{tx('امسح الرسمة', 'Clear drawing')}</button>
        </div>
        <canvas ref={canvas} width={720} height={360} aria-label={tx('لوحة الرسم', 'Drawing board')}
          className="mt-3 w-full touch-none rounded-2xl border border-white/10"
          onPointerDown={(e) => { drawing.current = true; const ctx = e.currentTarget.getContext('2d'); const [x, y] = point(e); ctx?.beginPath(); ctx?.moveTo(x, y); }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            const ctx = e.currentTarget.getContext('2d'); if (!ctx) return;
            const [x, y] = point(e); ctx.strokeStyle = color; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.lineTo(x, y); ctx.stroke(); setDrawn(true);
          }}
          onPointerUp={() => { drawing.current = false; }} onPointerLeave={() => { drawing.current = false; }} />
        <button className="btn btn-primary mt-4" onClick={() => void save()} disabled={!text.trim() && !drawn}>💾 {tx('احفظ بدفتري', 'Save')}</button>
        {msg && <p className="fade-up mt-3 text-teal-glow" role="status">{msg}</p>}
      </div>
      <DataView state={entries}>
        {(list) => (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((e) => (
              <div key={e.id} className="card p-4">
                <p className="text-xs text-cream/50">{new Date(e.created_at).toLocaleDateString(lang === 'ar' ? 'ar' : 'en')} · {e.prompt}</p>
                {e.text && <p className="mt-2" dir="auto">{e.text}</p>}
                {e.has_drawing && <img src={careApi.drawingUrl(e.id)} alt={tx('رسمتي', 'My drawing')} className="mt-2 w-full rounded-xl" />}
                <button className="mt-2 text-xs text-cream/40 underline" onClick={async () => { await careApi.deleteJournal(e.id); entries.reload(); }}>{tx('احذف', 'Delete')}</button>
              </div>
            ))}
          </div>
        )}
      </DataView>
    </div>
  );
}

const BAND: Record<FluencyResult['band'], [string, string, string]> = {
  on_track: ['🌟', 'قراءتك ممتازة! كمّل هيك.', 'Excellent reading! Keep going.'],
  growing: ['🌱', 'قراءتك عم تتحسّن، وكل يوم بتصير أسرع وأدق.', 'Your reading is growing every day.'],
  needs_support: ['🤝', 'ولا يهمّك، القراءة بتيجي بالتمرين، وإحنا جنبك خطوة بخطوة.', 'No worries - practice makes it easier, we are with you.'],
};

/** «اقرأ بصوتك»: oral reading fluency - words read correctly per minute, scored on this machine. */
export function ReadingPage() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const passages = useApi(() => careApi.passages(), []);
  const [open, setOpen] = useState<Passage | null>(null);
  return (
    <div>
      <PageHeader icon="📖" title={tx('اقرأ بصوتك', 'Read aloud')} subtitle={tx('اقرأ القطعة بصوت عالي، والذكاء الاصطناعي بيسمعك وبيحسب كم كلمة قرأت صح بالدقيقة.', 'Read the passage aloud - the AI counts the words you read correctly per minute.')} back="/app" />
      <DataView state={passages}>
        {(list) => open ? <Reader passage={open} onBack={() => { setOpen(null); passages.reload(); }} /> : (
          <div className="grid gap-4 sm:grid-cols-2">
            {list.map((p) => (
              <button key={p.id} className="card p-5 text-start transition hover:-translate-y-1" onClick={() => setOpen(p)}>
                <p className="text-lg font-bold">📄 {p.title}</p>
                <p className="text-sm text-cream/60">{p.words} {tx('كلمة', 'words')}</p>
                {p.last && <p className="mt-1 text-sm text-teal-glow">{tx('آخر نتيجة', 'Last')}: {p.last.wcpm} {tx('كلمة/دقيقة', 'wpm')}</p>}
              </button>
            ))}
          </div>
        )}
      </DataView>
    </div>
  );
}

function Reader({ passage, onBack }: { passage: Passage; onBack: () => void }) {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const rec = useRecorder(180000);
  const started = useRef(0);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<FluencyResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setErr(null); setRes(null);
    started.current = performance.now();
    const blob = await rec.start();
    const ms = performance.now() - started.current;
    if (!blob) { setErr(tx('ما قدرنا نفتح الميكروفون.', 'Could not open the microphone.')); return; }
    setBusy(true);
    try {
      const r = await careApi.readAttempt(passage.id, blob, ms);
      setRes(r);
      speak(BAND[r.band][lang === 'ar' ? 1 : 2]);
    } catch (e) {
      setErr(String((e as Error).message));
    } finally { setBusy(false); }
  };
  return (
    <div className="card mx-auto max-w-3xl p-6">
      <h2 className="text-xl font-black">📄 {passage.title}</h2>
      {res ? (
        <p className="mt-4 text-2xl leading-loose" dir="rtl">
          {res.words.map((w, i) => <span key={i} className={`me-2 rounded px-1 ${w.status === 'ok' ? 'bg-teal/25' : w.status === 'wrong' ? 'bg-orange/30' : 'bg-white/10 text-cream/50 line-through'}`}>{w.word}</span>)}
        </p>
      ) : <p className="mt-4 text-2xl leading-loose" dir="rtl">{passage.text}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {rec.state === 'idle' && !busy && <button className="btn btn-primary" onClick={() => void go()}>🎙️ {res ? tx('اقرأ كمان مرّة', 'Read again') : tx('ابدأ القراءة', 'Start reading')}</button>}
        {rec.state === 'recording' && <button className="btn btn-primary animate-pulse" onClick={rec.stop}>⏹️ {tx('خلصت القراءة', 'I finished')}</button>}
        {busy && <p className="text-cream/70">{tx('الذكاء الاصطناعي بيسمع…', 'The AI is listening…')}</p>}
        <button className="btn btn-ghost" onClick={onBack}>{tx('رجوع', 'Back')}</button>
      </div>
      {res && (
        <div className="fade-up mt-5 grid gap-3 sm:grid-cols-3" role="status">
          <div className="rounded-2xl bg-white/5 p-4 text-center"><p className="text-4xl font-black text-orange">{res.wcpm}</p><p className="text-sm text-cream/70">{tx('كلمة صحيحة بالدقيقة', 'words correct / min')}</p></div>
          <div className="rounded-2xl bg-white/5 p-4 text-center"><p className="text-4xl font-black text-teal-glow">{Math.round(res.accuracy * 100)}%</p><p className="text-sm text-cream/70">{tx('دقّة القراءة', 'accuracy')}</p></div>
          <div className="rounded-2xl bg-white/5 p-4 text-center"><p className="text-4xl">{BAND[res.band][0]}</p><p className="text-sm">{tx(BAND[res.band][1], BAND[res.band][2])}</p></div>
        </div>
      )}
      {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
    </div>
  );
}
