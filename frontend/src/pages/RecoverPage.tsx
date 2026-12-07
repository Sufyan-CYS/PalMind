import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { FullscreenToggle, LanguageToggle } from '../components/ui/Controls';
import { Logo } from '../components/ui/Logo';
import { useI18n } from '../i18n/I18nContext';
import { ApiError } from '../services/api';
import { recoveryApi } from '../services/endpoints';

/** «نسيت كلمة السر؟»: username + one recovery code + a new password. Works offline. */
export default function RecoverPage() {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) return setError(ar ? 'كلمة السر لازم تكون 10 أحرف أو أكثر.' : 'The password needs at least 10 characters.');
    if (password !== repeat) return setError(ar ? 'كلمتا السر مش متطابقتين.' : 'The passwords do not match.');
    setBusy(true);
    try {
      const r = await recoveryApi.recover({ username: username.trim(), code: code.trim(), new_password: password });
      setLeft(r.codes_left);
    } catch (err) {
      setError(err instanceof ApiError ? (err.isOffline ? (ar ? 'المنصّة مش متصلة.' : 'PalMind is not reachable.') : err.message) : String(err));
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
          <div className="flex justify-center"><Logo size={56} withText={false} /></div>
          <h1 className="mt-3 text-center text-xl font-black">🔑 {ar ? 'نسيت كلمة السر؟' : 'Forgot your password?'}</h1>

          {left !== null ? (
            <div className="mt-6 space-y-4 text-center" role="status">
              <p className="text-teal-glow">✓ {ar ? 'تغيّرت كلمة السر. ادخل فيها هلأ.' : 'Your password was changed. You can log in now.'}</p>
              <p className="text-sm text-cream/70">
                {ar ? `ضلّ معك ${left} من رموز الاسترجاع.` : `You have ${left} recovery codes left.`}
                {left <= 2 && (ar ? ' اعمل رموز جديدة من الإعدادات.' : ' Make new ones in Settings.')}
              </p>
              <Link to="/admin/login" className="btn btn-primary">{ar ? 'دخول الإدارة' : 'Admin login'}</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <p className="text-sm text-cream/70">
                {ar ? 'اكتب اسم المستخدم وواحد من رموز الاسترجاع اللي حفظتها لما عملت الحساب، واختار كلمة سر جديدة.'
                  : 'Enter your username and one of the recovery codes you saved when the account was made, then choose a new password.'}
              </p>
              <div>
                <label htmlFor="rec-user" className="mb-1 block text-sm">{ar ? 'اسم المستخدم' : 'Username'}</label>
                <input id="rec-user" className="input" dir="ltr" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="rec-code" className="mb-1 block text-sm">{ar ? 'رمز الاسترجاع' : 'Recovery code'}</label>
                <input id="rec-code" className="input font-mono tracking-widest" dir="ltr" placeholder="K7QM-3XPD" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required minLength={8} />
              </div>
              <div>
                <label htmlFor="rec-pass" className="mb-1 block text-sm">{ar ? 'كلمة السر الجديدة (10 أحرف أو أكثر)' : 'New password (10+ characters)'}</label>
                <input id="rec-pass" className="input" dir="ltr" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="rec-repeat" className="mb-1 block text-sm">{ar ? 'أعد كلمة السر' : 'Repeat the password'}</label>
                <input id="rec-repeat" className="input" dir="ltr" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
              </div>
              {error && <p role="alert" className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
              <button className="btn btn-primary w-full" disabled={busy}>{busy ? '…' : ar ? 'غيّر كلمة السر' : 'Change password'}</button>
              <p className="text-xs text-cream/55">
                {ar ? 'ما معك رموز؟ على جهاز المدرسة: قائمة ابدأ ← PalMind ← «إعادة تعيين كلمة سر المعلّم».'
                  : 'No codes? On the school computer: Start menu → PalMind → “Reset the teacher password”.'}
              </p>
              <p className="text-center text-sm"><Link to="/admin/login" className="text-teal-glow underline">{ar ? 'رجوع لتسجيل الدخول' : 'Back to login'}</Link></p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
