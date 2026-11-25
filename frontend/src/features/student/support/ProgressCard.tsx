import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { useI18n } from '../../../i18n/I18nContext';
import { supportApi, type StudentCard } from '../../../services/support';

/** The student's progress as a QR code: a teacher at another school (or shelter) can scan it
 * without internet to see where the child stands. It carries no passwords or secrets. */
export function ProgressCard() {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [card, setCard] = useState<StudentCard | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || card) return;
    supportApi.card().then(async (r) => {
      setCard(r.data);
      setImg(await QRCode.toDataURL(JSON.stringify(r.data), { errorCorrectionLevel: 'M', margin: 1, width: 260 }));
    }).catch(() => undefined);
  }, [open, card]);

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-bold">🔳 {tx('بطاقة تقدّمي (QR)', 'My progress card (QR)')}</p>
          <p className="text-xs text-cream/60">{tx('إذا انتقلت لمدرسة ثانية، المعلّم بيمسحها وبيعرف وين وصلت - بدون إنترنت.', 'If you move school, a teacher scans it to see your progress - no internet needed.')}</p>
        </div>
        <button className="btn btn-ghost" onClick={() => setOpen(!open)}>{open ? tx('إخفاء', 'Hide') : tx('اعرض', 'Show')}</button>
      </div>
      {open && (
        <div className="fade-up mt-4 flex flex-wrap items-center justify-center gap-5">
          {img ? <img src={img} alt={tx('رمز QR لتقدّمي', 'QR code of my progress')} className="rounded-xl bg-white p-2" width={220} height={220} /> : <p className="text-cream/60">…</p>}
          {card && (
            <ul className="text-sm text-cream/80">
              <li>{tx('الصف', 'Grade')}: {card.g}</li>
              <li>{tx('النقاط', 'Points')}: {card.pts} · {tx('المستوى', 'Level')} {card.lvl}</li>
              <li>{tx('دروس مكتملة', 'Lessons done')}: {card.ls}</li>
              <li>{tx('أوسمة', 'Badges')}: {card.ach.length}</li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
