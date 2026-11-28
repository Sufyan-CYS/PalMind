import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { CityView } from '../components/city/CityView';
import { GuideCoach } from '../components/guide/GuideCoach';
import { voiceLine, type LineKey } from '../components/guide/voiceLines';
import { useCityLabels } from '../components/city/useCityLabels';
import { FullscreenToggle, LanguageToggle, VoiceToggle } from '../components/ui/Controls';
import { Logo } from '../components/ui/Logo';
import { ErrorState, Spinner } from '../components/ui/States';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { useI18n } from '../i18n/I18nContext';
import { ApiError } from '../services/api';
import { authApi } from '../services/endpoints';

/**
 * Avatar Authentication: username -> pick your avatar -> tap your secret symbol sequence.
 * The server checks all three against the hashed secret stored in `avatar_authentication`.
 */
export default function StudentLoginPage() {
  const { t, L, lang } = useI18n();
  const [guideOn, setGuideOn] = useState(true);
  const { labels, gradeLabel, gameLabel } = useCityLabels();
  const { studentLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const options = useApi(() => authApi.options(), []);
  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [avatarId, setAvatarId] = useState<number | null>(null);
  const [symbols, setSymbols] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'error' | 'success'>('idle');
  const guideKey: LineKey = status === 'success' ? 'loginSuccess' : status === 'error' ? 'loginError'
    : step === 0 ? 'loginUser' : step === 1 ? 'loginAvatar' : 'loginSymbols';
  const guideTarget = status !== 'idle' ? undefined : step === 0 ? '#username' : step === 1 ? '[data-guide="avatars"]' : '[data-guide="symbols"]';

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!avatarId || symbols.length < 3) return;
    setBusy(true);
    setError(null);
    try {
      await studentLogin(username.trim().toLowerCase(), avatarId, symbols);
      setStatus('success');
      await new Promise((r) => window.setTimeout(r, 900)); // let the guide say hello
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith('/app') ? from : '/app', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? (err.isOffline ? t('offline') : err.message) : String(err));
      setSymbols([]);
      setStatus('error');
    } finally {
      setBusy(false);
    }
  };

  const symbolEmoji = (code: string) => options.data?.symbols.find((s) => s.code === code)?.emoji ?? '?';

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="absolute inset-0 opacity-60">
        <CityView labels={labels} gradeLabel={gradeLabel} gameLabel={gameLabel} focus="hub" zoom={1.25} />
      </div>
      <div className="absolute inset-0 bg-navy-night/55" />
      <header className="relative z-10 flex items-center justify-between p-4">
        <Link to="/"><Logo size={34} /></Link>
        <div className="flex gap-2">
          <VoiceToggle />
          <FullscreenToggle />
          <LanguageToggle />
        </div>
      </header>

      {guideOn && options.data && (
        <GuideCoach target={guideTarget} text={voiceLine(guideKey, lang)} speakKey={`${guideKey}-${step}`} onClose={() => setGuideOn(false)} />
      )}
      <main className="relative z-10 flex justify-center px-4 pb-10">
        <div className="card fade-up w-full max-w-xl p-6 sm:p-8">
          <h1 className="mb-1 text-center text-2xl font-black">{t('loginTitle')}</h1>
          <div className="mb-6 flex justify-center gap-2" aria-hidden>
            {[0, 1, 2].map((k) => (
              <span key={k} className={`h-1.5 w-10 rounded-full transition ${k <= step ? 'bg-orange' : 'bg-white/15'}`} />
            ))}
          </div>

          {options.loading && <Spinner />}
          {options.error && <ErrorState error={options.error} onRetry={options.reload} />}

          {options.data && (
            <form onSubmit={submit}>
              {step === 0 && (
                <div className="fade-up space-y-3">
                  <label htmlFor="username" className="block font-semibold">{t('username')}</label>
                  <input
                    id="username"
                    className="input text-center text-lg"
                    dir="ltr"
                    autoComplete="username"
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="sara.k"
                  />
                  <p className="text-sm text-cream/60">{t('usernameHint')}</p>
                  <button type="button" className="btn btn-primary w-full" disabled={username.trim().length < 2} onClick={() => setStep(1)}>
                    {t('next')}
                  </button>
                </div>
              )}

              {step === 1 && (
                <div className="fade-up">
                  <h2 className="mb-3 font-semibold">{t('chooseAvatar')}</h2>
                  <div data-guide="avatars" className="grid grid-cols-3 gap-3 sm:grid-cols-4" role="radiogroup" aria-label={t('chooseAvatar')}>
                    {options.data.avatars.map((a) => (
                      <button
                        type="button"
                        key={a.id}
                        role="radio"
                        aria-checked={avatarId === a.id}
                        aria-label={L(a, 'name')}
                        onClick={() => setAvatarId(a.id)}
                        className={`flex flex-col items-center gap-1 rounded-2xl border p-3 transition hover:-translate-y-1 ${
                          avatarId === a.id ? 'scale-105 border-orange bg-orange/15 shadow-lg shadow-orange/20' : 'border-white/10 bg-white/5'
                        }`}
                      >
                        <span className="text-4xl" style={{ filter: `drop-shadow(0 4px 10px ${a.color}66)` }}>{a.emoji}</span>
                        <span className="text-[11px] text-cream/80">{L(a, 'name')}</span>
                      </button>
                    ))}
                  </div>
                  <div className="mt-5 flex gap-2">
                    <button type="button" className="btn btn-ghost" onClick={() => setStep(0)}>{t('back')}</button>
                    <button type="button" className="btn btn-primary flex-1" disabled={!avatarId} onClick={() => setStep(2)}>{t('next')}</button>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="fade-up">
                  <h2 className="font-semibold">{t('chooseSymbols')}</h2>
                  <p className="mb-3 text-sm text-cream/60">{t('symbolsHint')}</p>
                  <div className="mb-4 flex min-h-16 items-center justify-center gap-3 rounded-2xl border border-dashed border-white/20 bg-navy-deep/60 p-3" aria-live="polite" data-testid="chosen-symbols">
                    {[0, 1, 2, 3].map((k) => (
                      <span key={k} className={`flex h-12 w-12 items-center justify-center rounded-xl text-2xl transition ${symbols[k] ? 'scale-100 bg-teal/30' : 'bg-white/5'} ${k === 3 ? 'opacity-60' : ''}`}>
                        {symbols[k] ? symbolEmoji(symbols[k]) : '•'}
                      </span>
                    ))}
                  </div>
                  <div data-guide="symbols" className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                    {options.data.symbols.map((s) => (
                      <button
                        type="button"
                        key={s.code}
                        aria-label={s.code}
                        disabled={symbols.length >= 4}
                        onClick={() => {
                          setStatus('idle');
                          setSymbols((prev) => [...prev, s.code]);
                        }}
                        className="rounded-xl border border-white/10 bg-white/5 p-2 text-3xl transition hover:scale-110 hover:bg-white/10 active:scale-95 disabled:opacity-40"
                      >
                        {s.emoji}
                      </button>
                    ))}
                  </div>
                  {error && <p role="alert" className="mt-4 rounded-xl bg-red-500/15 p-3 text-center text-sm text-red-200">{t('loginFailed')}: {error}</p>}
                  <div className="mt-5 flex gap-2">
                    <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>{t('back')}</button>
                    <button type="button" className="btn btn-ghost" onClick={() => setSymbols([])}>{t('clear')}</button>
                    <button type="submit" className="btn btn-primary flex-1" disabled={symbols.length < 3 || busy}>
                      {busy ? '…' : t('enter')}
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
