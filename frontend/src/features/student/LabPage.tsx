import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError, isQueued } from '../../services/api';
import { studentApi } from '../../services/endpoints';
import type { Experiment, Lab, Reward } from '../../services/types';
import { BookLab } from './labs/BookLab';
import { CircuitLab } from './labs/CircuitLab';
import { MathLab } from './labs/MathLab';
import { SortLab } from './labs/SortLab';
import { TracingLab } from './labs/TracingLab';
import { DensityLab } from './labs/DensityLab';
import { PlantLab } from './labs/PlantLab';
import { PageHeader } from './PageHeader';

export interface LabOutcome {
  observations: Record<string, unknown>;
  success: boolean;
}

export default function LabPage() {
  const { id } = useParams();
  const labId = Number(id);
  const lab = useApi(() => studentApi.lab(labId), [labId]);
  const { L } = useI18n();
  return (
    <DataView state={lab}>
      {(l) => (
        <div>
          <PageHeader icon="🧪" title={L(l, 'title')} subtitle={L(l, 'description')} back="/app/labs" />
          <LabWorkbench lab={l} />
        </div>
      )}
    </DataView>
  );
}

function LabWorkbench({ lab }: { lab: Lab }) {
  const { t, L } = useI18n();
  const experiments = lab.experiments ?? [];
  const [active, setActive] = useState(0);
  const [outcome, setOutcome] = useState<LabOutcome | null>(null);
  const [conclusion, setConclusion] = useState('');
  const [reward, setReward] = useState<Reward | 'queued' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const exp: Experiment | undefined = experiments[active];

  const save = async () => {
    if (!exp || !outcome) return;
    setBusy(true);
    setError(null);
    try {
      const r = await studentApi.labResult(lab.id, { experiment_id: exp.id, observations: outcome.observations, conclusion, success: outcome.success });
      setReward(isQueued(r) ? 'queued' : r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const switchTo = (k: number) => {
    setActive(k);
    setOutcome(null);
    setReward(null);
    setConclusion('');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <div className="mb-3 flex flex-wrap gap-2">
          {experiments.map((e, k) => (
            <button key={e.id} className={`btn !py-1.5 ${k === active ? 'btn-teal' : 'btn-ghost'}`} onClick={() => switchTo(k)}>
              {t('experiment')} {k + 1}: {L(e, 'title')}
            </button>
          ))}
        </div>
        <div className="card overflow-hidden p-4 sm:p-6" key={exp?.id}>
          {exp && lab.lab_type === 'circuit' && <CircuitLab experiment={exp} onOutcome={setOutcome} />}
          {exp && lab.lab_type === 'density' && <DensityLab experiment={exp} onOutcome={setOutcome} />}
          {exp && lab.lab_type === 'plant' && <PlantLab experiment={exp} onOutcome={setOutcome} />}
          {exp && lab.lab_type === 'book3d' && <BookLab experiment={exp} onOutcome={setOutcome} />}
          {exp && lab.lab_type === 'tracing' && <TracingLab experiment={exp} onOutcome={setOutcome} />}
          {exp && lab.lab_type === 'mathlab' && <MathLab experiment={exp} onOutcome={setOutcome} />}
          {exp && lab.lab_type === 'sort' && <SortLab experiment={exp} onOutcome={setOutcome} />}
        </div>
      </div>
      <aside className="card h-fit space-y-4 p-5">
        <div>
          <p className="text-xs font-semibold text-teal-glow">🎯 {t('goal')}</p>
          <p className="mt-1">{exp ? L(exp, 'goal') : ''}</p>
        </div>
        {outcome?.success && <p className="fade-up rounded-xl bg-teal/20 p-3 text-center font-bold text-teal-glow">✨ {t('success')}</p>}
        <label className="block text-sm font-semibold" htmlFor="conclusion">{t('conclusion')}</label>
        <textarea id="conclusion" className="input" rows={4} value={conclusion} onChange={(e) => setConclusion(e.target.value)} maxLength={2000} dir="auto" />
        <button className="btn btn-primary w-full" disabled={!outcome || busy || reward !== null} onClick={save}>{t('saveResult')}</button>
        {reward === 'queued' && <p className="text-sm text-orange">📡 {t('savedOffline')}</p>}
        {reward && reward !== 'queued' && (
          <div className="fade-up text-center">
            <p className="text-xl font-black text-orange">+{reward.points_earned} {t('points')}</p>
            {reward.new_achievements.map((a) => <p key={a.code}>{a.icon} {L(a, 'title')}</p>)}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </aside>
    </div>
  );
}
