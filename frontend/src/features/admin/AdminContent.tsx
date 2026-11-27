import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { DataView, Modal } from '../../components/ui/States';
import { useApi } from '../../hooks/useApi';
import { useI18n } from '../../i18n/I18nContext';
import { ApiError } from '../../services/api';
import { adminApi } from '../../services/endpoints';
import { AiQuestionDrafts } from './AiQuestionDrafts';

type FieldType = 'text' | 'textarea' | 'number' | 'bool' | 'json' | 'select';
interface Field { name: string; type: FieldType; options?: string[]; required?: boolean }
interface ResourceDef { key: string; label: string; parent?: { field: string; resource: string }; title: string; fields: Field[] }

type Row = Record<string, unknown> & { id: number };

const T = (name: string, required = true): Field => ({ name, type: 'text', required });
const TA = (name: string, required = false): Field => ({ name, type: 'textarea', required });
const N = (name: string): Field => ({ name, type: 'number' });
const J = (name: string): Field => ({ name, type: 'json' });

/** Every admin-editable content type, mapped 1:1 to /api/admin/content/{key}. */
const RESOURCES: ResourceDef[] = [
  { key: 'subjects', label: '📘 Subjects / المواد', parent: { field: 'grade_id', resource: 'grades' }, title: 'name_ar', fields: [T('code'), T('name_ar'), T('name_en'), T('icon'), T('color'), N('order_index')] },
  { key: 'lessons', label: '📖 Lessons / الدروس', parent: { field: 'subject_id', resource: 'subjects' }, title: 'title_ar', fields: [T('title_ar'), T('title_en'), TA('summary_ar'), TA('summary_en'), N('order_index'), N('difficulty'), { name: 'is_published', type: 'bool' }] },
  { key: 'contents', label: '📝 Content / المحتوى', parent: { field: 'lesson_id', resource: 'lessons' }, title: 'body_ar', fields: [{ name: 'kind', type: 'select', options: ['text', 'tip', 'example'] }, N('order_index'), TA('body_ar', true), TA('body_en', true)] },
  { key: 'videos', label: '🎬 Videos / الفيديوهات', parent: { field: 'lesson_id', resource: 'lessons' }, title: 'title_ar', fields: [T('title_ar'), T('title_en'), { name: 'kind', type: 'select', options: ['cartoon', 'scene', 'file'] }, T('file_path', false), J('scenes'), N('duration_sec')] },
  { key: 'activities', label: '✍️ Activities / الأنشطة', parent: { field: 'lesson_id', resource: 'lessons' }, title: 'title_ar', fields: [T('title_ar'), T('title_en'), TA('instructions_ar'), TA('instructions_en'), N('order_index'), N('pass_percent')] },
  { key: 'questions', label: '❓ Questions / الأسئلة', parent: { field: 'activity_id', resource: 'activities' }, title: 'prompt_ar', fields: [TA('prompt_ar', true), TA('prompt_en', true), J('options'), N('correct_index'), N('difficulty'), N('skill_id'), TA('explanation_ar'), TA('explanation_en')] },
  { key: 'skills', label: '🎯 Skills / المهارات', parent: { field: 'subject_id', resource: 'subjects' }, title: 'name_ar', fields: [T('code'), T('name_ar'), T('name_en')] },
  { key: 'games', label: '🎮 Games / الألعاب', parent: { field: 'subject_id', resource: 'subjects' }, title: 'title_ar', fields: [T('title_ar'), T('title_en'), { name: 'game_type', type: 'select', options: ['quick_math', 'memory', 'word_order', 'constellation', 'phonics'] }, J('config'), N('points'), N('building_slot'), N('lesson_id'), N('skill_id')] },
  { key: 'labs', label: '🧪 Labs / المختبرات', title: 'title_ar', fields: [T('code'), { name: 'lab_type', type: 'select', options: ['circuit', 'density', 'plant', 'book3d', 'tracing', 'mathlab', 'sort'] }, T('title_ar'), T('title_en'), TA('description_ar'), TA('description_en'), N('min_grade'), N('max_grade')] },
  { key: 'experiments', label: '⚗️ Experiments / التجارب', parent: { field: 'lab_id', resource: 'labs' }, title: 'title_ar', fields: [T('title_ar'), T('title_en'), TA('goal_ar'), TA('goal_en'), J('config'), N('order_index')] },
  { key: 'books', label: '📚 Books / الكتب', title: 'title_ar', fields: [T('subject_code'), T('title_ar'), T('title_en'), T('cover_color'), N('min_grade'), N('max_grade')] },
  { key: 'pages', label: '📄 Book pages / الصفحات', parent: { field: 'book_id', resource: 'books' }, title: 'title_ar', fields: [N('page_number'), T('icon'), T('title_ar'), T('title_en'), TA('body_ar', true), TA('body_en', true)] },
  { key: 'avatars', label: '🦁 Avatars / الشخصيات', title: 'name_ar', fields: [T('code'), T('name_ar'), T('name_en'), T('emoji'), T('color'), { name: 'is_active', type: 'bool' }] },
];

