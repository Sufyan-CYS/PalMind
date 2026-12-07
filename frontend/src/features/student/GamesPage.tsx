import { Link } from 'react-router';
import { DataView, SkeletonGrid } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import { PageHeader } from './PageHeader';

const ICON: Record<string, string> = { quick_math: '⚡', memory: '🧠', word_order: '🔤', constellation: '🌌', phonics: '👂' };

export default function GamesPage() {
  const { t, L } = useI18n();
  const games = useApi(() => studentApi.games(), []);
  const subjects = useApi(() => studentApi.subjects(), []);
  return (
    <div>
      <PageHeader icon="🎮" title={t('games')} back="/app" />
      <DataView state={games} skeleton={<SkeletonGrid />}>
        {(list) => (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((g, k) => {
              const subject = subjects.data?.find((s) => s.id === g.subject_id);
              return (
                <Link key={g.id} to={`/app/games/${g.id}`} className="card fade-up group relative overflow-hidden p-6 transition hover:-translate-y-1 hover:border-orange/60" style={{ animationDelay: `${k * 0.06}s` }}>
                  <div className="absolute -end-6 -top-6 text-8xl opacity-10 transition group-hover:scale-125 group-hover:opacity-20">{ICON[g.game_type]}</div>
                  <p className="text-4xl">{ICON[g.game_type]}</p>
                  <p className="mt-3 text-lg font-bold">{L(g, 'title')}</p>
                  <p className="text-sm text-cream/60">{subject ? `${subject.icon} ${L(subject, 'name')}` : ''}</p>
                  <span className="chip mt-3 !bg-orange/20 text-orange">+{g.points} {t('points')}</span>
                </Link>
              );
            })}
          </div>
        )}
      </DataView>
    </div>
  );
}
