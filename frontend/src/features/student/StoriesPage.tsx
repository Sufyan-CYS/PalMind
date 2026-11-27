import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { DataView } from '../../components/ui/States';
import { useVoice } from '../../context/VoiceContext';
import { useApi } from '../../hooks/useApi';
import { literacyApi, type StoryItem } from '../../services/support';
import { PageHeader } from './PageHeader';

const LEVEL_NAME = ['', 'جمل قصيرة', 'فقرة', 'قصة قصيرة', 'قصة أطول'];

/** «قصصي»: leveled story shelf; the level that suits the child (from the teacher's check) is marked. */
export default function StoriesPage() {
  const shelf = useApi(() => literacyApi.shelf(), []);
  const [level, setLevel] = useState<number | null>(null);
  return (
    <div>
      <PageHeader icon="📖" title="قصصي: اقرأ معي" back="/app" />
      <DataView state={shelf}>
        {(d) => {
          const shown = level ?? d.suggested_level;
          const stories = d.stories.filter((s) => s.level === shown);
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="مستوى القصص">
                {[1, 2, 3, 4].map((l) => (
                  <button key={l} role="tab" aria-selected={shown === l}
                    className={`btn !py-2 ${shown === l ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setLevel(l)}>
                    {'⭐'.repeat(l)} {LEVEL_NAME[l]}{l === d.suggested_level ? ' · مناسبة إلك' : ''}
                  </button>
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {stories.map((s, k) => (
                  <Link key={s.id} to={`/app/stories/${s.id}`} className="card fade-up group relative p-5 transition hover:-translate-y-1 hover:border-orange/60" style={{ animationDelay: `${k * 0.05}s` }}>
                    <p className="text-5xl">{s.emoji}</p>
                    <p className="mt-2 text-xl font-bold">{s.title}</p>
                    <p className="text-sm text-cream/60">{s.sentences.length} جمل · {s.words} كلمة</p>
                    {s.read && <span className="chip absolute end-3 top-3 !bg-teal/30 text-teal-glow">✓ قرأتها</span>}
                  </Link>
                ))}
              </div>
            </div>
          );
        }}
      </DataView>
    </div>
  );
}

/** «اقرأ معي»: the narrator reads sentence by sentence and the sentence lights up; tap a word to hear it. */
export function StoryReader() {
  const { id } = useParams();
  const storyId = Number(id);
  const story = useApi(() => literacyApi.story(storyId), [storyId]);
  return (
    <div>
      <PageHeader icon="📖" title={story.data?.title ?? 'قصة'} back="/app/stories" />
      <DataView state={story}>{(s) => <Reader story={s} />}</DataView>
    </div>
  );
}

function Reader({ story }: { story: StoryItem }) {
  const { speak } = useVoice();
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [heardAll, setHeardAll] = useState(false);
  const [reward, setReward] = useState<number | null>(null);
  const token = useRef(0);

  useEffect(() => () => { token.current += 1; }, []);

  const readFrom = (i: number) => {
    const my = ++token.current;
    setPlaying(true);
    const step = (k: number) => {
      if (my !== token.current) return;
      if (k >= story.sentences.length) {
        setPlaying(false);
        setCurrent(-1);
        setHeardAll(true);
        return;
      }
      setCurrent(k);
      speak(story.sentences[k], { onEnd: () => window.setTimeout(() => step(k + 1), 350) });
    };
    step(i);
  };
  const stop = () => { token.current += 1; setPlaying(false); setCurrent(-1); };
  const sayWord = (w: string) => {
    stop();
    speak(w.replace(/[.،,!؟?:«»]/g, ''));
  };
  const finish = async () => {
    stop();
    const r = await literacyApi.markRead(story.id, heardAll);
    setReward(r.points_earned);
  };

  return (
    <div className="space-y-5">
      <div className="card p-6 sm:p-10">
        <p className="mb-4 text-center text-6xl">{story.emoji}</p>
        <div className="text-2xl leading-[2.4] sm:text-3xl" dir="rtl">
          {story.sentences.map((sentence, i) => (
            <span key={i} className={`rounded-lg px-1 transition-colors ${i === current ? 'bg-orange/35 text-cream' : ''}`}>
              {sentence.split(' ').map((w, j) => (
                <button key={j} type="button" className="rounded px-0.5 hover:bg-teal/25 focus-visible:bg-teal/25"
                  onClick={() => sayWord(w)} aria-label={`اسمع ${w}`}>{w}</button>
              ))}{' '}
            </span>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {playing
          ? <button className="btn btn-ghost px-6 py-3 text-lg" onClick={stop}>⏹ وقّف</button>
          : <button className="btn btn-primary px-6 py-3 text-lg" onClick={() => readFrom(0)}>▶ اقرأ معي</button>}
        <button className="btn btn-teal px-6 py-3 text-lg" onClick={finish}>✓ خلّصت القصة</button>
      </div>
      <p className="text-center text-sm text-cream/60">💡 اكبس على أي كلمة عشان تسمعها، وبعدين جرّب تقرأ الجملة لحالك.</p>
      {reward !== null && (
        <div className="card fade-up p-5 text-center" role="status">
          <p className="text-2xl font-black text-orange">{reward > 0 ? `+${reward} نقطة 🌟` : 'قرأتها مرة ثانية، برافو! 🌟'}</p>
          <Link to="/app/stories" className="btn btn-ghost mt-3">📚 قصة ثانية</Link>
        </div>
      )}
    </div>
  );
}
