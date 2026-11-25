import { useCallback, useEffect, useRef, useState } from 'react';
import { useVoice } from '../../../context/VoiceContext';
import { useI18n } from '../../../i18n/I18nContext';
import { Character, Scenery, SPEAKER_NAMES, type Background, type Speaker } from './Characters';

export interface CartoonScene {
  bg: Background;
  speaker: Speaker;
  say_ar: string;
  say_en: string;
  prop: { type?: 'letter' | 'text' | 'word' | 'emoji' | 'count' | 'equation'; value?: string; emoji?: string; n?: number };
}

const BGS: Background[] = ['classroom', 'garden', 'city', 'home'];
const SPEAKERS: Speaker[] = ['owl', 'noor', 'sami'];

/** Old "scene" videos ({icon, text_ar, text_en}) become cartoons too. */
export function toCartoon(scenes: Record<string, unknown>[]): CartoonScene[] {
  return scenes.map((s, k) =>
    'speaker' in s
      ? (s as unknown as CartoonScene)
      : {
          bg: BGS[k % BGS.length],
          speaker: SPEAKERS[k % SPEAKERS.length],
          say_ar: String(s.text_ar ?? ''),
          say_en: String(s.text_en ?? ''),
          prop: { type: 'emoji', value: String(s.icon ?? '') },
        },
  );
}

const estimateMs = (text: string) => Math.max(3200, text.split(/\s+/).length * 520 + 1200);

function Prop({ prop, onBoard, sceneKey }: { prop: CartoonScene['prop']; onBoard: boolean; sceneKey: string }) {
  const cx = 480;
  const cy = onBoard ? 190 : 200;
  const color = onBoard ? '#f3f0e6' : '#163847';
  if (!prop?.type) return null;
  switch (prop.type) {
    case 'letter':
      return (
        <text key={sceneKey} x={cx} y={cy + 30} textAnchor="middle" fontSize={170} fontWeight={900} fill={onBoard ? '#ffd76a' : '#e8ae45'} className="cartoon-pop" style={{ fontFamily: 'Amiri, serif' }}>
          {prop.value}
        </text>
      );
    case 'text':
    case 'equation':
      return (
        <text key={sceneKey} x={cx} y={cy + 20} textAnchor="middle" fontSize={prop.type === 'equation' ? 84 : 54} fontWeight={800} fill={color} className="cartoon-pop" direction="rtl">
          {prop.value}
        </text>
      );
    case 'word':
      return (
        <g key={sceneKey}>
          <text x={cx} y={cy - 20} textAnchor="middle" fontSize={96} className="cartoon-bounce">{prop.emoji}</text>
          <text x={cx} y={cy + 76} textAnchor="middle" fontSize={64} fontWeight={800} fill={color} className="cartoon-pop" style={{ animationDelay: '.4s', fontFamily: 'Amiri, serif' }}>
            {prop.value}
          </text>
        </g>
      );
    case 'emoji':
      return <text key={sceneKey} x={cx} y={cy + 40} textAnchor="middle" fontSize={130} className="cartoon-bounce">{prop.value}</text>;
    case 'count': {
      const n = Math.min(prop.n ?? 1, 10);
      return (
        <g key={sceneKey}>
          {Array.from({ length: n }).map((_, i) => (
            <text key={i} x={cx - ((Math.min(n, 5) - 1) * 70) / 2 + (i % 5) * 70} y={cy - 10 + Math.floor(i / 5) * 78} textAnchor="middle" fontSize={58}
              className="cartoon-pop" style={{ animationDelay: `${i * 0.35}s` }}>
              {prop.emoji}
            </text>
          ))}
        </g>
      );
    }
    default:
      return null;
  }
}

