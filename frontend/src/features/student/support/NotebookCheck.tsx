import { useEffect, useRef, useState } from 'react';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import { supportApi, type NotebookResult } from '../../../services/support';

/** «صوّر دفترك»: the child photographs the notebook; the local vision model gives kind feedback.
 * Hidden when the vision model is not installed on this server. */
export function NotebookCheck({ task }: { task: string }) {
  const { lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<NotebookResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supportApi.notebookStatus().then((r) => setAvailable(r.data.available)).catch(() => setAvailable(false));
  }, []);
  if (!available) return null;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await supportApi.checkNotebook(file, task);
      setResult(r);
      speak(r.feedback_ar);
    } catch {
      setError(tx('ما قدرنا نشوف الصورة، جرّب كمان مرّة.', 'Could not check the photo, try again.'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="card mt-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-3xl">📸</span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{tx('صوّر دفترك', 'Photo of your notebook')}</p>
          <p className="text-xs text-cream/60">{tx('اكتب بالدفتر، صوّره، وحكيم بيشوفه وبيحكيلك رأيه.', 'Write in your notebook, take a photo, and Hakeem will look at it.')}</p>
        </div>
        <button className="btn btn-primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? tx('حكيم بيتطلّع…', 'Hakeem is looking…') : tx('صوّر', 'Take photo')}
        </button>
        <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-label={tx('صورة الدفتر', 'Notebook photo')}
          onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
      {result && (
        <div className="fade-up mt-3 rounded-2xl bg-white/5 p-3" role="status">
          <p className="text-2xl text-orange">{'★'.repeat(result.stars)}<span className="text-cream/20">{'★'.repeat(3 - result.stars)}</span></p>
          <p className="mt-1 font-semibold" dir="rtl">{result.feedback_ar}</p>
          {result.seen && <p className="mt-1 text-xs text-cream/60" dir="rtl">👀 {result.seen}</p>}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </div>
  );
}
