import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DataView } from '../../components/ui/States';
import { useVoice } from '../../context/VoiceContext';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { studentApi } from '../../services/endpoints';
import type { LessonBrief, Subject } from '../../services/types';
import { PageHeader } from './PageHeader';

/** Each subject is one quest of Hakeem's journey; every few lessons a new chapter of the story opens. */
const QUESTS: Record<string, { ar: string; en: string; chapters: string[] }> = {
  arabic: { ar: 'رحلة حكيم لجمع حروف الزيتون', en: "Hakeem's olive-letters quest", chapters: ['بداية الطريق: الحروف بتنادينا', 'جسر الكلمات', 'غابة الجمل', 'قلعة القصص'] },
  math: { ar: 'مغامرة جزيرة الأرقام', en: 'Number Island adventure', chapters: ['شاطئ العدّ', 'كهف الجمع والطرح', 'جبل الضرب', 'كنز الكسور'] },
  english: { ar: 'سفينة الكلمات الإنجليزية', en: 'The English word ship', chapters: ['Hello harbour', 'Colour sea', 'Family island', 'Story lighthouse'] },
  science: { ar: 'مختبر المستكشفين', en: "Explorers' lab", chapters: ['حديقة النباتات', 'نهر الماء', 'سماء الطقس', 'كوكب الأرض'] },
  islamic: { ar: 'درب الأخلاق الطيّبة', en: 'The path of kindness', chapters: ['بيت الرحمة', 'حديقة الصدق', 'ساحة التعاون', 'نور المعرفة'] },
  national: { ar: 'رحلة في ربوع بلادي', en: 'A journey through my homeland', chapters: ['بيتي وحارتي', 'مدينتي', 'تراثنا', 'وطني'] },
  social: { ar: 'رحلة في ربوع بلادي', en: 'A journey through my homeland', chapters: ['بيتي وحارتي', 'مدينتي', 'تراثنا', 'وطني'] },
};
const PER_CHAPTER = 4;

export default function AdventureMap() {
  const { L, lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const subjects = useApi(() => studentApi.subjects(), []);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  useEffect(() => { if (!subjectId && subjects.data?.length) setSubjectId(subjects.data[0].id); }, [subjects.data, subjectId]);
  return (
    <div>
      <PageHeader icon="🗺️" title={tx('مغامرتي', 'My adventure')} subtitle={tx('كل درس خطوة بالقصة. كمّل الطريق وافتح فصول جديدة!', 'Every lesson is a step in the story. Keep going and unlock new chapters!')} back="/app" />
      <DataView state={subjects}>
        {(list) => (
          <>
            <div className="mb-4 flex flex-wrap gap-2" role="tablist">
              {list.map((s: Subject) => (
                <button key={s.id} role="tab" aria-selected={subjectId === s.id} onClick={() => setSubjectId(s.id)}
                  className={`rounded-full px-4 py-2 text-sm font-bold ${subjectId === s.id ? 'bg-cream text-navy' : 'bg-white/10 text-cream/80'}`}>
                  {s.icon} {L(s, 'name')}
                </button>
              ))}
            </div>
            {subjectId && <Quest subject={list.find((s) => s.id === subjectId)!} />}
          </>
        )}
      </DataView>
    </div>
  );
}

function Quest({ subject }: { subject: Subject }) {
  const { L, lang } = useI18n();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const { speak } = useVoice();
  const lessons = useApi(() => studentApi.lessons(subject.id), [subject.id]);
  const quest = QUESTS[subject.code] ?? QUESTS.science;
  useEffect(() => { speak(tx(`يلّا نكمّل ${quest.ar}!`, `Let's continue: ${quest.en}!`)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [subject.id]);
  return (
    <DataView state={lessons}>
      {(ls: LessonBrief[]) => {
        const done = (l: LessonBrief) => l.status === 'completed';
        const current = ls.findIndex((l) => !done(l));
        const chapters = Math.max(1, Math.ceil(ls.length / PER_CHAPTER));
        return (
          <div className="card overflow-hidden p-5">
            <h2 className="text-xl font-black">{subject.icon} {tx(quest.ar, quest.en)}</h2>
            <p className="text-sm text-cream/70">{ls.filter(done).length} / {ls.length} {tx('خطوة', 'steps')}</p>
            {Array.from({ length: chapters }).map((_, c) => {
              const part = ls.slice(c * PER_CHAPTER, (c + 1) * PER_CHAPTER);
              const open = c === 0 || part.length === 0 || ls.slice(0, c * PER_CHAPTER).every(done) || part.some(done);
              const finished = part.length > 0 && part.every(done);
              return (
                <section key={c} className={`mt-5 rounded-2xl border p-4 ${open ? 'border-white/10 bg-white/5' : 'border-white/5 opacity-60'}`}>
                  <p className="font-bold">{finished ? '🏆' : open ? '📜' : '🔒'} {tx(`الفصل ${c + 1}`, `Chapter ${c + 1}`)}: {quest.chapters[c % quest.chapters.length]}</p>
                  <svg viewBox="0 0 800 130" className="mt-2 w-full" role="img" aria-label={tx('طريق المغامرة', 'Adventure path')}>
                    <path d="M40 90 C 160 20, 260 120, 400 60 S 640 20, 760 80" fill="none" stroke="#47d6cc" strokeOpacity="0.35" strokeWidth="10" strokeDasharray="2 14" strokeLinecap="round" />
                  </svg>
                  <div className="-mt-24 grid grid-cols-4 gap-2">
                    {part.map((l, k) => {
                      const i = c * PER_CHAPTER + k;
                      const state = done(l) ? 'done' : i === current ? 'current' : 'todo';
                      return (
                        <Link key={l.id} to={`/app/lessons/${l.id}`} className={`flex flex-col items-center text-center ${k % 2 ? 'mt-10' : ''}`}>
                          <span className={`flex h-16 w-16 items-center justify-center rounded-full border-4 text-2xl shadow-lg ${state === 'done' ? 'border-orange bg-orange/30' : state === 'current' ? 'animate-pulse border-teal-glow bg-teal/40' : 'border-white/20 bg-navy'}`}>
                            {state === 'done' ? '⭐' : state === 'current' ? '🦉' : i + 1}
                          </span>
                          <span className="mt-1 line-clamp-2 text-xs">{L(l, 'title')}</span>
                        </Link>
                      );
                    })}
                  </div>
                  {finished && <p className="mt-3 text-sm text-orange">{tx('خلّصت الفصل! حكيم فخور فيك 🎉', 'Chapter complete! Hakeem is proud of you 🎉')}</p>}
                </section>
              );
            })}
          </div>
        );
      }}
    </DataView>
  );
}
