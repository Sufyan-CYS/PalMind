import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { RecoveryCodes } from '../components/admin/RecoveryCodes';
import { FullscreenToggle, LanguageToggle } from '../components/ui/Controls';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { ApiError } from '../services/api';
import { setupApi } from '../services/endpoints';

/** First run on a new computer: create the first admin (teacher) account. */
export default function SetupPage() {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const { adminLogin } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<'loading' | 'ready' | 'done' | 'remote'>('loading');
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [demo, setDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  useEffect(() => {
    setupApi.status()
      .then(({ data }) => setState(!data.needs_admin ? 'done' : data.allowed_here ? 'ready' : 'remote'))
      .catch(() => setState('done'));
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) return setError(ar ? 'كلمة السر لازم تكون 10 أحرف أو أكثر.' : 'The password needs at least 10 characters.');
    if (password !== repeat) return setError(ar ? 'كلمتا السر مش متطابقتين.' : 'The passwords do not match.');
    setBusy(true);
    try {
      const made = await setupApi.createAdmin({ username: username.trim(), display_name: name.trim(), password, demo_student: demo });
      await adminLogin(username.trim(), password);
      setCodes(made.recovery_codes);  // shown once, then on to the dashboard
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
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
      <main className="flex flex-1 items-center justify-center px-4 py-6">
        <div className="card fade-up w-full max-w-md p-8">
          <div className="flex justify-center"><Logo size={64} withText={false} /></div>
          <h1 className="mt-3 text-center text-xl font-black">{ar ? 'أهلًا بـ PalMind! خلّينا نجهّز المدرسة' : 'Welcome to PalMind! Let’s set up your school'}</h1>

          {state === 'loading' && <p className="mt-6 text-center text-cream/70">…</p>}

          {codes && (
            <div className="mt-6">
              <p className="mb-3 text-center text-teal-glow">✓ {ar ? 'انعمل الحساب. خطوة أخيرة:' : 'Account created. One last step:'}</p>
              <RecoveryCodes codes={codes} username={username.trim().toLowerCase()} ar={ar}
                onDone={() => navigate('/admin', { replace: true })} doneLabel={ar ? 'ادخل للوحة التحكم' : 'Go to the dashboard'} />
            </div>
          )}

          {!codes && state === 'done' && (
            <div className="mt-6 space-y-4 text-center">
              <p className="text-cream/80">{ar ? 'المنصّة جاهزة وفيها حساب إدارة.' : 'PalMind is ready and already has an admin account.'}</p>
              <Link to="/admin/login" className="btn btn-primary">{ar ? 'دخول الإدارة' : 'Admin login'}</Link>
            </div>
          )}

          {state === 'remote' && (
            <p role="note" className="mt-6 rounded-xl bg-orange/15 p-4 text-center text-sm text-orange">
              {ar ? 'أنشئ حساب الإدارة الأول من نفس الجهاز اللي شغّال عليه PalMind.' : 'Create the first admin account on the computer that runs PalMind.'}
            </p>
          )}

          {!codes && state === 'ready' && (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <p className="text-sm text-cream/70">
                {ar ? 'هاد أول تشغيل على هالجهاز. أنشئ حساب المعلّم/الإدارة، ومنه بتضيف الطلاب.' : 'This is the first run on this computer. Create the teacher/admin account; you add students from there.'}
              </p>
              <div>
                <label htmlFor="setup-name" className="mb-1 block text-sm">{ar ? 'اسمك (بيظهر بالمنصّة)' : 'Your name (shown in the app)'}</label>
                <input id="setup-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
              </div>
              <div>
                <label htmlFor="setup-user" className="mb-1 block text-sm">{ar ? 'اسم المستخدم (إنجليزي)' : 'Username'}</label>
                <input id="setup-user" className="input" dir="ltr" autoComplete="username" pattern="[A-Za-z0-9._-]{3,40}" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="setup-pass" className="mb-1 block text-sm">{ar ? 'كلمة السر (10 أحرف أو أكثر)' : 'Password (10+ characters)'}</label>
                <input id="setup-pass" className="input" dir="ltr" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="setup-repeat" className="mb-1 block text-sm">{ar ? 'أعد كلمة السر' : 'Repeat the password'}</label>
                <input id="setup-repeat" className="input" dir="ltr" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
                {ar ? 'أضف طالبًا تجريبيًا للتجربة (🦉 ☀️ 🫒 📘)' : 'Add a demo student to try it (🦉 ☀️ 🫒 📘)'}
              </label>
              {error && <p role="alert" className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
              <button className="btn btn-primary w-full" disabled={busy}>{busy ? '…' : ar ? 'أنشئ الحساب وابدأ' : 'Create and start'}</button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
