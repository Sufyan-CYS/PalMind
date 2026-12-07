import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { MicButton } from '../../components/ui/MicButton';
import { Spinner } from '../../components/ui/States';
import { useVoice } from '../../context/VoiceContext';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { studentApi } from '../../services/endpoints';
import type { MentorMessage } from '../../services/types';
import { PageHeader } from './PageHeader';

/** Chat with the offline smart mentor (rule-based NLU + the student's real progress on the server). */
export default function MentorPage() {
  const { t, L, lang } = useI18n();
  const history = useApi(() => studentApi.mentorHistory(), []);
  const [messages, setMessages] = useState<MentorMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const { speakOnPress, speak } = useVoice();

  useEffect(() => {
    if (history.data) setMessages(history.data);
  }, [history.data]);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages, busy]);

  const ask = async (msg: string) => {
    if (!msg.trim()) return;
    setBusy(true);
    setError(null);
    setText('');
    try {
      const r = await studentApi.mentorAsk(msg.trim(), lang);
      setMessages((m) => [...m, r.question, r.reply]);
      if (speakOnPress) speak(r.reply.text);
    } catch (err) {
      setError(err instanceof ApiError ? (err.isOffline ? t('offline') : err.message) : String(err));
      setText(msg);
    } finally {
      setBusy(false);
    }
  };

  const last = [...messages].reverse().find((m) => m.sender === 'mentor');
  const suggestions = last?.meta.suggestions ?? (lang === 'ar' ? ['مرحبا', 'ماذا أدرس الآن؟', 'ما نقاط ضعفي؟'] : ['Hello', 'What should I study now?', 'What are my weak points?']);

  return (
    <div className="flex h-[calc(100svh-9rem)] flex-col">
      <PageHeader icon="🤖" title={t('mentorTitle')} subtitle={t('mentorIntro')} back="/app" />
      <div className="card flex-1 overflow-y-auto p-4" aria-live="polite">
        {history.loading && <Spinner />}
        {messages.length === 0 && !history.loading && (
          <div className="py-10 text-center">
            <div className="float-logo text-6xl">🤖</div>
            <p className="mt-3 text-cream/70">{t('mentorIntro')}</p>
          </div>
        )}
        <ul className="space-y-3">
          {messages.map((m) => (
            <li key={m.id} className={`fade-up flex ${m.sender === 'student' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 whitespace-pre-line ${m.sender === 'student' ? 'bg-orange text-navy-night' : 'bg-white/10'}`} dir="auto">
                {m.text}
                {m.sender === 'mentor' && m.meta.engine === 'llm' && (
                  <span className="mt-1 block text-[10px] text-teal-glow/80">🧠 {t('localAi')}</span>
                )}
                {m.sender === 'mentor' && (m.meta.grounded || (m.meta.sources && m.meta.sources.length > 0)) && (
                  <span className="mt-1 block text-xs text-cream/60" data-testid="mentor-source">
                    📚 {lang === 'ar' ? 'من' : 'From'}{' '}
                    {m.meta.grounded
                      ? `${m.meta.grounded.label} «${m.meta.grounded.title}»`
                      : m.meta.sources!.map((s) => `${s.label} «${s.title}»`).join('، ')}
                  </span>
                )}
                {m.meta.links && m.meta.links.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {m.meta.links.map((l) => (
                      <Link key={l.id} to={`/app/lessons/${l.id}`} className="chip !bg-teal/30 hover:!bg-teal/50">📘 {L(l, 'title')}</Link>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
          {busy && (
            <li className="flex">
              <span className="rounded-2xl bg-white/10 px-4 py-3">
                <span className="inline-flex gap-1">
                  {[0, 1, 2].map((k) => <span key={k} className="h-2 w-2 animate-bounce rounded-full bg-teal-glow" style={{ animationDelay: `${k * 0.15}s` }} />)}
                </span>
              </span>
            </li>
          )}
        </ul>
        <div ref={endRef} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button key={s} className="chip hover:!bg-white/20" onClick={() => void ask(s)} disabled={busy}>{s}</button>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <input className="input flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('mentorHint')} maxLength={500} dir="auto" aria-label={t('mentorHint')} />
        <MicButton label={t('askByVoice')} onText={(said) => void ask(said)} />
        <button className="btn btn-primary" disabled={busy || !text.trim()}>{t('send')}</button>
      </form>
    </div>
  );
}