/** Animated cartoon lesson video: scenes play in order, narrated by the local voice. */
export function CartoonPlayer({ scenes, title }: { scenes: CartoonScene[]; title: string }) {
  const { t, lang } = useI18n();
  const { speak } = useVoice();
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [voice, setVoice] = useState(true);
  const [talking, setTalking] = useState(false);
  const timer = useRef<number>();
  const box = useRef<HTMLDivElement>(null);
  const scene = scenes[idx];
  const say = scene ? (lang === 'ar' ? scene.say_ar : scene.say_en) : '';

  const next = useCallback(() => {
    setTalking(false);
    setIdx((i) => {
      if (i >= scenes.length - 1) {
        setPlaying(false);
        return i;
      }
      return i + 1;
    });
  }, [scenes.length]);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (!playing || !scene) return;
    setTalking(true);
    let advanced = false;
    const go = () => {
      if (advanced) return;
      advanced = true;
      window.setTimeout(next, 650); // short pause between scenes
    };
    if (voice) speak(say, { onEnd: go });
    timer.current = window.setTimeout(go, voice ? estimateMs(say) * 1.8 : estimateMs(say)); // fallback if no audio
    const stopTalking = window.setTimeout(() => setTalking(false), estimateMs(say) - 600);
    return () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(stopTalking);
      advanced = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, playing]);

  if (!scene) return null;
  const onBoard = scene.bg === 'classroom' || scene.bg === 'lab';
  const positions: Record<Speaker, number> = { owl: 820, noor: 150, sami: 300 };
  const present = new Set<Speaker>(['owl', scene.speaker]);
  scenes.slice(Math.max(0, idx - 1), idx + 2).forEach((s) => present.add(s.speaker));

  return (
    <div ref={box} className="mx-auto max-w-4xl overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl">
      <svg viewBox="0 0 960 540" className="block w-full" role="img" aria-label={title}>
        <Scenery bg={scene.bg} />
        <Prop prop={scene.prop} onBoard={onBoard} sceneKey={`${idx}`} />
        {[...present].map((who) => (
          <g key={who} transform={`translate(${positions[who]} ${who === 'owl' ? 330 : 318})`}>
            <g className={who === scene.speaker && talking ? 'cartoon-speaking' : 'cartoon-idle'}>
              <Character who={who} talking={who === scene.speaker && talking} />
            </g>
          </g>
        ))}
        {/* subtitles */}
        <g>
          <rect x={40} y={455} width={880} height={70} rx={16} fill="rgba(9,26,34,.82)" />
          <text x={900} y={480} textAnchor="end" fontSize={18} fontWeight={800} fill={SPEAKER_NAMES[scene.speaker].color} direction="rtl">
            {lang === 'ar' ? SPEAKER_NAMES[scene.speaker].ar : SPEAKER_NAMES[scene.speaker].en}
          </text>
          <text x={480} y={508} textAnchor="middle" fontSize={22} fill="#f3f0e6" direction={lang === 'ar' ? 'rtl' : 'ltr'}>
            {say.length > 70 ? `${say.slice(0, 68)}…` : say}
          </text>
        </g>
      </svg>
      <div className="flex items-center gap-2 bg-navy-night/80 p-3" data-no-speak>
        <button className="btn btn-primary !py-1.5" onClick={() => { if (!playing && idx === scenes.length - 1) setIdx(0); setPlaying((p) => !p); }}>
          {playing ? `⏸ ${t('pause')}` : idx === scenes.length - 1 && idx > 0 ? `↺ ${t('replay')}` : `▶ ${t('play')}`}
        </button>
        <button className="btn btn-ghost !px-3 !py-1.5" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))} aria-label={t('prev')}>⏮</button>
        <button className="btn btn-ghost !px-3 !py-1.5" disabled={idx === scenes.length - 1} onClick={() => setIdx((i) => Math.min(scenes.length - 1, i + 1))} aria-label={t('nextPage')}>⏭</button>
        <button className={`btn !px-3 !py-1.5 ${voice ? 'btn-teal' : 'btn-ghost'}`} onClick={() => setVoice((v) => !v)} aria-pressed={voice} aria-label="narration">🔊</button>
        <button className="btn btn-ghost !px-3 !py-1.5" onClick={() => box.current?.requestFullscreen?.()} aria-label="fullscreen">⛶</button>
        <div className="ms-auto flex gap-1">
          {scenes.map((_, k) => (
            <button key={k} onClick={() => setIdx(k)} aria-label={`scene ${k + 1}`}
              className={`h-2.5 rounded-full transition-all ${k === idx ? 'w-6 bg-orange' : k < idx ? 'w-2.5 bg-teal-glow' : 'w-2.5 bg-white/25'}`} />
          ))}
        </div>
      </div>
    </div>
  );
}
