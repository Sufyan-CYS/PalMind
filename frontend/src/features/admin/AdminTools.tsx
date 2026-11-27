import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { adminApi, studentApi } from '../../services/endpoints';
import { BackupBox } from './BackupBox';
import { shareApi, teacherApi, type ShareStatus, type LessonDraft, type PdfPages, type StudentCard, type SyncStats } from '../../services/support';

/** Teacher tools: textbook PDF -> lesson drafts, USB sync between servers, QR codes. */
export default function AdminTools() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">🧰 {tx('أدوات المعلّم', 'Teacher tools')}</h1>
      <BackupBox tx={tx} lang={lang} />
      <ServerQr tx={tx} />
      <PdfImport tx={tx} />
      <SyncBox tx={tx} />
      <CardScanner tx={tx} />
    </div>
  );
}

type Tx = (ar: string, en: string) => string;

/** Desktop app: «شارك مع الصف» opens PalMind to phones/tablets on the same Wi-Fi, with a QR code. */
function ShareWithClass({ tx, initial }: { tx: Tx; initial: ShareStatus }) {
  const [state, setState] = useState<ShareStatus>(initial);
  const [img, setImg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const url = state.urls[0] ?? null;
  useEffect(() => {
    if (url) void QRCode.toDataURL(url, { margin: 1, width: 260 }).then(setImg);
    else setImg(null);
  }, [url]);
  const toggle = async () => {
    setBusy(true);
    setErr(null);
    try { setState(await shareApi.set(!state.sharing)); } catch (e) { setErr(String((e as Error).message)); } finally { setBusy(false); }
  };
  return (
    <section className="card p-5">
      <h2 className="font-bold">📶 {tx('شارك مع الصف', 'Share with the class')}</h2>
      <p className="text-sm text-cream/70">
        {tx('PalMind مفتوح لهالجهاز بس. كبسة وحدة بتفتحه لتلفونات وتابلتات الطلاب على نفس الواي فاي، بلا إنترنت. أول مرة ممكن يسألك ويندوز عن الجدار الناري: اختار «السماح» للشبكات الخاصة.',
          'PalMind is open to this computer only. One click opens it to students’ phones and tablets on the same Wi-Fi, no internet needed. The first time, Windows may ask about the firewall: choose “Allow” for private networks.')}
      </p>
      <button type="button" className={`btn mt-3 ${state.sharing ? 'btn-ghost' : 'btn-primary'}`} disabled={busy} onClick={toggle}>
        {state.sharing ? `⏹ ${tx('أوقف المشاركة', 'Stop sharing')}` : `📡 ${tx('شارك مع الصف', 'Share with the class')}`}
      </button>
      {state.sharing && url && (
        <div className="mt-4 flex flex-wrap items-center gap-4" role="status">
          {img && <img src={img} alt={url} width={200} height={200} className="rounded-xl bg-white p-2" />}
          <div>
            <p className="text-sm text-teal-glow">✓ {tx('الطلاب بيصوّروا الرمز أو بيكتبوا العنوان:', 'Students scan the code or type the address:')}</p>
            <code className="mt-2 inline-block rounded bg-white/10 px-3 py-2 text-xl" dir="ltr">{url}</code>
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-red-300">{err}</p>}
    </section>
  );
}

function ServerQr({ tx }: { tx: Tx }) {
  const share = useApi(() => shareApi.status(), []);
  if (share.loading) return null;
  if (share.data?.available) return <ShareWithClass tx={tx} initial={share.data} />;
  return <ServerAddress tx={tx} />;
}

function ServerAddress({ tx }: { tx: Tx }) {
  const info = useApi(() => teacherApi.serverInfo(), []);
  const [img, setImg] = useState<string | null>(null);
  const url = (() => {
    const u = info.data?.urls[0];
    if (!u) return null;
    const port = window.location.port; // the address the devices should open (dev: vite port)
    return port ? u.replace(/:\d+$/, `:${port}`) : u.replace(/:\d+$/, '');
  })();
  useEffect(() => {
    if (url) void QRCode.toDataURL(url, { margin: 1, width: 220 }).then(setImg);
  }, [url]);
  return (
    <section className="card p-5">
      <h2 className="font-bold">📶 {tx('وصّل أجهزة الطلاب', 'Connect student devices')}</h2>
      <p className="text-sm text-cream/70">{tx('افتح كاميرا التابلت أو الهاتف على هذا الرمز (نفس شبكة الواي فاي، بلا إنترنت).', 'Scan with a tablet or phone on the same Wi-Fi (no internet needed).')}</p>
      {url ? (
        <div className="mt-3 flex flex-wrap items-center gap-4">
          {img && <img src={img} alt={url} width={180} height={180} className="rounded-xl bg-white p-2" />}
          <code className="rounded bg-white/10 px-3 py-2 text-lg" dir="ltr">{url}</code>
        </div>
      ) : <p className="mt-2 text-sm text-cream/60">{tx('لم يُعثر على شبكة محلية.', 'No local network found.')}</p>}
    </section>
  );
}

function PdfImport({ tx }: { tx: Tx }) {
  const subjects = useApi(() => studentApi.subjects(), []);
  const grades = useApi(() => adminApi.grades(), []);
  const [pdf, setPdf] = useState<PdfPages | null>(null);
  const [subjectId, setSubjectId] = useState<number | ''>('');
  const [range, setRange] = useState({ first: 1, last: 2 });
  const [draft, setDraft] = useState<LessonDraft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const gradeOf = (gid: number) => grades.data?.find((g) => g.id === gid)?.number ?? '?';
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setMsg(null);
    try { await fn(); } catch (e) { setMsg(String((e as Error).message ?? e)); } finally { setBusy(null); }
  };
  const set = <K extends keyof LessonDraft>(k: K, v: LessonDraft[K]) => draft && setDraft({ ...draft, [k]: v });

  return (
    <section className="card p-5">
      <h2 className="font-bold">📄➡️📘 {tx('حوّل كتاب PDF إلى دروس', 'Turn a PDF book into lessons')}</h2>
      <p className="text-sm text-cream/70">{tx('ارفع الكتاب، اختر صفحات الدرس، والذكاء الاصطناعي المحلي يكتب مسودّة (شرح، فيديو كرتوني، أسئلة). راجعها ثم احفظها — تُحفظ غير منشورة حتى تنشرها من إدارة المحتوى.', 'Upload the book, choose pages, and the local AI drafts a lesson. Review it, then save - it stays unpublished until you publish it.')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input type="file" accept="application/pdf" aria-label="PDF" className="text-sm"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void run('upload', async () => { setPdf(await teacherApi.pdfUpload(f)); setDraft(null); }); }} />
        <select className="input !w-auto" value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value) || '')} aria-label={tx('المادة', 'Subject')}>
          <option value="">{tx('اختر المادة', 'Choose subject')}</option>
          {subjects.data?.map((s) => <option key={s.id} value={s.id}>{tx(`الصف ${gradeOf(s.grade_id)}`, `Grade ${gradeOf(s.grade_id)}`)} · {tx(s.name_ar, s.name_en)}</option>)}
        </select>
      </div>
      {pdf && (
        <div className="mt-4">
          <p className="text-sm">{tx('عدد الصفحات', 'Pages')}: {pdf.pages.length} · {tx('صفحات مصوّرة بلا نص', 'scanned pages without text')}: {pdf.pages.filter((p) => p.scanned).length}</p>
          <div className="mt-2 flex max-h-40 flex-wrap gap-1 overflow-y-auto">
            {pdf.pages.map((p) => (
              <button key={p.page} title={p.preview} onClick={() => setRange({ first: p.page, last: Math.min(p.page + 1, pdf.pages.length) })}
                className={`h-8 min-w-8 rounded px-1 text-xs ${p.page >= range.first && p.page <= range.last ? 'bg-orange text-navy' : p.scanned ? 'bg-white/5 text-cream/30' : 'bg-white/10'}`}>{p.page}</button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            {tx('من صفحة', 'From page')} <input type="number" className="input !w-20" value={range.first} min={1} onChange={(e) => setRange({ ...range, first: Number(e.target.value) })} />
            {tx('إلى', 'to')} <input type="number" className="input !w-20" value={range.last} min={range.first} onChange={(e) => setRange({ ...range, last: Number(e.target.value) })} />
            <button className="btn btn-primary" disabled={!subjectId || !!busy}
              onClick={() => void run('draft', async () => setDraft(await teacherApi.pdfDraft(pdf.token, Number(subjectId), range.first, range.last)))}>
              {busy === 'draft' ? tx('الذكاء الاصطناعي يكتب…', 'The AI is writing…') : `✨ ${tx('اكتب مسودّة الدرس', 'Draft the lesson')}`}
            </button>
          </div>
        </div>
      )}
      {draft && (
        <div className="fade-up mt-5 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-4">
          <p className="text-xs text-teal-glow">{draft.source === 'ai' ? tx('مسودّة من الذكاء الاصطناعي المحلي — راجعها جيدًا', 'Local AI draft - review it carefully') : tx('مسودّة بسيطة من النص (النموذج غير متوفر)', 'Simple draft from the text (model unavailable)')}</p>
          <input className="input" value={draft.title_ar} onChange={(e) => set('title_ar', e.target.value)} placeholder={tx('العنوان', 'Title (Arabic)')} aria-label="title_ar" />
          <input className="input" value={draft.title_en} onChange={(e) => set('title_en', e.target.value)} placeholder="Title (English)" aria-label="title_en" dir="ltr" />
          <textarea className="input min-h-28" value={draft.explain_ar} onChange={(e) => set('explain_ar', e.target.value)} aria-label="explain_ar" />
          {draft.cartoon.length > 0 && (
            <div>
              <p className="text-sm font-bold">🎬 {tx('مشاهد الفيديو الكرتوني', 'Cartoon lines')}</p>
              {draft.cartoon.map((c, i) => (
                <input key={i} className="input mt-1" value={c.say_ar} aria-label={`cartoon ${i + 1}`}
                  onChange={(e) => set('cartoon', draft.cartoon.map((x, j) => (j === i ? { ...x, say_ar: e.target.value } : x)))} />
              ))}
            </div>
          )}
          <div>
            <p className="text-sm font-bold">❓ {tx('الأسئلة', 'Questions')} ({draft.questions.length})</p>
            {draft.questions.map((q, i) => (
              <div key={i} className="mt-2 rounded-xl bg-navy/40 p-2 text-sm">
                <div className="flex gap-2">
                  <input className="input" value={q.prompt_ar} aria-label={`question ${i + 1}`}
                    onChange={(e) => set('questions', draft.questions.map((x, j) => (j === i ? { ...x, prompt_ar: e.target.value } : x)))} />
                  <button className="btn btn-ghost !px-2" aria-label={tx('حذف', 'Delete')} onClick={() => set('questions', draft.questions.filter((_, j) => j !== i))}>🗑️</button>
                </div>
                <p className="mt-1 text-cream/70">{q.options.map((o, k) => (k === q.correct_index ? `✔ ${o.ar}` : o.ar)).join(' · ')}</p>
              </div>
            ))}
          </div>
          <details className="text-xs text-cream/60"><summary>{tx('نص الصفحات الأصلي', 'Source text')}</summary><pre className="whitespace-pre-wrap">{draft.source_text}</pre></details>
          <button className="btn btn-primary" disabled={!!busy || !draft.title_ar.trim() || draft.explain_ar.trim().length < 2}
            onClick={() => void run('save', async () => {
              const r = await teacherApi.pdfSave(Number(subjectId), draft);
              setMsg(tx(`حُفظ الدرس رقم ${r.lesson_id} (غير منشور). انشره من إدارة المحتوى بعد المراجعة.`, `Saved lesson #${r.lesson_id} (unpublished). Publish it from Content after review.`));
              setDraft(null);
            })}>
            💾 {tx('احفظ كدرس غير منشور', 'Save as unpublished lesson')}
          </button>
        </div>
      )}
      {msg && <p className="mt-3 text-sm text-orange" role="status">{msg}</p>}
    </section>
  );
}

function SyncBox({ tx }: { tx: Tx }) {
  const [grade, setGrade] = useState<number | ''>('');
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <section className="card p-5">
      <h2 className="font-bold">💾 {tx('مزامنة بالفلاشة (USB)', 'USB sync')}</h2>
      <p className="text-sm text-cream/70">{tx('صدّر الطلاب وتقدّمهم إلى ملف، انقله بفلاشة إلى خادم PalMind آخر، واستورده هناك. الاستيراد يدمج ولا يكرّر.', 'Export students and progress to a file, carry it on a USB stick to another PalMind server and import it there. Import merges without duplicates.')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <select className="input !w-auto" value={grade} onChange={(e) => setGrade(Number(e.target.value) || '')} aria-label={tx('الصف', 'Grade')}>
          <option value="">{tx('كل الصفوف', 'All grades')}</option>
          {[1, 2, 3, 4, 5, 6].map((g) => <option key={g} value={g}>{tx(`الصف ${g}`, `Grade ${g}`)}</option>)}
        </select>
        <a className="btn btn-primary" href={teacherApi.syncExportUrl(grade || undefined)} download>⬇️ {tx('تصدير ملف', 'Export file')}</a>
        <label className="btn btn-ghost cursor-pointer">
          ⬆️ {tx('استيراد ملف', 'Import file')}
          <input type="file" accept="application/json,.json" className="hidden" aria-label={tx('ملف المزامنة', 'Sync file')}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setErr(null);
              try { setStats(await teacherApi.syncImport(f)); } catch (x) { setErr(String((x as Error).message)); }
              e.target.value = '';
            }} />
        </label>
      </div>
      {stats && (
        <p className="mt-3 text-sm text-teal-glow" role="status">
          ✓ {tx('طلاب جدد', 'new students')}: {stats.students_created} · {tx('محدّثون', 'updated')}: {stats.students_updated} · {tx('سجلات مدموجة', 'records merged')}: {stats.records_merged}{stats.skipped ? ` · ${tx('متجاهَل', 'skipped')}: ${stats.skipped}` : ''}
        </p>
      )}
      {err && <p className="mt-2 text-sm text-red-300">{err}</p>}
    </section>
  );
}

