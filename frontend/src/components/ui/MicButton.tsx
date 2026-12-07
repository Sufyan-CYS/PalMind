import { useEffect, useRef, useState } from 'react';
import { useVoice } from '../../context/VoiceContext';
import { useI18n } from '../../i18n/I18nContext';

const MAX_MS = 6000;

/**
 * Record a short answer from the microphone and send it to the local server for
 * offline speech-to-text. Renders nothing when the server has no speech model.
 */
export function MicButton({ onText, label, className = '' }: { onText: (text: string) => void; label?: string; className?: string }) {
  const { sttAvailable } = useVoice();
  const { t, lang } = useI18n();
  const [state, setState] = useState<'idle' | 'recording' | 'working'>('idle');
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number>();

  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!sttAvailable) return null;

  const stop = () => recorder.current?.state === 'recording' && recorder.current.stop();

  const start = async () => {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(t('micDenied'));
      return;
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    recorder.current = rec;
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      window.clearTimeout(timer.current);
      setState('working');
      try {
        const fd = new FormData();
        fd.append('audio', new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), 'answer.webm');
        const res = await fetch(`/api/voice/transcribe?language=${lang}`, {
          method: 'POST',
          body: fd,
          credentials: 'same-origin',
          headers: { 'X-PalMind-Client': 'web' },
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.detail ?? `HTTP ${res.status}`);
        if (!body.text) throw new Error(t('notHeard'));
        onText(body.text);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setState('idle');
      }
    };
    rec.start();
    setState('recording');
    timer.current = window.setTimeout(stop, MAX_MS);
  };

  return (
    <span className={`inline-flex flex-col items-center gap-1 ${className}`} data-no-speak>
      <button
        type="button"
        onClick={state === 'recording' ? stop : start}
        disabled={state === 'working'}
        aria-label={label ?? t('speakAnswer')}
        aria-pressed={state === 'recording'}
        className={`btn !px-4 ${state === 'recording' ? 'btn-danger animate-pulse' : 'btn-teal'}`}
      >
        {state === 'recording' ? `⏺ ${t('stopRecording')}` : state === 'working' ? '…' : `🎤 ${label ?? t('speakAnswer')}`}
      </button>
      {error && <span role="alert" className="text-xs text-red-300">{error}</span>}
    </span>
  );
}
