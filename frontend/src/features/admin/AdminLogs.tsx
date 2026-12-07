import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { adminApi } from '../../services/endpoints';

export default function AdminLogs() {
  const { t, lang } = useI18n();
  const logs = useApi(() => adminApi.logs(), []);
  return (
    <div>
      <h1 className="mb-6 text-3xl font-black">{t('logs')}</h1>
      <DataView state={logs}>
        {(list) => (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                {list.map((l) => (
                  <tr key={l.id} className="border-b border-white/5">
                    <td className="p-3 whitespace-nowrap text-cream/60">{new Date(l.created_at).toLocaleString(lang)}</td>
                    <td className="p-3"><span className={`chip ${l.action === 'delete' ? '!bg-red-500/30' : l.action === 'create' ? '!bg-teal/30' : ''}`}>{l.action}</span></td>
                    <td className="p-3">{l.entity_type} #{l.entity_id ?? '—'}</td>
                    <td className="p-3 font-mono text-xs text-cream/60" dir="ltr">{JSON.stringify(l.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length === 0 && <p className="p-6 text-center text-cream/60">{t('empty')}</p>}
          </div>
        )}
      </DataView>
    </div>
  );
}
