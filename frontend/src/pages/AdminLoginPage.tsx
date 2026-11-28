import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { FullscreenToggle, LanguageToggle } from '../components/ui/Controls';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { ApiError } from '../services/api';
import { setupApi } from '../services/endpoints';

export default function AdminLoginPage() {
  const { t, lang } = useI18n();
  const { adminLogin } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // a brand-new install has no admin yet: send the teacher to the first-run setup
  useEffect(() => {
    setupApi.status().then(({ data }) => { if (data.needs_admin) navigate('/setup', { replace: true }); }).catch(() => undefined);
  }, [navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await adminLogin(username, password);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? (err.isOffline ? t('offline') : err.message) : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_at_top,#163847,#091a22)]">
      <header className="flex items-center justify-between p-4">
        <Link to="/"><Logo size={34} /></Link>
        <div className="flex items-center gap-2">
          <FullscreenToggle />
          <LanguageToggle />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4">
        <form onSubmit={submit} className="card fade-up w-full max-w-sm space-y-4 p-8">
          <div className="flex justify-center"><Logo size={64} withText={false} /></div>
          <h1 className="text-center text-xl font-black">{t('adminLogin')}</h1>
          <div>
            <label htmlFor="admin-user" className="mb-1 block text-sm">{t('username')}</label>
            <input id="admin-user" className="input" dir="ltr" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="admin-pass" className="mb-1 block text-sm">{t('password')}</label>
            <input id="admin-pass" className="input" dir="ltr" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <p role="alert" className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? '…' : t('enter')}</button>
          <p className="text-center text-sm">
            <Link to="/admin/recover" className="text-teal-glow underline">🔑 {lang === 'ar' ? 'نسيت كلمة السر؟' : 'Forgot your password?'}</Link>
          </p>
        </form>
      </main>
    </div>
  );
}
