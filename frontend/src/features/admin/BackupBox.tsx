import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../services/api';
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

  // copies on a USB stick are encrypted with a password: a lost stick must not expose children's data
  const [usbFor, setUsbFor] = useState<UsbDrive | null>(null);
  const [usbPass, setUsbPass] = useState('');
  const [usbPass2, setUsbPass2] = useState('');
  const usbReady = usbPass.length >= 8 && usbPass === usbPass2;
  const toUsb = (drive: UsbDrive) => run(async () => {
    const b: BackupInfo = await backupApi.create();
    const out = await backupApi.copyToUsb(b.name, drive.path, usbPass);
    setMsg({ ok: true, text: tx(`✓ انحفظت نسخة مشفّرة على الفلاشة: ${out.path}. احفظ كلمة السر بمكان آمن: بدونها ما بتنفتح النسخة.`,
      `✓ Encrypted copy saved on the USB stick: ${out.path}. Keep the password safe: the copy cannot be opened without it.`) });
    setUsbFor(null);
    setUsbPass('');
    setUsbPass2('');
    await load();
  });

  // restoring an encrypted (.enc) copy asks for its password first
  const [encFile, setEncFile] = useState<File | null>(null);
  const [encPass, setEncPass] = useState('');

  const restore = (file: File, password?: string) => {
    if (!password && file.name.endsWith('.enc')) {
      setEncFile(file);
      return;
    }
    const sure = window.confirm(tx(
      `استرجاع «${file.name}» رح يستبدل كل بيانات المنصّة الحالية (الطلاب والتقدّم) بالبيانات اللي بالنسخة.\nقبل الاستبدال بنعمل نسخة احتياطية من البيانات الحالية تلقائيًا.\nمتأكد؟`,
      `Restoring "${file.name}" replaces ALL current data (students, progress) with the backup.\nThe current data is backed up automatically first.\nAre you sure?`,
    ));
    if (!sure) return;
    void run(async () => {
      let r;
      try {
        r = await backupApi.restore(file, password);
      } catch (e) {
        if (e instanceof ApiError && e.status === 428) { setEncFile(file); return; } // encrypted: ask the password
        throw e;
      }
      setEncFile(null);
      setEncPass('');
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
          <button key={d.path} type="button" className="btn btn-teal" disabled={busy} onClick={() => setUsbFor(d)}>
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
          <input type="file" accept=".db,.enc" className="hidden" aria-label={tx('ملف النسخة الاحتياطية', 'Backup file')} disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) restore(f); }} />
        </label>
      </div>

      {usbFor && (
        <div className="mt-4 space-y-3 rounded-xl border border-teal/40 p-4" role="group" aria-label={tx('نسخة مشفّرة على الفلاشة', 'Encrypted copy on USB')}>
          <p className="text-sm">🔐 {tx(`النسخة على الفلاشة ${usbFor.label} بتنشفّر بكلمة سر، عشان لو ضاعت الفلاشة ما حدا يقدر يشوف بيانات الأطفال. بدون كلمة السر ما بتنفتح النسخة أبدًا، فاحفظها بمكان آمن.`,
            `The copy on USB ${usbFor.label} is encrypted with a password, so a lost stick does not expose children's data. Without the password the copy cannot be opened, so keep it safe.`)}</p>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="usb-pass" className="mb-1 block text-xs">{tx('كلمة سر النسخة (8 أحرف أو أكثر)', 'Backup password (8+ characters)')}</label>
              <input id="usb-pass" className="input" dir="ltr" type="password" autoComplete="new-password" value={usbPass} onChange={(e) => setUsbPass(e.target.value)} />
            </div>
            <div>
              <label htmlFor="usb-pass2" className="mb-1 block text-xs">{tx('أعدها', 'Repeat it')}</label>
              <input id="usb-pass2" className="input" dir="ltr" type="password" autoComplete="new-password" value={usbPass2} onChange={(e) => setUsbPass2(e.target.value)} />
            </div>
            <button type="button" className="btn btn-primary" disabled={busy || !usbReady} onClick={() => toUsb(usbFor)}>🔐 {tx('احفظ نسخة مشفّرة', 'Save encrypted copy')}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setUsbFor(null)}>{tx('إلغاء', 'Cancel')}</button>
          </div>
          {usbPass2 && usbPass !== usbPass2 && <p className="text-xs text-orange">{tx('كلمتا السر مش متطابقتين.', 'The passwords do not match.')}</p>}
        </div>
      )}

      {encFile && (
        <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-orange/40 p-4" role="group" aria-label={tx('استرجاع نسخة مشفّرة', 'Restore an encrypted backup')}>
          <p className="w-full text-sm">🔐 {tx(`«${encFile.name}» نسخة مشفّرة. اكتب كلمة السر اللي انحفظت فيها:`, `“${encFile.name}” is encrypted. Enter the password it was saved with:`)}</p>
          <input className="input !w-64" dir="ltr" type="password" aria-label={tx('كلمة سر النسخة', 'Backup password')} value={encPass} onChange={(e) => setEncPass(e.target.value)} />
          <button type="button" className="btn btn-primary" disabled={busy || encPass.length < 8} onClick={() => restore(encFile, encPass)}>♻️ {tx('استرجع', 'Restore')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => { setEncFile(null); setEncPass(''); }}>{tx('إلغاء', 'Cancel')}</button>
        </div>
      )}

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
