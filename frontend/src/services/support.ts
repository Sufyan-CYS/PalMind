/** Return-to-school support, local-AI tools, teacher class view and offline sync. */
import { ApiError, apiGet, apiSend } from './api';
import type { Achievement } from './types';

export interface PublicQuestion {
  id: number; prompt_ar: string; prompt_en: string; options: { ar: string; en: string }[]; difficulty: number;
}
export interface PlanStep { grade: number; subject_id: number; name_ar: string; name_en: string; icon: string; lessons: number }
export interface PlacementStatus {
  enrolled_grade: number;
  subjects: { subject_code: string; done: boolean; placed_level: number | null }[];
  needs_placement: boolean;
  plan: { subject_code: string; placed_level: number; enrolled_grade: number; steps: PlanStep[] }[];
}
export type PlacementStepResult =
  | { done: false; question: PublicQuestion; asked: number; max: number }
  | { done: true; placed_level: number; enrolled_grade: number; asked: number; gap: number; new_achievements: Achievement[] };

export type Mood = 'happy' | 'calm' | 'tired' | 'sad' | 'angry' | 'worried';
export interface ClassTree {
  grade_name_ar: string; grade_name_en: string; points: number; members: number; stage: number; max_stage: number;
  next_stage_points: number | null; my_points: number; olives: number;
}
export interface NotebookResult { seen: string; matches: boolean; stars: number; feedback_ar: string; model_ok: boolean }
export interface StudentCard { t: 'palmind-card'; v: 1; u: string; n: string; g: number; pts: number; lvl: number; ls: number; ach: string[]; pl: Record<string, number> }

export interface ClassSkill { id: number; name_ar: string; name_en: string; subject_code: string; subject_ar: string; subject_en: string }
export interface ClassOverview {
  grade: { number: number; name_ar: string; name_en: string };
  skills: ClassSkill[];
  students: { user_id: number; name: string; cells: (number | null)[]; placement: Record<string, number> }[];
  remediation_groups: { skill: ClassSkill; students: { user_id: number; name: string; mastery: number }[]; buddies?: { user_id: number; name: string; mastery: number }[] }[];
}
export interface Worksheet {
  skill: { id: number; name_ar: string; name_en: string; subject_ar: string; subject_en: string };
  grade_number: number;
  questions: { n: number; prompt_ar: string; prompt_en: string; options: { ar: string; en: string }[]; answer_index: number }[];
}
export interface WellbeingOverview {
  since: string; totals: Record<Mood, number>;
  alerts: { user_id: number; name: string; low: number; days: number; last: string }[];
}
export interface PdfPages { token: string; pages: { page: number; chars: number; scanned: boolean; preview: string }[] }
export interface CartoonLine { speaker: 'owl' | 'noor' | 'sami'; say_ar: string; say_en: string; bg?: string }
export interface DraftQuestion {
  prompt_ar: string; prompt_en: string; options: { ar: string; en: string }[]; correct_index: number; difficulty: number;
  explanation_ar: string; explanation_en: string;
}
export interface LessonDraft {
  title_ar: string; title_en: string; summary_ar: string; summary_en: string; explain_ar: string; explain_en: string;
  cartoon: CartoonLine[]; questions: DraftQuestion[]; source?: 'ai' | 'rules' | 'empty'; source_text?: string;
}
export interface SyncStats { students_created: number; students_updated: number; records_merged: number; skipped: number }

async function upload<T>(path: string, fields: Record<string, string | Blob>): Promise<T> {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v instanceof Blob) fd.append(k, v, v instanceof File ? v.name : 'upload');
    else fd.append(k, v);
  }
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-PalMind-Client': 'web' } });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof body.detail === 'string' ? body.detail : `HTTP ${res.status}`, body.detail);
  return body as T;
}

