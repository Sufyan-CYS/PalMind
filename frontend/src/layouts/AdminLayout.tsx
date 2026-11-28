import { NavLink, Outlet, useNavigate } from 'react-router';
import { ConnectionBadge, FullscreenToggle, LanguageToggle } from '../components/ui/Controls';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import type { Messages } from '../i18n/messages';

const NAV: { to: string; key: keyof Messages; icon: string; end?: boolean }[] = [
  { to: '/admin', key: 'dashboard', icon: '📊', end: true },
  { to: '/admin/students', key: 'students', icon: '🧑‍🎓' },
  { to: '/admin/class', key: 'classView', icon: '🗺️' },
  { to: '/admin/content', key: 'contentMgmt', icon: '📚' },
  { to: '/admin/stories', key: 'storiesMgmt', icon: '📖' },
  { to: '/admin/tools', key: 'toolsMgmt', icon: '🧰' },
  { to: '/admin/guide', key: 'careGuide', icon: '💛' },
  { to: '/admin/help', key: 'teacherHelp', icon: '📘' },
  { to: '/admin/logs', key: 'logs', icon: '📜' },
  { to: '/admin/settings', key: 'settings', icon: '⚙️' },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="no-print border-white/10 bg-navy md:w-60 md:border-e">
        <div className="flex items-center justify-between p-4 md:block">
          <Logo size={34} />
          <div className="flex gap-2 md:mt-4">
            <ConnectionBadge />
            <FullscreenToggle />
            <LanguageToggle />
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:px-3">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) => `flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm transition ${isActive ? 'bg-teal text-cream font-bold' : 'text-cream/80 hover:bg-white/10'}`}
            >
              <span>{n.icon}</span>
              {t(n.key)}
            </NavLink>
          ))}
        </nav>
        <div className="hidden p-4 text-sm text-cream/60 md:block">
          <p className="truncate">{user?.display_name}</p>
          <button
            className="btn btn-ghost mt-2 w-full !py-1.5 text-xs"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            {t('logout')}
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-x-hidden p-4 sm:p-8">
        <Outlet />
      </main>
    </div>
  );
}
