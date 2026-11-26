import { useEffect, useRef, useState } from 'react';
import { supportLine } from '../../components/guide/voiceLines';
import { MicButton } from '../../components/ui/MicButton';
import { useVoice } from '../../context/VoiceContext';
import { matchOption } from '../../services/voiceMatch';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError, isQueued } from '../../services/api';
import { studentApi } from '../../services/endpoints';
import type { Activity, AssessmentResult } from '../../services/types';

type Phase = 'intro' | 'running' | 'sending' | 'done' | 'queued';

/** Asks the local AI (or the teacher's note as a fallback) why the right answer is right. */
function ExplainButton({ questionId }: { questionId: number }) {
  const { t, lang } = useI18n();
  const { speakOnPress, speak } = useVoice();
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [text, setText] = useState('');
  const [engine, setEngine] = useState<'llm' | 'rules'>('rules');
  if (state === 'done') {
    return (
      <p className="fade-up mt-2 rounded-lg bg-indigo/20 p-2 leading-relaxed" dir="auto">
        🤖 {text}
        {engine === 'llm' && <span className="chip ms-2 !text-[10px]">{t('localAi')}</span>}
      </p>
    );
  }
  return (
    <button
      className="btn btn-ghost mt-2 !px-3 !py-1 text-xs"
      disabled={state === 'busy'}
      onClick={async () => {
        setState('busy');
        try {
          const r = await studentApi.explainMistake(questionId, lang);
          setText(r.text);
          setEngine(r.engine);
          setState('done');
          if (speakOnPress) speak(r.text);
        } catch (err) {
          setText(err instanceof ApiError ? (err.isOffline ? t('offline') : err.message) : String(err));
          setState('done');
        }
      }}
    >
      {state === 'busy' ? `⏳ ${t('aiWorking')}` : `🤖 ${t('explainMistake')}`}
    </button>
  );
}

