import { useState } from 'react';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { adminApi } from '../../services/endpoints';
import type { Setting } from '../../services/types';

export default function AdminSettings() {
  const { t } = useI18n();
  const settings = useApi(() => adminApi.settings(), []);
  const feedback = useApi(() => adminApi.feedback(), []);
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-black">{t('settings')}</h1>
      <DataView state={settings}>{(list) => <div className="space-y-3">{list.map((s) => <SettingRow key={s.key} s={s} />)}</div>}</DataView>
      <section>
        <h2 className="mb-3 text-xl font-bold">{t('feedback')}</h2>
        <DataView state={feedback}>
          {(list) => (
            <ul className="space-y-2">
              {list.map((f) => (
                <li key={String(f.id)} className="card p-3 text-sm">
                  <span className="text-orange">{'★'.repeat(Number(f.rating))}</span> {String(f.student)} {f.lesson ? `· ${String(f.lesson)}` : ''}
                  {f.comment ? <p className="text-cream/70">{String(f.comment)}</p> : null}
                </li>
              ))}
              {list.length === 0 && <p className="text-cream/60">{t('empty')}</p>}
            </ul>
          )}
        </DataView>
      </section>
    </div>
  );
}

function SettingRow({ s }: { s: Setting }) {
  const { t } = useI18n();
  const [value, setValue] = useState(s.value);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="card flex flex-wrap items-center gap-3 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await adminApi.saveSetting(s.key, value);
          setMsg(`✓ ${t('saved')}`);
        } catch (err) {
          setMsg(err instanceof ApiError ? err.message : String(err));
        }
      }}
    >
      <div className="min-w-48 flex-1">
        <p className="font-mono text-sm text-orange" dir="ltr">{s.key}</p>
        <p className="text-xs text-cream/60">{s.description}</p>
      </div>
      <input className="input !w-64" value={value} onChange={(e) => setValue(e.target.value)} dir="auto" aria-label={s.key} />
      <button className="btn btn-teal !py-2">{t('save')}</button>
      {msg && <span className="text-xs text-cream/70">{msg}</span>}
    </form>
  );
}
