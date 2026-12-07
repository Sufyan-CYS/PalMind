import { useState } from 'react';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { literacyApi } from '../../services/support';
import { ReportHeader, useGrade } from './ClassReports';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older phones / insecure http: fall back to a hidden textarea
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** «رسائل الأهل»: a short weekly message per child (copy to WhatsApp/SMS) and a five-minute call guide. */
export default function ParentMessagesPage() {
  const [grade, setGrade] = useGrade();
  const data = useApi(() => literacyApi.parentMessages(grade), [grade]);
  const [copied, setCopied] = useState<number | 'all' | null>(null);
  const done = (id: number | 'all') => { setCopied(id); window.setTimeout(() => setCopied(null), 2000); };
  return (
    <div>
      <ReportHeader title="💬 رسائل الأهل الأسبوعية" grade={grade} setGrade={setGrade} />
      <DataView state={data}>
        {(d) => (
          <div className="space-y-5">
            <p className="no-print rounded-xl bg-teal/15 p-3 text-sm text-teal-glow">📞 {d.note}</p>
            <section className="card p-5">
              <h2 className="mb-2 font-bold">☎️ دليل مكالمة الخمس دقائق</h2>
              <ol className="list-decimal space-y-1 ps-6 text-sm text-cream/85">
                {d.call_guide.map((q) => <li key={q}>{q}</li>)}
              </ol>
            </section>
            <div className="no-print flex flex-wrap items-center gap-3">
              <button className="btn btn-primary" onClick={async () => { if (await copy(d.messages.map((m) => m.text).join('\n\n———\n\n'))) done('all'); }}>
                📋 انسخ كل الرسائل
              </button>
              {copied === 'all' && <span className="text-sm text-teal-glow" role="status">✓ انسخت</span>}
              <span className="text-xs text-cream/60">من {d.since} لليوم · ما بنخزّن أرقام تلفونات الأهل: انسخ الرسالة وابعثها من تلفونك.</span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {d.messages.map((m) => (
                <article key={m.user_id} className="card space-y-3 p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold">{m.name}</h3>
                    <span className="chip text-xs">{m.lessons_this_week} دروس هالأسبوع</span>
                  </div>
                  <p className="whitespace-pre-line rounded-xl bg-cream p-3 text-sm leading-7 text-navy" dir="rtl">{m.text}</p>
                  <div className="no-print flex items-center gap-2">
                    <button className="btn btn-ghost !py-1.5 text-sm" onClick={async () => { if (await copy(m.text)) done(m.user_id); }}>📋 انسخ</button>
                    {'share' in navigator && (
                      <button className="btn btn-ghost !py-1.5 text-sm" onClick={() => void navigator.share({ text: m.text }).catch(() => undefined)}>📤 شارك</button>
                    )}
                    {copied === m.user_id && <span className="text-sm text-teal-glow" role="status">✓ انسخت</span>}
                  </div>
                </article>
              ))}
              {d.messages.length === 0 && <p className="text-cream/60">ما في طلاب بهالصف.</p>}
            </div>
          </div>
        )}
      </DataView>
    </div>
  );
}
