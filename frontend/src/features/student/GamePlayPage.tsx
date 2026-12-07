import { useState } from 'react';
import { useParams } from 'react-router';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError, isQueued } from '../../services/api';
import { studentApi } from '../../services/endpoints';
import type { Reward } from '../../services/types';
import { ConstellationGame } from './games/ConstellationGame';
import { MemoryGame } from './games/MemoryGame';
import { PhonicsGame } from './games/PhonicsGame';
import { QuickMathGame } from './games/QuickMathGame';
import { WordOrderGame } from './games/WordOrderGame';
import { PageHeader } from './PageHeader';

export interface GameFinish {
  score: number;
  max: number;
  seconds: number;
}

export default function GamePlayPage() {
  const { id } = useParams();
  const gameId = Number(id);
  const { t, L } = useI18n();
  const game = useApi(() => studentApi.game(gameId), [gameId]);
  const [reward, setReward] = useState<Reward | 'queued' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  const finish = async (f: GameFinish) => {
    setError(null);
    try {
      const r = await studentApi.gameResult(gameId, { score: f.score, max_score: Math.max(f.max, 1), duration_sec: Math.round(f.seconds) });
      setReward(isQueued(r) ? 'queued' : r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    }
  };

  return (
    <DataView state={game}>
      {(g) => (
        <div>
          <PageHeader icon="🎮" title={L(g, 'title')} back="/app/games" />
          {g.game_type === 'constellation' ? (
            <ConstellationGame key={round} config={g.config} onFinish={finish} />
          ) : (
            <div className="card p-4 sm:p-8" key={round}>
              {g.game_type === 'quick_math' && <QuickMathGame config={g.config} onFinish={finish} />}
              {g.game_type === 'phonics' && <PhonicsGame config={g.config} onFinish={finish} />}
              {g.game_type === 'memory' && <MemoryGame config={g.config} onFinish={finish} />}
              {g.game_type === 'word_order' && <WordOrderGame config={g.config} onFinish={finish} />}
            </div>
          )}
          {reward && (
            <div className="card fade-up mt-4 p-5 text-center" role="status">
              {reward === 'queued' ? (
                <p className="text-orange">📡 {t('savedOffline')}</p>
              ) : (
                <>
                  <p className="text-2xl font-black text-orange">+{reward.points_earned} {t('points')}</p>
                  {reward.new_achievements.map((a) => (
                    <p key={a.code} className="mt-2">{a.icon} {t('newAchievement')}: {L(a, 'title')}</p>
                  ))}
                </>
              )}
              <button className="btn btn-teal mt-4" onClick={() => { setReward(null); setRound((r) => r + 1); }}>↺ {t('replay')}</button>
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-red-300">{error}</p>}
        </div>
      )}
    </DataView>
  );
}
