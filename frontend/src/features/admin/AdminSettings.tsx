import { useState } from 'react';
import { RecoveryCodes } from '../../components/admin/RecoveryCodes';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { adminApi, recoveryApi } from '../../services/endpoints';
import type { Setting } from '../../services/types';

export default function AdminSettings() {
  const { t } = useI18n();
  const settings = useApi(() => adminApi.settings(), []);
  const feedback = useApi(() => adminApi.feedback(), []);
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-black">{t('settings')}</h1>
      <RecoveryCodesSection />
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

/** «نسيت كلمة السر؟» codes for this admin: how many are left, and make new ones (current password needed). */
function RecoveryCodesSection() {
  const { lang } = useI18n();
  const { user } = useAuth();
  const ar = lang === 'ar';
  const status = useApi(() => recoveryApi.status(), []);
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = status.data?.remaining;

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      setCodes((await recoveryApi.create(password)).codes);
      setPassword('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-3 p-5" aria-labelledby="recovery-title">
      <h2 id="recovery-title" className="text-xl font-bold">🔑 {ar ? 'رموز «نسيت كلمة السر؟»' : '“Forgot password?” codes'}</h2>
      {codes ? (
        <RecoveryCodes codes={codes} username={user?.username ?? ''} ar={ar} onDone={() => { setCodes(null); status.reload(); }} />
      ) : (
        <>
          <p className="text-sm text-cream/70">
            {ar ? 'إذا نسيت كلمة السر، بتغيّرها من صفحة الدخول برمز من هالرموز، بدون إنترنت. الرموز الجديدة بتلغي القديمة.'
              : 'If you forget your password, you change it from the login page with one of these codes, offline. New codes cancel the old ones.'}
          </p>
          {left !== undefined && (
            <p className={`text-sm ${left <= 2 ? 'text-orange' : 'text-teal-glow'}`} role="status">
              {left === 0
                ? (ar ? '⚠️ ما عندك رموز استرجاع. اعمل رموز هلأ.' : '⚠️ You have no recovery codes. Make some now.')
                : (ar ? `✓ عندك ${left} رموز غير مستعملة.` : `✓ You have ${left} unused codes.`)}
            </p>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="rc-pass" className="mb-1 block text-sm">{ar ? 'كلمة السر الحالية' : 'Current password'}</label>
              <input id="rc-pass" className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button type="button" className="btn btn-primary" disabled={busy || !password} onClick={make}>
              {ar ? 'اعمل رموز جديدة' : 'Make new codes'}
            </button>
          </div>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        </>
      )}
    </section>
  );
}
