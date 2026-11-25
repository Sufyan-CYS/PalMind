import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Stars } from '../../components/ui/Controls';
import { DataView, Spinner } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { studentApi } from '../../services/endpoints';
import type { Messages } from '../../i18n/messages';
import { PageHeader } from './PageHeader';
import { QuizRunner } from './QuizRunner';
import { NotebookCheck } from './support/NotebookCheck';
import { SceneVideo } from './SceneVideo';

const KIND_STYLE: Record<string, { icon: string; cls: string; label: keyof Messages | null }> = {
  text: { icon: '📖', cls: 'border-white/10 bg-white/5', label: null },
  tip: { icon: '💡', cls: 'border-orange/40 bg-orange/10', label: 'tip' },
  example: { icon: '🧩', cls: 'border-indigo/50 bg-indigo/15', label: 'example' },
};

export default function LessonPage() {
  const { id } = useParams();
  const lessonId = Number(id);
  const { t, L } = useI18n();
  const lesson = useApi(() => studentApi.lesson(lessonId), [lessonId]);
  const activities = useApi(() => studentApi.activities(lessonId), [lessonId]);
  const games = useApi(() => studentApi.games(), []);

  return (
    <DataView state={lesson}>
      {(l) => (
        <div className="space-y-8">
          <PageHeader icon={l.subject.icon} title={L(l, 'title')} subtitle={`${L(l.subject, 'name')} · ${L(l, 'summary')}`} back={`/app/subjects/${l.subject_id}`} />

          {l.videos.length > 0 && (
            <section className="fade-up">
              <h2 className="mb-3 text-lg font-bold">🎬 {t('video')}</h2>
              <SceneVideo video={l.videos[0]} />
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-bold">📘 {t('content')}</h2>
            {l.contents.map((c, k) => {
              const st = KIND_STYLE[c.kind] ?? KIND_STYLE.text;
              return (
                <div key={c.id} className={`fade-up rounded-2xl border p-5 leading-loose ${st.cls}`} style={{ animationDelay: `${k * 0.08}s` }}>
                  {st.label && <p className="mb-1 text-xs font-bold text-orange">{st.icon} {t(st.label)}</p>}
                  <p dir="auto">{L(c, 'body')}</p>
                </div>
              );
            })}
          </section>

          <section className="card p-6">
            <h2 className="mb-4 text-lg font-bold">✍️ {t('practice')}</h2>
            {activities.loading && <Spinner />}
            {activities.data?.map((a) => (
              <QuizRunner key={a.id} activity={a} />
            ))}
            <NotebookCheck task={`${l.title_ar}: ${l.summary_ar}`} />
          </section>

          {games.data && games.data.filter((g) => g.subject_id === l.subject_id).length > 0 && (
            <section>
              <h2 className="mb-3 text-lg font-bold">🎮 {t('games')}</h2>
              <div className="flex flex-wrap gap-3">
                {games.data.filter((g) => g.subject_id === l.subject_id).map((g) => (
                  <Link key={g.id} to={`/app/games/${g.id}`} className="btn btn-ghost">{L(g, 'title')}</Link>
                ))}
              </div>
            </section>
          )}

          <FeedbackBox lessonId={l.id} />
        </div>
      )}
    </DataView>
  );
}

function FeedbackBox({ lessonId }: { lessonId: number }) {
  const { t } = useI18n();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  if (state === 'sent') return <p className="card p-5 text-center text-teal-glow">💚 {t('thanksFeedback')}</p>;
  return (
    <section className="card p-5">
      <h2 className="mb-2 font-bold">{t('rateLesson')}</h2>
      <Stars value={rating} onChange={setRating} />
      <textarea className="input mt-3" rows={2} placeholder={t('comment')} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} />
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
      <button
        className="btn btn-teal mt-3"
        disabled={!rating || state === 'sending'}
        onClick={async () => {
          setState('sending');
          setError(null);
          try {
            await studentApi.feedback({ lesson_id: lessonId, rating, comment });
            setState('sent');
          } catch (err) {
            setError(err instanceof ApiError ? (err.isOffline ? t('offline') : err.message) : String(err));
            setState('idle');
          }
        }}
      >
        {t('send')}
      </button>
    </section>
  );
}
