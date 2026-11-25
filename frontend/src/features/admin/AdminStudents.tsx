import { useState, type FormEvent } from 'react';
import { DataView, Modal } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { adminApi } from '../../services/endpoints';
import type { MentorMessage, Progress, StudentAdmin } from '../../services/types';

interface FormState { username: string; display_name: string; grade_id: number; avatar_id: number; symbols: string[]; school_name: string }

export default function AdminStudents() {
  const { t, L } = useI18n();
  const [q, setQ] = useState('');
  const [gradeId, setGradeId] = useState<number | undefined>();
  const students = useApi(() => adminApi.students(q, gradeId), [q, gradeId]);
  const grades = useApi(() => adminApi.grades(), []);
  const options = useApi(() => adminApi.options(), []);
  const [editing, setEditing] = useState<StudentAdmin | 'new' | null>(null);
  const [progressFor, setProgressFor] = useState<{ s: StudentAdmin; p: Progress; chats: MentorMessage[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      students.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="me-auto text-3xl font-black">{t('students')}</h1>
        <input className="input !w-56" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search')} />
        <select className="input !w-40" value={gradeId ?? ''} onChange={(e) => setGradeId(e.target.value ? Number(e.target.value) : undefined)} aria-label={t('grade')}>
          <option value="">{t('all')}</option>
          {grades.data?.map((g) => <option key={g.id} value={g.id}>{L(g, 'name')}</option>)}
        </select>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>+ {t('addStudent')}</button>
      </div>
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
      <DataView state={students}>
        {(list) => (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-cream/60">
                <tr className="border-b border-white/10 text-start">
                  {['', t('displayName'), t('username'), t('grade'), t('points'), t('progress'), t('active'), t('actions')].map((h, k) => <th key={k} className="p-3 text-start font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.id} className="border-b border-white/5 hover:bg-white/5">
                    <td className="p-3 text-2xl">{s.avatar_emoji}</td>
                    <td className="p-3 font-semibold">{s.display_name}</td>
                    <td className="p-3 font-mono" dir="ltr">{s.username}</td>
                    <td className="p-3">{s.grade_number}</td>
                    <td className="p-3">{s.points} · L{s.level}</td>
                    <td className="p-3">{s.lessons_completed} · {s.average_percent}%</td>
                    <td className="p-3">{s.locked ? <span className="chip !bg-red-500/30">{t('locked')}</span> : s.is_active ? '✅' : '⛔'}</td>
                    <td className="space-x-1 p-3 whitespace-nowrap rtl:space-x-reverse">
                      <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={async () => setProgressFor({ s, p: (await adminApi.studentProgress(s.id)).data, chats: (await adminApi.mentorChats(s.id)).data })}>📈</button>
                      <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={() => setEditing(s)}>{t('edit')}</button>
                      {s.locked && <button className="btn btn-teal !px-2 !py-1 text-xs" onClick={() => act(() => adminApi.updateStudent(s.id, { unlock: true }))}>{t('unlock')}</button>}
                      <button className="btn btn-danger !px-2 !py-1 text-xs" onClick={() => window.confirm(t('confirmDelete')) && act(() => adminApi.deleteStudent(s.id))}>{t('delete')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length === 0 && <p className="p-6 text-center text-cream/60">{t('empty')}</p>}
          </div>
        )}
      </DataView>

      {editing && options.data && grades.data && (
        <StudentForm
          initial={editing === 'new' ? null : editing}
          avatars={options.data.avatars}
          symbols={options.data.symbols}
          grades={grades.data.map((g) => ({ id: g.id, name: L(g, 'name') }))}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); students.reload(); }}
        />
      )}
      <Modal open={!!progressFor} onClose={() => setProgressFor(null)} title={progressFor?.s.display_name ?? ''}>
        {progressFor && (
          <div className="space-y-2 text-sm">
            <p>{t('lessonsDone')}: {progressFor.p.lessons_completed}/{progressFor.p.lessons_total} · {t('avgScore')}: {progressFor.p.average_percent}%</p>
            {progressFor.p.subjects.map((s) => (
              <div key={s.subject_id}>
                <div className="flex justify-between"><span>{s.icon} {L(s, 'name')}</span><span>{s.lessons_completed}/{s.lessons_total} · {Math.round(s.mastery * 100)}%</span></div>
                <div className="mt-1 h-2 rounded-full bg-white/10"><div className="h-full rounded-full bg-teal-glow" style={{ width: `${s.mastery * 100}%` }} /></div>
              </div>
            ))}
            <h3 className="pt-3 font-bold">🤖 {t('mentorChats')}</h3>
            {progressFor.chats.length === 0 && <p className="text-cream/60">{t('empty')}</p>}
            <ul className="max-h-64 space-y-1 overflow-y-auto">
              {progressFor.chats.map((m) => (
                <li key={m.id} className={`rounded-lg p-2 ${m.sender === 'student' ? 'bg-orange/15' : 'bg-white/5'}`} dir="auto">
                  <span className="text-[10px] text-cream/50">
                    {m.sender === 'student' ? '🧒' : m.meta.engine === 'llm' ? '🧠' : '🤖'} {new Date(m.created_at).toLocaleString()}
                  </span>
                  <p className="whitespace-pre-line">{m.text}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    </div>
  );
}

function StudentForm({ initial, avatars, symbols, grades, onClose, onSaved }: {
  initial: StudentAdmin | null;
  avatars: { id: number; emoji: string; name_ar: string; name_en: string }[];
  symbols: { code: string; emoji: string }[];
  grades: { id: number; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [f, setF] = useState<FormState>({
    username: initial?.username ?? '',
    display_name: initial?.display_name ?? '',
    grade_id: initial?.grade_id ?? grades[0]?.id,
    avatar_id: initial?.avatar_id ?? avatars[0]?.id,
    symbols: [],
    school_name: initial?.school_name ?? '',
  });
  const [active, setActive] = useState(initial?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (initial) {
        const body: Record<string, unknown> = { display_name: f.display_name, grade_id: f.grade_id, avatar_id: f.avatar_id, school_name: f.school_name, is_active: active };
        if (f.symbols.length) body.symbols = f.symbols;
        await adminApi.updateStudent(initial.id, body);
      } else {
        await adminApi.createStudent({ ...f });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={initial ? t('edit') : t('addStudent')}>
      <form onSubmit={submit} className="space-y-3">
        <input className="input" dir="ltr" placeholder={t('username')} value={f.username} disabled={!!initial} onChange={(e) => setF({ ...f, username: e.target.value })} required pattern="[a-zA-Z0-9_.\-]{2,50}" aria-label={t('username')} />
        <input className="input" placeholder={t('displayName')} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} required minLength={2} aria-label={t('displayName')} />
        <select className="input" value={f.grade_id} onChange={(e) => setF({ ...f, grade_id: Number(e.target.value) })} aria-label={t('grade')}>
          {grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <p className="text-sm">{t('avatar')}</p>
        <div className="flex flex-wrap gap-2">
          {avatars.map((a) => (
            <button type="button" key={a.id} onClick={() => setF({ ...f, avatar_id: a.id })} className={`rounded-xl p-2 text-2xl ${f.avatar_id === a.id ? 'bg-orange/30 ring-2 ring-orange' : 'bg-white/5'}`}>{a.emoji}</button>
          ))}
        </div>
        <p className="text-sm">{initial ? t('resetSymbols') : t('chooseSymbols')}: <span className="text-xl">{f.symbols.map((s) => symbols.find((x) => x.code === s)?.emoji).join(' ')}</span></p>
        <div className="flex flex-wrap gap-1">
          {symbols.map((s) => (
            <button type="button" key={s.code} disabled={f.symbols.length >= 4} onClick={() => setF({ ...f, symbols: [...f.symbols, s.code] })} className="rounded-lg bg-white/5 p-1.5 text-xl hover:bg-white/15">{s.emoji}</button>
          ))}
          <button type="button" className="btn btn-ghost !py-1 text-xs" onClick={() => setF({ ...f, symbols: [] })}>{t('clear')}</button>
        </div>
        {initial && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> {t('active')}</label>
        )}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('cancel')}</button>
          <button className="btn btn-primary" disabled={busy || (!initial && f.symbols.length < 3) || (f.symbols.length > 0 && f.symbols.length < 3)}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}
