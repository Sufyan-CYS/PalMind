import { useCallback, useEffect, useRef, useState } from 'react';

/** Microphone recording with an automatic stop. Resolves to the recorded audio blob. */
export function useRecorder(maxMs: number) {
  const [state, setState] = useState<'idle' | 'recording'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number>();
  const raf = useRef<number>();
  const resolver = useRef<((b: Blob | null) => void) | null>(null);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    if (raf.current) cancelAnimationFrame(raf.current);
  }, []);

  const stop = useCallback(() => {
    if (rec.current?.state === 'recording') rec.current.stop();
  }, []);

  const start = useCallback(async (): Promise<Blob | null> => {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('mic');
      return null;
    }
    // live input level for a "listening" animation
    try {
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const tick = () => {
        an.getByteFrequencyData(buf);
        setLevel(buf.reduce((a, b) => a + b, 0) / buf.length / 128);
        raf.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      /* level meter is optional */
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    rec.current = r;
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise<Blob | null>((res) => (resolver.current = res));
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      window.clearTimeout(timer.current);
      if (raf.current) cancelAnimationFrame(raf.current);
      setLevel(0);
      setState('idle');
      resolver.current?.(chunks.length ? new Blob(chunks, { type: r.mimeType || 'audio/webm' }) : null);
    };
    r.start();
    setState('recording');
    timer.current = window.setTimeout(stop, maxMs);
    return done;
  }, [maxMs, stop]);

  return { state, error, level, start, stop };
}
