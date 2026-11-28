import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ConnectionBadge, FullscreenToggle, LanguageToggle, PowerToggle, VoiceToggle } from '../components/ui/Controls';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../context/AuthContext';
import { useDeviceReport } from '../hooks/useDeviceReport';
import { useI18n } from '../i18n/I18nContext';
import type { Messages } from '../i18n/messages';

const NAV: { to: string; key: keyof Messages; icon: string; end?: boolean }[] = [
  { to: '/app', key: 'home', icon: '🏙️', end: true },
  { to: '/app/path', key: 'myPath', icon: '🧭' },
  { to: '/app/games', key: 'games', icon: '🎮' },
  { to: '/app/labs', key: 'labs', icon: '🧪' },
  { to: '/app/books', key: 'books', icon: '📚' },
  { to: '/app/stories', key: 'stories', icon: '📖' },
  { to: '/app/recite', key: 'recite', icon: '🎙️' },
  { to: '/app/mentor', key: 'mentor', icon: '🤖' },
  { to: '/app/passport', key: 'passport', icon: '🛂' },
];

export default function StudentLayout() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isCity = pathname === '/app';
  useDeviceReport(user?.role === 'student');

  return (
    <div className="flex min-h-screen flex-col">
      <header className={`z-30 flex items-center gap-3 px-3 py-2 sm:px-6 ${isCity ? 'absolute inset-x-0 top-0' : 'sticky top-0 border-b border-white/10 bg-navy-night/85 backdrop-blur'}`}>
        <NavLink to="/app" aria-label="PalMind"><Logo size={30} /></NavLink>
        <nav className="mx-auto hidden gap-1 xl:flex">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => `rounded-full px-3 py-1.5 text-sm transition ${isActive ? 'bg-cream text-navy font-bold' : 'text-cream/80 hover:bg-white/10'}`}
            >
              <span className="me-1">{n.icon}</span>
              {t(n.key)}
            </NavLink>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-2 xl:ms-0">
          <ConnectionBadge />
          <VoiceToggle />
          <PowerToggle />
          <FullscreenToggle />
          <LanguageToggle />
          <span className="hidden items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-sm sm:flex" title={user?.display_name}>
            <span className="text-xl">{user?.avatar?.emoji}</span>
            <span className="max-w-28 truncate">{user?.display_name}</span>
          </span>
          <button
            className="btn btn-ghost !px-3 !py-1.5 text-xs"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            {t('logout')}
          </button>
        </div>
      </header>

      <main className={isCity ? 'flex-1' : 'mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6'}>
        <Outlet />
      </main>

      {/* mobile dock */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-white/10 bg-navy-night/90 py-1.5 backdrop-blur xl:hidden">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex flex-col items-center px-1 text-[10px] ${isActive ? 'text-orange' : 'text-cream/70'}`}>
            <span className="text-lg">{n.icon}</span>
            <span className="max-w-16 truncate">{t(n.key)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
