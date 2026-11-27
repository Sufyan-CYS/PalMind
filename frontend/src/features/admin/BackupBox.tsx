import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { backupApi, type BackupInfo, type BackupList, type UsbDrive } from '../../services/support';

type Tx = (ar: string, en: string) => string;

const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const when = (iso: string, lang: 'ar' | 'en') =>
  new Date(iso).toLocaleString(lang === 'ar' ? 'ar-PS' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** Backups of the school's data: automatic daily copy, copy now, onto a USB stick, download, restore. */
export function BackupBox({ tx, lang }: { tx: Tx; lang: 'ar' | 'en' }) {
  const { logout } = useAuth();
  const [list, setList] = useState<BackupList | null>(null);
  const [drives, setDrives] = useState<UsbDrive[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try { setList((await backupApi.list()).data); } catch (e) { setMsg({ ok: false, text: String((e as Error).message) }); }
  }, []);
  const findUsb = useCallback(async () => {
    try { setDrives((await backupApi.usbDrives()).data); } catch { setDrives([]); }
  }, []);
  useEffect(() => { void load(); void findUsb(); }, [load, findUsb]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: String((e as Error).message) }); } finally { setBusy(false); }
  };

  const backupNow = () => run(async () => {
    const b = await backupApi.create();
    setMsg({ ok: true, text: tx(`✓ انعملت نسخة احتياطية (${size(b.bytes)})`, `✓ Backup made (${size(b.bytes)})`) });
    await load();
  });

  const toUsb = (drive: UsbDrive) => run(async () => {
    const b: BackupInfo = await backupApi.create();
    const out = await backupApi.copyToUsb(b.name, drive.path);
    setMsg({ ok: true, text: tx(`✓ انحفظت النسخة على الفلاشة: ${out.path}`, `✓ Saved on the USB stick: ${out.path}`) });
    await load();
  });

  const restore = (file: File) => {
    const sure = window.confirm(tx(
      `استرجاع «${file.name}» رح يستبدل كل بيانات المنصّة الحالية (الطلاب والتقدّم) بالبيانات اللي بالنسخة.\nقبل الاستبدال بنعمل نسخة احتياطية من البيانات الحالية تلقائيًا.\nمتأكد؟`,
      `Restoring "${file.name}" replaces ALL current data (students, progress) with the backup.\nThe current data is backed up automatically first.\nAre you sure?`,
    ));
    if (!sure) return;
    void run(async () => {
      const r = await backupApi.restore(file);
      window.alert(tx(
        `✓ تم الاسترجاع: ${r.students} طالب.\nالبيانات القديمة محفوظة بنسخة «${r.safety_backup}».\nسجّل دخول من جديد.`,
        `✓ Restored: ${r.students} students.\nThe previous data is kept in "${r.safety_backup}".\nPlease log in again.`,
      ));
      await logout();
      window.location.assign('/admin/login');
    });
  };

  const last = list?.last_auto;
  const kindLabel = (k: BackupInfo['kind']) =>
    k === 'auto' ? tx('تلقائية', 'automatic') : k === 'manual' ? tx('يدوية', 'manual') : tx('قبل استرجاع', 'before restore');

  return (
    <section className="card p-5" aria-labelledby="backup-title">
      <h2 id="backup-title" className="font-bold">🛟 {tx('النسخ الاحتياطي لبيانات المدرسة', 'Backups of the school’s data')}</h2>
      <p className="text-sm text-cream/70">
        {tx('كل بيانات الطلاب وتقدّمهم موجودة على هالجهاز. PalMind بياخد نسخة تلقائية كل يوم وبيحتفظ بآخر 14 نسخة. خبّي نسخة على فلاشة بمكان تاني كمان، عشان لو خرب الجهاز ما تضيع البيانات.',
          'All students and their progress live on this computer. PalMind makes an automatic copy every day and keeps the last 14. Keep a copy on a USB stick somewhere else too, so nothing is lost if the computer breaks.')}
      </p>
      <p className="mt-2 text-sm" role="status">
        {last
          ? <span className="text-teal-glow">✓ {tx('آخر نسخة تلقائية', 'Last automatic backup')}: {when(last.created_at, lang)}</span>
          : <span className="text-orange">⏳ {tx('أول نسخة تلقائية بتنعمل بعد دقيقة من تشغيل المنصّة.', 'The first automatic backup runs a minute after PalMind starts.')}</span>}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={backupNow}>💾 {tx('نسخة احتياطية الآن', 'Back up now')}</button>
        {drives?.map((d) => (
          <button key={d.path} type="button" className="btn btn-teal" disabled={busy} onClick={() => toUsb(d)}>
            🔌 {tx(`احفظ نسخة على الفلاشة ${d.label}`, `Save a copy on USB ${d.label}`)}
          </button>
        ))}
        {drives && drives.length === 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => void findUsb()}>
            🔌 {tx('ركّب فلاشة واكبس هون', 'Plug in a USB stick and click here')}
          </button>
        )}
        <label className="btn btn-ghost cursor-pointer">
          ♻️ {tx('استرجاع من نسخة', 'Restore from a backup')}
          <input type="file" accept=".db" className="hidden" aria-label={tx('ملف النسخة الاحتياطية', 'Backup file')} disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restore(f); }} />
        </label>
      </div>

      {msg && <p className={`mt-3 text-sm ${msg.ok ? 'text-teal-glow' : 'text-red-300'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}

      {list && list.backups.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-cream/80">{tx(`النسخ المحفوظة على هالجهاز (${list.backups.length})`, `Backups on this computer (${list.backups.length})`)}</summary>
          <ul className="mt-2 divide-y divide-white/10 text-sm">
            {list.backups.map((b) => (
              <li key={b.name} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{when(b.created_at, lang)} · <span className="text-cream/60">{kindLabel(b.kind)} · {size(b.bytes)}</span></span>
                <a className="text-teal-glow underline" href={backupApi.downloadUrl(b.name)} download>⬇️ {tx('تنزيل', 'Download')}</a>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-cream/50" dir="ltr">{list.folder}</p>
        </details>
      )}
    </section>
  );
}