export default function AdminContent() {
  const { t } = useI18n();
  const [resKey, setResKey] = useState('lessons');
  const res = RESOURCES.find((r) => r.key === resKey)!;
  const [parentId, setParentId] = useState<number | undefined>();
  const parents = useApi<Row[]>(
    () => (res.parent ? (res.parent.resource === 'grades' ? adminApi.grades() : adminApi.list<Row>(res.parent.resource)) : Promise.resolve({ data: [], fromCache: false })) as never,
    [resKey],
  );
  const rows = useApi(() => adminApi.list<Row>(res.key, parentId), [resKey, parentId]);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setParentId(undefined), [resKey]);

  const parentLabel = (p: Row) => String(p.name_ar ?? p.title_ar ?? p.code ?? p.number ?? p.id) + (p.grade_id ? ` (G-id ${p.grade_id})` : '');

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="me-auto text-3xl font-black">{t('contentMgmt')}</h1>
        <select className="input !w-60" value={resKey} onChange={(e) => setResKey(e.target.value)} aria-label={t('resource')}>
          {RESOURCES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
        </select>
        {res.parent && (
          <select className="input !w-64" value={parentId ?? ''} onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : undefined)} aria-label={t('parent')}>
            <option value="">{t('all')} ({res.parent.field})</option>
            {parents.data?.map((p) => <option key={p.id} value={p.id}>#{p.id} {parentLabel(p)}</option>)}
          </select>
        )}
        {res.key === 'questions' && <AiQuestionDrafts activityId={parentId} onAdded={rows.reload} />}
        <button className="btn btn-primary" onClick={() => setEditing('new')}>+ {t('create')}</button>
      </div>
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}
      <DataView state={rows}>
        {(list) => (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-cream/60">
                <tr className="border-b border-white/10">
                  <th className="p-3 text-start">#</th>
                  {res.parent && <th className="p-3 text-start">{res.parent.field}</th>}
                  <th className="p-3 text-start">{res.title}</th>
                  <th className="p-3 text-start">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className="border-b border-white/5 hover:bg-white/5">
                    <td className="p-3 text-cream/60">{r.id}</td>
                    {res.parent && <td className="p-3">{String(r[res.parent.field])}</td>}
                    <td className="max-w-md truncate p-3" dir="auto">{String(r[res.title] ?? '')}</td>
                    <td className="space-x-1 p-3 whitespace-nowrap rtl:space-x-reverse">
                      <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={() => setEditing(r)}>{t('edit')}</button>
                      <button
                        className="btn btn-danger !px-2 !py-1 text-xs"
                        onClick={async () => {
                          if (!window.confirm(t('confirmDelete'))) return;
                          try {
                            await adminApi.remove(res.key, r.id);
                            rows.reload();
                          } catch (e) {
                            setError(e instanceof ApiError ? e.message : String(e));
                          }
                        }}
                      >
                        {t('delete')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {list.length === 0 && <p className="p-6 text-center text-cream/60">{t('empty')}</p>}
          </div>
        )}
      </DataView>
      {editing && (
        <ContentForm
          res={res}
          row={editing === 'new' ? null : editing}
          parentId={parentId}
          parents={parents.data ?? []}
          parentLabel={parentLabel}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); rows.reload(); }}
        />
      )}
    </div>
  );
}