/** Scan a student's QR progress card with the camera (works offline). */
function CardScanner({ tx }: { tx: Tx }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [card, setCard] = useState<StudentCard | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    const canvas = document.createElement('canvas');
    const tick = () => {
      const v = video.current;
      if (v && v.readyState >= 2) {
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(v, 0, 0);
        const img = ctx?.getImageData(0, 0, canvas.width, canvas.height);
        const code = img && jsQR(img.data, img.width, img.height);
        if (code) {
          try {
            const data = JSON.parse(code.data) as StudentCard;
            if (data.t === 'palmind-card') { setCard(data); setOn(false); return; }
          } catch { /* not ours, keep scanning */ }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' } }).then((s) => {
      stream = s;
      if (video.current) { video.current.srcObject = s; void video.current.play(); }
      raf = requestAnimationFrame(tick);
    }).catch(() => { setErr(tx('لا يمكن فتح الكاميرا.', 'Cannot open the camera.')); setOn(false); });
    return () => { cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [on, tx]);

  return (
    <section className="card p-5">
      <h2 className="font-bold">🔳 {tx('امسح بطاقة تقدّم طالب', 'Scan a student progress card')}</h2>
      <p className="text-sm text-cream/70">{tx('لطالب قادم من مدرسة أخرى: امسح رمز QR من جوازه لتعرف مستواه فورًا.', 'For a student from another school: scan the QR from their passport to see their level.')}</p>
      <button className="btn btn-ghost mt-3" onClick={() => { setCard(null); setErr(null); setOn(!on); }}>{on ? tx('إيقاف', 'Stop') : `📷 ${tx('افتح الكاميرا', 'Open camera')}`}</button>
      {on && <video ref={video} className="mt-3 w-full max-w-sm rounded-xl" muted playsInline />}
      {card && (
        <div className="fade-up mt-3 rounded-xl bg-white/5 p-3 text-sm" role="status">
          <p className="font-bold">{card.n} ({card.u})</p>
          <p>{tx('الصف', 'Grade')} {card.g} · {card.pts} {tx('نقطة', 'points')} · {tx('المستوى', 'level')} {card.lvl} · {card.ls} {tx('درس مكتمل', 'lessons')}</p>
          {Object.keys(card.pl).length > 0 && <p>{tx('اختبار العودة', 'Placement')}: {Object.entries(card.pl).map(([c, l]) => `${c} → ${l}`).join(' · ')}</p>}
        </div>
      )}
      {err && <p className="mt-2 text-sm text-red-300">{err}</p>}
    </section>
  );
}