/** Shrink a camera photo before upload (the vision model reads ~900px anyway). */
export async function shrinkImage(file: Blob, max = 1024): Promise<Blob> {
  if (typeof createImageBitmap === 'undefined') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.85));
  } catch {
    return file;
  }
}

export const supportApi = {
  placementStatus: () => apiGet<PlacementStatus>('/api/placement/status', { cache: false }),
  placementNext: (subject_code: string, answers: { question_id: number; selected_index: number }[]) =>
    apiSend<PlacementStepResult>('/api/placement/next', 'POST', { subject_code, answers }),
  moodToday: () => apiGet<{ mood: Mood | null }>('/api/wellbeing/today', { cache: false }),
  checkin: (mood: Mood) => apiSend<{ mood: Mood; suggest_calm: boolean }>('/api/wellbeing/checkin', 'POST', { mood }),
  tree: () => apiGet<ClassTree>('/api/class/tree'),
  card: () => apiGet<StudentCard>('/api/me/card'),
  notebookStatus: () => apiGet<{ available: boolean }>('/api/notebook/status', { cache: false }),
  checkNotebook: async (photo: Blob, task: string) =>
    upload<NotebookResult>('/api/notebook/check', { task, image: await shrinkImage(photo) }),
};

export const teacherApi = {
  classOverview: (grade: number, subject?: string) =>
    apiGet<ClassOverview>(`/api/admin/class/${grade}${subject ? `?subject_code=${subject}` : ''}`, { cache: false }),
  worksheet: (grade: number, skillId: number, count = 8) =>
    apiGet<Worksheet>(`/api/admin/class/${grade}/worksheet?skill_id=${skillId}&count=${count}`, { cache: false }),
  wellbeing: () => apiGet<WellbeingOverview>('/api/admin/wellbeing', { cache: false }),
  pdfUpload: (file: File) => upload<PdfPages>('/api/admin/pdf-import', { file }),
  pdfDraft: (token: string, subject_id: number, first_page: number, last_page: number) =>
    apiSend<LessonDraft>('/api/admin/pdf-import/draft', 'POST', { token, subject_id, first_page, last_page }),
  pdfSave: (subject_id: number, draft: LessonDraft) =>
    apiSend<{ lesson_id: number; is_published: boolean }>('/api/admin/pdf-import/lesson', 'POST', { ...draft, subject_id }),
  syncImport: (file: File) => upload<SyncStats>('/api/admin/sync/import', { file }),
  syncExportUrl: (grade?: number) => `/api/admin/sync/export${grade ? `?grade=${grade}` : ''}`,
  serverInfo: () => apiGet<{ urls: string[] }>('/api/admin/server-info', { cache: false }),
};

// ---------------------------------------------------------------- care & reading
export interface JournalEntry { id: number; prompt: string; text: string; has_drawing: boolean; created_at: string }
export interface Passage { id: number; title: string; text: string; words: number; last: { wcpm: number; accuracy: number; at: string } | null }
export interface FluencyResult {
  wcpm: number; accuracy: number; words_total: number; words_correct: number; band: 'on_track' | 'growing' | 'needs_support';
  words: { word: string; status: 'ok' | 'wrong' | 'missing'; heard: string }[]; transcript: string;
}
export interface SafeguardAlert { id: number; student: string; user_id: number; category: 'self_harm' | 'abuse' | 'danger'; excerpt: string; created_at: string; resolved: boolean; note: string }