function ContentForm({ res, row, parentId, parents, parentLabel, onClose, onSaved }: {
  res: ResourceDef; row: Row | null; parentId?: number; parents: Row[]; parentLabel: (r: Row) => string; onClose: () => void; onSaved: () => void;
}) {
  const { t } = useI18n();
  const initial = useMemo(() => {
    const v: Record<string, string | boolean> = {};
    for (const f of res.fields) {
      const raw = row?.[f.name];
      if (f.type === 'bool') v[f.name] = raw === undefined ? true : Boolean(raw);
      else if (f.type === 'json') v[f.name] = JSON.stringify(raw ?? (f.name === 'options' ? [{ ar: '', en: '' }, { ar: '', en: '' }] : f.name === 'scenes' ? [] : {}), null, 2);
      else if (f.type === 'select') v[f.name] = String(raw ?? f.options![0]);
      else v[f.name] = raw === undefined || raw === null ? '' : String(raw);
    }
    if (res.parent) v[res.parent.field] = String(row?.[res.parent.field] ?? parentId ?? parents[0]?.id ?? '');
    return v;
  }, [res, row, parentId, parents]);
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const body: Record<string, unknown> = {};
    try {
      for (const f of res.fields) {
        const v = values[f.name];
        if (f.type === 'number') body[f.name] = v === '' ? null : Number(v);
        else if (f.type === 'json') body[f.name] = JSON.parse(String(v));
        else if (f.type === 'bool') body[f.name] = Boolean(v);
        else body[f.name] = v === '' && !f.required ? null : v;
        if (body[f.name] === null && !row) delete body[f.name];
      }
      if (res.parent) body[res.parent.field] = Number(values[res.parent.field]);
    } catch {
      setError('JSON ✗');
      return;
    }
    setBusy(true);
    try {
      if (row) await adminApi.update(res.key, row.id, body);
      else await adminApi.create(res.key, body);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const set = (k: string, v: string | boolean) => setValues((p) => ({ ...p, [k]: v }));

  return (
    <Modal open onClose={onClose} title={`${row ? t('edit') : t('create')} · ${res.label}`}>
      <form onSubmit={submit} className="space-y-3">
        {res.parent && (
          <label className="block text-xs text-cream/60">
            {res.parent.field}
            <select className="input mt-1" value={String(values[res.parent.field])} onChange={(e) => set(res.parent!.field, e.target.value)}>
              {parents.map((p) => <option key={p.id} value={p.id}>#{p.id} {parentLabel(p)}</option>)}
            </select>
          </label>
        )}
        {res.fields.map((f) => (
          <label key={f.name} className="block text-xs text-cream/60">
            {f.name}
            {f.type === 'textarea' || f.type === 'json' ? (
              <textarea className={`input mt-1 ${f.type === 'json' ? 'font-mono text-xs' : ''}`} dir={f.type === 'json' ? 'ltr' : 'auto'} rows={f.type === 'json' ? 6 : 3} value={String(values[f.name])} onChange={(e) => set(f.name, e.target.value)} required={f.required} />
            ) : f.type === 'bool' ? (
              <input type="checkbox" className="ms-2" checked={Boolean(values[f.name])} onChange={(e) => set(f.name, e.target.checked)} />
            ) : f.type === 'select' ? (
              <select className="input mt-1" value={String(values[f.name])} onChange={(e) => set(f.name, e.target.value)}>
                {f.options!.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input className="input mt-1" dir="auto" type={f.type === 'number' ? 'number' : 'text'} value={String(values[f.name])} onChange={(e) => set(f.name, e.target.value)} required={f.required && f.type !== 'number'} />
            )}
          </label>
        ))}
        {res.key === 'videos' && <MediaUpload onUploaded={(p) => { set('file_path', p); set('kind', 'file'); }} />}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('cancel')}</button>
          <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}

function MediaUpload({ onUploaded }: { onUploaded: (path: string) => void }) {
  const { t } = useI18n();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <label className="block text-xs text-cream/60">
      {t('upload')} (mp4 / webm)
      <input
        type="file"
        accept="video/mp4,video/webm"
        className="mt-1 block text-sm"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setMsg('…');
          try {
            const r = await adminApi.uploadMedia(file);
            onUploaded(r.file_path);
            setMsg(`✓ ${r.file_path}`);
          } catch (err) {
            setMsg(String(err));
          }
        }}
      />
      {msg && <span className="mt-1 block">{msg}</span>}
    </label>
  );
}
