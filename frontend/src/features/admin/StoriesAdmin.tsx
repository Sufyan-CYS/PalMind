import { useState } from 'react';
import { DataView } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { literacyApi, type StoryInput, type StoryItem } from '../../services/support';

const LEVELS = ['', 'المستوى 1 · جمل قصيرة', 'المستوى 2 · فقرة', 'المستوى 3 · قصة قصيرة', 'المستوى 4 · قصة أطول'];
const EMPTY: StoryInput = { title: '', level: 1, emoji: '📖', text: '' };

/** Leveled story library: built-in stories plus the teacher's own (the local AI can draft one to review). */
export default function StoriesAdmin() {
  const list = useApi(() => literacyApi.adminStories(), []);
  const [form, setForm] = useState<StoryInput>(EMPTY);
  const [editing, setEditing] = useState<number | null>(null);
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState<'save' | 'draft' | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (kind: 'save' | 'draft', fn: () => Promise<void>) => {
    setBusy(kind);
    setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: String((e as Error).message) }); } finally { setBusy(null); }
  };
  const save = () => run('save', async () => {
    if (editing) await literacyApi.editStory(editing, form);
    else await literacyApi.addStory(form);
    setMsg({ ok: true, text: '✓ انحفظت القصة، وصارت على رف الطلاب.' });
    setForm(EMPTY);
    setEditing(null);
    list.reload();
  });
  const draft = () => run('draft', async () => {
    const d = await literacyApi.draftStory(form.level, topic);
    setForm({ ...d, level: form.level });
    setMsg({ ok: true, text: '✨ هاي مسودّة من المرشد. راجعها وعدّلها قبل الحفظ.' });
  });
  const edit = (s: StoryItem) => {
    setEditing(s.id);
    setForm({ title: s.title, level: s.level, emoji: s.emoji, text: s.text ?? s.sentences.join(' ') });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black">📖 مكتبة القصص المتدرّجة</h1>
      <section className="card space-y-3 p-5">
        <h2 className="font-bold">{editing ? '✏️ تعديل قصة' : '➕ قصة جديدة'}</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1">
            <label htmlFor="st-title" className="mb-1 block text-sm">العنوان</label>
            <input id="st-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div>
            <label htmlFor="st-emoji" className="mb-1 block text-sm">رمز</label>
            <input id="st-emoji" className="input !w-20 text-center" value={form.emoji} onChange={(e) => setForm({ ...form, emoji: e.target.value })} />
          </div>
          <div>
            <label htmlFor="st-level" className="mb-1 block text-sm">المستوى</label>
            <select id="st-level" className="input !w-auto" value={form.level} onChange={(e) => setForm({ ...form, level: Number(e.target.value) })}>
              {[1, 2, 3, 4].map((l) => <option key={l} value={l}>{LEVELS[l]}</option>)}
            </select>
          </div>
        </div>
        <label htmlFor="st-text" className="block text-sm">نص القصة (كل جملة تنتهي بنقطة)</label>
        <textarea id="st-text" className="input min-h-32 leading-8" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn btn-primary" disabled={busy !== null || form.title.length < 2 || form.text.length < 10} onClick={save}>💾 {editing ? 'احفظ التعديل' : 'أضف القصة'}</button>
          {editing && <button className="btn btn-ghost" onClick={() => { setEditing(null); setForm(EMPTY); }}>إلغاء</button>}
          <span className="mx-2 text-cream/40">|</span>
          <input className="input !w-56" placeholder="موضوع: البحر، الصداقة، الزيتون…" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="موضوع القصة" />
          <button className="btn btn-teal" disabled={busy !== null || topic.trim().length < 2} onClick={draft}>{busy === 'draft' ? '…' : '✨ اكتب مسودّة بالمرشد'}</button>
        </div>
        {msg && <p className={`text-sm ${msg.ok ? 'text-teal-glow' : 'text-red-300'}`} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      </section>
      <DataView state={list}>
        {(stories) => (
          <div className="grid gap-3 md:grid-cols-2">
            {stories.map((s) => (
              <article key={s.id} className="card flex items-start gap-3 p-4">
                <span className="text-4xl">{s.emoji}</span>
                <div className="flex-1">
                  <h3 className="font-bold">{s.title}</h3>
                  <p className="text-xs text-cream/60">{LEVELS[s.level]} · {s.words} كلمة · {s.source === 'builtin' ? 'من PalMind' : 'من المعلّم'} · قرأها {s.reads ?? 0}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-cream/80">{s.sentences.join(' ')}</p>
                </div>
                <div className="flex flex-col gap-1">
                  <button className="btn btn-ghost !py-1 text-xs" onClick={() => edit(s)}>✏️</button>
                  <button className="btn btn-ghost !py-1 text-xs" aria-label={`احذف ${s.title}`}
                    onClick={async () => { if (window.confirm(`حذف «${s.title}»؟`)) { await literacyApi.deleteStory(s.id); list.reload(); } }}>🗑️</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </DataView>
    </div>
  );
}