export const careApi = {
  journalPrompt: () => apiGet<{ prompt: string }>('/api/journal/prompt', { cache: false }),
  journal: () => apiGet<JournalEntry[]>('/api/journal', { cache: false }),
  addJournal: (body: { prompt: string; text: string; drawing_png?: string | null }) => apiSend<JournalEntry>('/api/journal', 'POST', body),
  deleteJournal: (id: number) => apiSend<void>(`/api/journal/${id}`, 'DELETE'),
  drawingUrl: (id: number) => `/api/journal/${id}/drawing`,
  passages: () => apiGet<Passage[]>('/api/reading', { cache: false }),
  readAttempt: (id: number, audio: Blob, durationMs: number) =>
    upload<FluencyResult>(`/api/reading/${id}/attempt`, { duration_ms: String(Math.round(durationMs)), audio: new File([audio], 'reading.webm', { type: audio.type || 'audio/webm' }) }),
  alerts: () => apiGet<SafeguardAlert[]>('/api/admin/safeguarding', { cache: false }),
  resolveAlert: (id: number, note: string) => apiSend<{ ok: boolean }>(`/api/admin/safeguarding/${id}/resolve`, 'POST', { note }),
};

// ---------------------------------------------------------------- teacher reports
export interface ImpactRow {
  user_id: number; name: string; lessons_completed: number; quizzes: number; quiz_start: number | null; quiz_now: number | null;
  wcpm_start: number | null; wcpm_now: number | null; placement: Record<string, { start: number; now: number | null }>;
}
export interface Impact {
  grade: { number: number; name_ar: string; name_en: string };
  summary: { students: number; active: number; lessons_completed: number; quiz_start_avg: number | null; quiz_now_avg: number | null;
    quiz_improved: number; quiz_compared: number; wcpm_start_avg: number | null; wcpm_now_avg: number | null; wcpm_compared: number };
  students: ImpactRow[];
}
export interface WeeklyPlan {
  grade: { number: number; name_ar: string };
  plans: { skill: ClassSkill; students: { user_id: number; name: string; mastery: number }[]; buddies: { user_id: number; name: string; mastery: number }[];
    days: { day: number; title: string; detail: string; lesson_id: number | null }[] }[];
}
export interface LessonPlan { objective: string; warmup: string; steps: string[]; pairs_activity: string; check: string; support: string; closing: string; source: 'ai' | 'template' }
export interface HomeCards { grade: { number: number; name_ar: string }; note: string; cards: { user_id: number; name: string; skills: { name_ar: string; subject_ar: string; activity: string }[] }[] }

export const reportsApi = {
  impact: (g: number) => apiGet<Impact>(`/api/admin/class/${g}/impact`, { cache: false }),
  weekly: (g: number) => apiGet<WeeklyPlan>(`/api/admin/class/${g}/weekly-plan`, { cache: false }),
  homeCards: (g: number) => apiGet<HomeCards>(`/api/admin/class/${g}/home-cards`, { cache: false }),
  lessonPlan: (g: number, skill_id: number) => apiSend<LessonPlan>(`/api/admin/class/${g}/lesson-plan`, 'POST', { skill_id }),
  peerTutor: (userId: number) => apiSend<{ awarded: boolean }>(`/api/admin/class/students/${userId}/peer-tutor`, 'POST'),
};

// ---------------------------------------------------------------- backups of the school's database
export interface BackupInfo { name: string; kind: 'auto' | 'manual' | 'before-restore'; bytes: number; created_at: string }
export interface BackupList { backups: BackupInfo[]; last_auto: BackupInfo | null; every_hours: number; keep: number; folder: string }
export interface UsbDrive { path: string; label: string; free_bytes: number }

export const backupApi = {
  list: () => apiGet<BackupList>('/api/admin/backups', { cache: false }),
  create: () => apiSend<BackupInfo>('/api/admin/backups', 'POST'),
  downloadUrl: (name: string) => `/api/admin/backups/${encodeURIComponent(name)}`,
  usbDrives: () => apiGet<UsbDrive[]>('/api/admin/backups/usb', { cache: false }),
  copyToUsb: (name: string, drive: string, password: string) =>
    apiSend<{ path: string; bytes: number; encrypted: boolean }>('/api/admin/backups/usb', 'POST', { name, drive, password }),
  restore: (file: File, password?: string) =>
    upload<{ students: number; safety_backup: string }>('/api/admin/backups/restore', password ? { file, password } : { file }),
};