/** Runs one interactive quiz. Grading happens on the server - the client never knows the answers. */
export function QuizRunner({ activity, onFinished }: { activity: Activity; onFinished?: (r: AssessmentResult) => void }) {
  const { t, L, lang } = useI18n();
  const [phase, setPhase] = useState<Phase>('intro');
  const [index, setIndex] = useState(0);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef<number>(Date.now());
  const times = useRef<Record<number, number>>({});
  const q = activity.questions[index];
  const { speakOnPress, speak } = useVoice();
  const [heard, setHeard] = useState<string | null>(null);

  // voice mode: read each new question and its options aloud
  useEffect(() => {
    if (phase !== 'running' || !speakOnPress || !q) return;
    speak(`${L(q, 'prompt')}. ${q.options.map((o, k) => `${k + 1}: ${L(o, '')}`).join('. ')}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, phase, speakOnPress]);

  const choose = (qid: number, opt: number) => {
    setChoices((c) => ({ ...c, [qid]: opt }));
    times.current[qid] = Date.now() - startedAt.current;
  };

  const submit = async () => {
    setPhase('sending');
    setError(null);
    try {
      const r = await studentApi.submitAssessment({
        activity_id: activity.id,
        answers: activity.questions.map((qq) => ({ question_id: qq.id, selected_index: choices[qq.id], time_ms: times.current[qq.id] ?? 0 })),
      });
      if (isQueued(r)) {
        setPhase('queued');
        return;
      }
      setResult(r);
      setPhase('done');
      // warm words about the effort, never just the mark
      if (speakOnPress) speak(supportLine(r.passed ? 'passed' : 'tryAgain', lang, Math.round(r.percent)));
      onFinished?.(r);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
      setPhase('running');
    }
  };

  const restart = () => {
    setChoices({});
    setIndex(0);
    setResult(null);
    startedAt.current = Date.now();
    setPhase('running');
  };

  if (phase === 'intro') {
    return (
      <div className="text-center">
        <p className="mb-2 text-cream/80">{L(activity, 'instructions')}</p>
        <p className="mb-4 text-xs text-cream/50">
          {activity.questions.length} {t('question')} · {t('difficulty')} {'●'.repeat(activity.recommended_difficulty)}
        </p>
        <button className="btn btn-primary" onClick={restart}>{t('startQuiz')}</button>
      </div>
    );
  }

  if (phase === 'queued') {
    return <p className="rounded-xl bg-orange/15 p-4 text-center text-orange" role="status">📡 {t('savedOffline')}</p>;
  }

  if (phase === 'done' && result) {
    return (
      <div className="fade-up space-y-5" data-testid="quiz-result">
        <div className="text-center">
          <p className="text-sm text-cream/60">{t('yourScore')}</p>
          <p className={`text-5xl font-black ${result.passed ? 'text-teal-glow' : 'text-orange'}`}>{Math.round(result.percent)}%</p>
          <p className="mt-1 font-bold">{result.passed ? t('passed') : t('tryAgain')}</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-cream/80" data-testid="support-line">🦉 {supportLine(result.passed ? 'passed' : 'tryAgain', lang, Math.round(result.percent))}</p>
          <p className="mt-1 text-sm text-orange">+{result.points_earned} {t('pointsEarned')}</p>
        </div>
        {result.new_achievements.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            {result.new_achievements.map((a) => (
              <span key={a.code} className="chip fade-up !bg-orange/20 !text-sm text-orange">{a.icon} {t('newAchievement')}: {L(a, 'title')}</span>
            ))}
          </div>
        )}
        {result.skills.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-semibold">{t('skillGrowth')}</p>
            {result.skills.map((s) => (
              <div key={s.skill_id} className="mb-2">
                <div className="flex justify-between text-xs"><span>{L(s, 'name')}</span><span>{Math.round(s.before * 100)}% → {Math.round(s.after * 100)}%</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-gradient-to-r from-teal to-teal-glow transition-all duration-1000" style={{ width: `${s.after * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
        <ul className="space-y-2">
          {activity.questions.map((qq) => {
            const fb = result.answers.find((a) => a.question_id === qq.id);
            if (!fb) return null;
            return (
              <li key={qq.id} className={`rounded-xl border p-3 text-sm ${fb.is_correct ? 'border-teal/50 bg-teal/10' : 'border-orange/40 bg-orange/10'}`}>
                <p className="font-semibold">{fb.is_correct ? '✅' : '❌'} {L(qq, 'prompt')}</p>
                {!fb.is_correct && <p className="mt-1">✔ {L(qq.options[fb.correct_index], '')}</p>}
                {L(fb, 'explanation') && <p className="mt-1 text-cream/70">💡 {L(fb, 'explanation')}</p>}
                {!fb.is_correct && <ExplainButton questionId={qq.id} />}
              </li>
            );
          })}
        </ul>
        <div className="text-center">
          <button className="btn btn-ghost" onClick={restart}>↺ {t('tryAgain')}</button>
        </div>
      </div>
    );
  }

  const answeredAll = activity.questions.every((qq) => choices[qq.id] !== undefined);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-cream/60">
        <span>{t('question')} {index + 1} {t('of')} {activity.questions.length}</span>
        <span>{'●'.repeat(q.difficulty)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-orange transition-all" style={{ width: `${((index + 1) / activity.questions.length) * 100}%` }} />
      </div>
      <div key={q.id} className="fade-up">
        <p className="mb-4 text-lg font-bold" dir="auto">{L(q, 'prompt')}</p>
        <div className="grid gap-2" role="radiogroup" aria-label={L(q, 'prompt')}>
          {q.options.map((o, k) => (
            <button
              key={k}
              role="radio"
              aria-checked={choices[q.id] === k}
              onClick={() => choose(q.id, k)}
              className={`rounded-xl border p-3 text-start transition ${choices[q.id] === k ? 'border-orange bg-orange/15' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}
              dir="auto"
            >
              <span className="me-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-xs">{String.fromCharCode(65 + k)}</span>
              {L(o, '')}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <MicButton
          onText={(text) => {
            const k = matchOption(text, q.options);
            setHeard(`${t('heard')}: «${text}»${k === null ? ` — ${t('noMatch')}` : ''}`);
            if (k !== null) {
              choose(q.id, k);
              if (speakOnPress) speak(L(q.options[k], ''));
            }
          }}
        />
        {heard && <span className="text-sm text-cream/70" aria-live="polite">{heard}</span>}
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
      <div className="flex justify-between gap-2">
        <button className="btn btn-ghost" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>{t('back')}</button>
        {index < activity.questions.length - 1 ? (
          <button className="btn btn-teal" disabled={choices[q.id] === undefined} onClick={() => setIndex((i) => i + 1)}>{t('next')}</button>
        ) : (
          <button className="btn btn-primary" disabled={!answeredAll || phase === 'sending'} onClick={submit}>
            {phase === 'sending' ? '…' : t('submit')}
          </button>
        )}
      </div>
    </div>
  );
}
