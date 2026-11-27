import { useEffect } from 'react';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { devicesApi, type DeviceRow } from '../../services/support';
import { ReportHeader, useGrade } from './ClassReports';

function Battery({ d }: { d: DeviceRow }) {
  if (d.battery === null || d.battery === undefined) return <span className="text-cream/50">غير معروفة</span>;
  const color = d.low ? 'bg-red-400' : d.battery <= 50 ? 'bg-orange' : 'bg-teal-glow';
  return (
    <span className="inline-flex items-center gap-2">
      <span className="relative h-4 w-14 overflow-hidden rounded border border-white/30" aria-hidden>
        <span className={`absolute inset-y-0 start-0 ${color}`} style={{ width: `${d.battery}%` }} />
      </span>
      <b>{d.battery}%</b>{d.charging ? ' ⚡' : ''}
    </span>
  );
}

/** «أجهزة الصف»: each student's device battery and power-save state; low batteries first. */
export default function ClassDevicesPage() {
  const [grade, setGrade] = useGrade();
  const data = useApi(() => devicesApi.classDevices(grade), [grade]);
  useEffect(() => {
    const id = window.setInterval(() => data.reload(), 60_000);
    return () => window.clearInterval(id);
  }, [data.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      <ReportHeader title="🔋 أجهزة الصف" grade={grade} setGrade={setGrade} />
      <DataView state={data}>
        {(d) => (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                ['🟢', 'شغّالة الآن', d.summary.online],
                ['🪫', `بطارية ${d.low_threshold}٪ أو أقل`, d.summary.low],
                ['🔋', 'وضع توفير الطاقة', d.summary.power_save],
                ['⚡', 'على الشحن', d.summary.charging],
              ].map(([icon, label, n]) => (
                <div key={String(label)} className="card p-4 text-center">
                  <p className="text-3xl font-black">{icon} {n}</p>
                  <p className="text-sm text-cream/70">{label}</p>
                </div>
              ))}
            </div>
            {d.summary.low > 0 && (
              <p className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200" role="status">
                🪫 في أجهزة بطاريتها ضعيفة: وصّلها على الشحن، أو بدّل الطالب لجهاز ثاني، أو شغّل «توفير الطاقة» من زر 🔋 فوق.
              </p>
            )}
            <table className="w-full text-sm">
              <thead><tr className="text-cream/60"><th className="p-2 text-start">الطالب</th><th className="p-2">البطارية</th><th className="p-2">توفير الطاقة</th><th className="p-2">الجهاز</th><th className="p-2">آخر تحديث</th></tr></thead>
              <tbody>
                {d.devices.map((r) => (
                  <tr key={r.user_id} className={`border-t border-white/10 ${r.low ? 'bg-red-500/10' : ''} ${r.seen && !r.online ? 'opacity-50' : ''}`}>
                    <td className="p-2 font-bold">{r.name}</td>
                    {r.seen ? (
                      <>
                        <td className="p-2 text-center"><Battery d={r} /></td>
                        <td className="p-2 text-center">{r.power_save ? '🔋 مفعّل' : '—'}</td>
                        <td className="p-2 text-center">{r.device || '—'}</td>
                        <td className="p-2 text-center">{r.online ? (r.minutes_ago === 0 ? 'الآن' : `قبل ${r.minutes_ago} د`) : 'مطفي أو نايم'}</td>
                      </>
                    ) : (
                      <td colSpan={4} className="p-2 text-center text-cream/50">ما دخل من جهاز بعد</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-cream/55">الأجهزة بتبعث حالتها كل 5 دقائق. بعض المتصفحات (مثل آيفون) ما بتسمح للمواقع تقرأ البطارية، فبتظهر «غير معروفة».</p>
          </div>
        )}
      </DataView>
    </div>
  );
}