// ---------------------------------------------------------------- «شارك مع الصف» (desktop app)
export interface ShareStatus { available: boolean; sharing: boolean; port: number; urls: string[] }
export const shareApi = {
  status: () => apiGet<ShareStatus>('/api/admin/share', { cache: false }),
  set: (on: boolean) => apiSend<ShareStatus>('/api/admin/share', 'POST', { on }),
};

// ---------------------------------------------------------------- literacy & family
export type Domain = 'reading' | 'math';
export interface LevelInfo { level: number; ar: string; en: string }
export interface LevelCards {
  set: 'A' | 'B';
  cards: { letters: string[]; words: string[]; paragraph: string; story: string; numbers_1_9: number[]; numbers_10_99: number[]; subtraction: [number, number][]; division: [number, number] };
  levels: Record<Domain, LevelInfo[]>;
  guide: Record<Domain, string[]>;
}
export interface LevelCell { first: number | null; latest: number | null; checked_at: string | null; count: number }
export interface ClassLevels {
  grade: string; levels: Record<Domain, LevelInfo[]>;
  students: { user_id: number; name: string; reading: LevelCell; math: LevelCell }[];
  distribution: Record<Domain, { first: number[]; latest: number[] }>;
}
export interface ParentMessages { grade: string; since: string; messages: { user_id: number; name: string; lessons_this_week: number; text: string }[]; call_guide: string[]; note: string }
export interface StoryItem { id: number; title: string; level: number; emoji: string; source: string; sentences: string[]; words: number; read: boolean; text?: string; reads?: number }
export interface StoryInput { title: string; level: number; emoji: string; text: string }

export const literacyApi = {
  cards: (set: 'A' | 'B') => apiGet<LevelCards>(`/api/admin/levels/cards?card_set=${set}`, { cache: false }),
  saveLevel: (body: { student_user_id: number; domain: Domain; level: number; card_set: 'A' | 'B' }) =>
    apiSend<{ id: number; level: number; label: string }>('/api/admin/levels', 'POST', body),
  classLevels: (grade: number) => apiGet<ClassLevels>(`/api/admin/levels/${grade}`, { cache: false }),
  parentMessages: (grade: number) => apiGet<ParentMessages>(`/api/admin/class/${grade}/parent-messages`, { cache: false }),
  shelf: () => apiGet<{ suggested_level: number; stories: StoryItem[] }>('/api/stories'),
  story: (id: number) => apiGet<StoryItem>(`/api/stories/${id}`),
  markRead: (id: number, listened: boolean) => apiSend<{ points_earned: number; first_time: boolean }>(`/api/stories/${id}/read`, 'POST', { listened }),
  adminStories: () => apiGet<StoryItem[]>('/api/admin/stories', { cache: false }),
  addStory: (s: StoryInput) => apiSend<StoryItem>('/api/admin/stories', 'POST', s),
  editStory: (id: number, s: StoryInput) => apiSend<StoryItem>(`/api/admin/stories/${id}`, 'PUT', s),
  deleteStory: (id: number) => apiSend<void>(`/api/admin/stories/${id}`, 'DELETE'),
  draftStory: (level: number, topic: string) => apiSend<StoryInput>('/api/admin/stories/draft', 'POST', { level, topic }),
};

// ---------------------------------------------------------------- power save: class devices
export interface DeviceRow {
  user_id: number; name: string; seen: boolean; battery?: number | null; charging?: boolean | null;
  power_save?: boolean; device?: string; minutes_ago?: number; online?: boolean; low?: boolean;
}
export interface ClassDevices { grade: string; devices: DeviceRow[]; low_threshold: number; summary: { online: number; low: number; power_save: number; charging: number } }
export const devicesApi = {
  classDevices: (grade: number) => apiGet<ClassDevices>(`/api/admin/class/${grade}/devices`, { cache: false }),
};
