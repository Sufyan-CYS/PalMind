import { useState } from 'react';
import { Modal } from '../../components/ui/States';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { adminApi } from '../../services/endpoints';

type Draft = {
  prompt_ar: string;
  prompt_en: string;
  options: { ar: string; en: string }[];
  correct_index: number;
  difficulty: number;
  explanation_ar: string;
} & Record<string, unknown>;

/**
 * Teacher-in-the-loop question generation: the local AI drafts questions for one activity,
 * nothing is saved until the admin presses "Add" on a draft (it then goes through the normal,
 * validated and audited content API).
 */
export function AiQuestionDrafts({ activityId, onAdded }: { activityId?: number; onAdded: () => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [added, setAdded] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    if (!activityId) return;
    setOpen(true);
    setBusy(true);
    setError(null);
    setDrafts([]);
    setAdded(new Set());
    try {
      const r = await adminApi.suggestQuestions(activityId, 3);
      setDrafts(r.drafts as Draft[]);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button className="btn btn-teal" onClick={generate} disabled={!activityId} title={activityId ? '' : t('chooseActivity')}>
        ✨ {t('suggestQuestions')}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`✨ ${t('drafts')}`}>
        {busy && <p className="animate-pulse py-6 text-center text-cream/70">🧠 {t('aiWorking')}</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <ul className="space-y-3">
          {drafts.map((d, k) => (
            <li key={k} className="rounded-xl border border-white/10 bg-white/5 p-3 text-sm">
              <p className="font-bold" dir="auto">{d.prompt_ar}</p>
              <p className="text-xs text-cream/60" dir="ltr">{d.prompt_en}</p>
              <ol className="mt-2 space-y-1">
                {d.options.map((o, i) => (
                  <li key={i} className={i === d.correct_index ? 'font-semibold text-teal-glow' : ''} dir="auto">
                    {i === d.correct_index ? '✔' : '•'} {o.ar} <span className="text-cream/50">/ {o.en}</span>
                  </li>
                ))}
              </ol>
              {d.explanation_ar && <p className="mt-1 text-xs text-cream/70" dir="auto">💡 {d.explanation_ar}</p>}
              <button
                className="btn btn-primary mt-2 !py-1 text-xs"
                disabled={added.has(k)}
                onClick={async () => {
                  try {
                    await adminApi.create('questions', d);
                    setAdded((s) => new Set(s).add(k));
                    onAdded();
                  } catch (e) {
                    setError(e instanceof ApiError ? e.message : String(e));
                  }
                }}
              >
                {added.has(k) ? `✓ ${t('saved')}` : `+ ${t('addDraft')}`}
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
