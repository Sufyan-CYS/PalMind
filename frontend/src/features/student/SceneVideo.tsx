import { useEffect, useRef, useState } from 'react';
import { CartoonPlayer, toCartoon } from './cartoon/CartoonPlayer';
import { useVoice } from '../../context/VoiceContext';
import { useI18n } from '../../i18n/I18nContext';
import type { Video } from '../../services/types';

const SCENE_MS = 5000;

/**
 * Lesson video. `file` videos are local files served by the backend (/media/...).
 * `scene` videos are lightweight animated, narrated explainers that work fully offline
 * (narration uses the device's built-in speech synthesis when available).
 */
export function SceneVideo({ video }: { video: Video }) {
  const { t, L, lang } = useI18n();
  const { speak } = useVoice();
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [narrate, setNarrate] = useState(false);
  const timer = useRef<number>();
  const scenes = video.scenes ?? [];

  useEffect(() => {
    if (!playing || video.kind !== 'scene') return;
    timer.current = window.setTimeout(() => {
      if (idx < scenes.length - 1) setIdx((i) => i + 1);
      else setPlaying(false);
    }, SCENE_MS);
    return () => window.clearTimeout(timer.current);
  }, [playing, idx, scenes.length, video.kind]);

  useEffect(() => {
    if (!narrate || !playing) return;
    const s = scenes[idx];
    if (s) speak(lang === 'ar' ? s.text_ar : s.text_en);
  }, [idx, narrate, playing, lang, scenes, speak]);

  if (video.kind === 'file' && video.file_path) {
    return (
      <video controls preload="metadata" className="w-full rounded-2xl bg-black" src={video.file_path}>
        {L(video, 'title')}
      </video>
    );
  }

  if (video.kind === 'cartoon' || video.kind === 'scene') {
    return <CartoonPlayer scenes={toCartoon(scenes as unknown as Record<string, unknown>[])} title={L(video, 'title')} />;
  }

  const scene = scenes[idx];
  return (
    <div className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_30%_20%,#1f5160,#0b1f28)]">
      <div className="relative flex aspect-video flex-col items-center justify-center gap-4 p-6 text-center">
        {/* animated backdrop */}
        <div className="absolute inset-0 opacity-30">
          {Array.from({ length: 14 }).map((_, k) => (
            <span key={k} className="twinkle absolute h-1.5 w-1.5 rounded-full bg-teal-glow" style={{ left: `${(k * 37) % 100}%`, top: `${(k * 53) % 100}%`, animationDelay: `${k * 0.3}s` }} />
          ))}
        </div>
        {scene && (
          <div key={`${idx}-${playing}`} className="fade-up relative">
            <div className={`text-7xl sm:text-8xl ${playing ? 'float-logo' : ''}`}>{scene.icon}</div>
            <p className="mx-auto mt-4 max-w-lg text-lg font-semibold sm:text-xl">{L(scene, 'text')}</p>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 flex h-1 gap-1 px-1">
          {scenes.map((_, k) => (
            <span key={k} className="h-full flex-1 overflow-hidden rounded bg-white/15">
              <span
                className="block h-full bg-orange"
                style={{
                  width: k < idx ? '100%' : k === idx && playing ? '100%' : '0%',
                  transition: k === idx && playing ? `width ${SCENE_MS}ms linear` : 'none',
                }}
              />
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2 bg-navy-night/60 p-3">
        <button
          className="btn btn-primary !py-1.5"
          onClick={() => {
            if (!playing && idx === scenes.length - 1) setIdx(0);
            setPlaying((p) => !p);
          }}
        >
          {playing ? `⏸ ${t('pause')}` : idx === scenes.length - 1 && idx > 0 ? `↺ ${t('replay')}` : `▶ ${t('play')}`}
        </button>
        <button className={`btn !py-1.5 ${narrate ? 'btn-teal' : 'btn-ghost'}`} onClick={() => setNarrate((n) => !n)} aria-pressed={narrate} title="narration">
          🔊
        </button>
        <span className="ms-auto text-xs text-cream/60">
          {idx + 1} / {scenes.length}
        </span>
      </div>
    </div>
  );
}
