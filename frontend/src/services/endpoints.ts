/** Typed REST endpoints (one place that knows the backend's URL map). */
import { apiGet, apiPostQueueable, apiSend } from './api';
import type * as T from './types';

export const authApi = {
  options: () => apiGet<T.LoginOptions>('/api/auth/login-options'),
  studentLogin: (body: { username: string; avatar_id: number; symbols: string[] }) =>
    apiSend<T.LoginOut>('/api/auth/student-login', 'POST', body),
  adminLogin: (body: { username: string; password: string }) => apiSend<T.LoginOut>('/api/auth/admin-login', 'POST', body),
  logout: () => apiSend<void>('/api/auth/logout', 'POST'),
  me: () => apiGet<T.SessionUser>('/api/auth/me', { cache: false }),
};

export const setupApi = {
  status: () => apiGet<{ needs_admin: boolean; allowed_here: boolean }>('/api/setup/status', { cache: false }),
  createAdmin: (body: { username: string; display_name: string; password: string; demo_student: boolean }) =>
    apiSend<{ username: string; demo_student: string | null; recovery_codes: string[] }>('/api/setup/admin', 'POST', body),
};

/** «نسيت كلمة السر؟»: one-time recovery codes (PalMind is offline: no e-mail or SMS). */
export const recoveryApi = {
  recover: (body: { username: string; code: string; new_password: string }) =>
    apiSend<{ ok: boolean; codes_left: number }>('/api/auth/admin-recover', 'POST', body),
  status: () => apiGet<{ remaining: number; total: number }>('/api/admin/recovery-codes', { cache: false }),
  create: (current_password: string) => apiSend<{ codes: string[] }>('/api/admin/recovery-codes', 'POST', { current_password }),
};

export const studentApi = {
  me: () => apiGet<T.SessionUser>('/api/students/me'),
  updateMe: (body: { display_name?: string; preferred_language?: 'ar' | 'en' }) => apiSend<T.SessionUser>('/api/students/me', 'PUT', body),
  progress: () => apiGet<T.Progress>('/api/students/me/progress'),
  grades: () => apiGet<T.Grade[]>('/api/grades'),
  subjects: () => apiGet<T.Subject[]>('/api/subjects'),
  subject: (id: number) => apiGet<T.Subject>(`/api/subjects/${id}`),
  lessons: (subjectId: number) => apiGet<T.LessonBrief[]>(`/api/subjects/${subjectId}/lessons`),
  lesson: (id: number) => apiGet<T.LessonDetail>(`/api/lessons/${id}`),
  activities: (lessonId: number) => apiGet<T.Activity[]>(`/api/lessons/${lessonId}/activities`),
  submitAssessment: (body: { activity_id: number; answers: { question_id: number; selected_index: number; time_ms: number }[] }) =>
    apiPostQueueable<T.AssessmentResult>('/api/assessments/submit', body, 'quiz'),
  results: () => apiGet<T.ResultSummary[]>('/api/assessments/results'),
  path: () => apiGet<T.LearningPath>('/api/adaptive-learning/path'),
  refreshPath: () => apiSend<T.LearningPath>('/api/adaptive-learning/update', 'POST'),
  dismissRec: (id: number) => apiSend<void>(`/api/adaptive-learning/recommendations/${id}/dismiss`, 'POST'),
  games: () => apiGet<T.Game[]>('/api/games'),
  game: (id: number) => apiGet<T.Game>(`/api/games/${id}`),
  gameResult: (id: number, body: { score: number; max_score: number; duration_sec: number }) =>
    apiPostQueueable<T.Reward>(`/api/games/${id}/results`, body, 'game'),
  labs: () => apiGet<T.Lab[]>('/api/labs'),
  lab: (id: number) => apiGet<T.Lab>(`/api/labs/${id}`),
  labResult: (id: number, body: { experiment_id: number; observations: Record<string, unknown>; conclusion: string; success: boolean }) =>
    apiPostQueueable<T.Reward>(`/api/labs/${id}/results`, body, 'lab'),
  books: () => apiGet<T.Book[]>('/api/books'),
  book: (id: number) => apiGet<T.Book>(`/api/books/${id}`),
  passport: () => apiGet<T.Passport>('/api/passport'),
  mentorHistory: () => apiGet<T.MentorMessage[]>('/api/mentor/messages'),
  mentorAsk: (message: string, language: 'ar' | 'en') =>
    apiSend<{ question: T.MentorMessage; reply: T.MentorMessage }>('/api/mentor/ask', 'POST', { message, language }),
  feedback: (body: { lesson_id?: number; rating: number; comment: string }) => apiSend('/api/feedback', 'POST', body),
  explainMistake: (question_id: number, language: 'ar' | 'en') =>
    apiSend<{ text: string; engine: 'llm' | 'rules' }>('/api/mentor/explain', 'POST', { question_id, language }),
};

export const adminApi = {
  dashboard: () => apiGet<T.Dashboard>('/api/admin/dashboard', { cache: false }),
  students: (q = '', gradeId?: number) =>
    apiGet<T.StudentAdmin[]>(`/api/admin/students?q=${encodeURIComponent(q)}${gradeId ? `&grade_id=${gradeId}` : ''}`, { cache: false }),
  createStudent: (body: Record<string, unknown>) => apiSend<T.StudentAdmin>('/api/admin/students', 'POST', body),
  updateStudent: (id: number, body: Record<string, unknown>) => apiSend<T.StudentAdmin>(`/api/admin/students/${id}`, 'PUT', body),
  deleteStudent: (id: number) => apiSend<void>(`/api/admin/students/${id}`, 'DELETE'),
  studentProgress: (id: number) => apiGet<T.Progress>(`/api/admin/students/${id}/progress`, { cache: false }),
  logs: () => apiGet<T.AdminLog[]>('/api/admin/logs', { cache: false }),
  settings: () => apiGet<T.Setting[]>('/api/admin/settings', { cache: false }),
  saveSetting: (key: string, value: string) => apiSend<T.Setting>(`/api/admin/settings/${key}`, 'PUT', { value }),
  feedback: () => apiGet<Record<string, unknown>[]>('/api/admin/feedback', { cache: false }),
  mentorChats: (id: number) => apiGet<T.MentorMessage[]>(`/api/admin/students/${id}/mentor`, { cache: false }),
  suggestQuestions: (activity_id: number, count = 3) =>
    apiSend<{ drafts: Record<string, unknown>[]; model: string }>('/api/admin/ai/suggest-questions', 'POST', { activity_id, count }),
  grades: () => apiGet<T.Grade[]>('/api/grades', { cache: false }),
  options: () => apiGet<T.LoginOptions>('/api/auth/login-options', { cache: false }),
  list: <R>(resource: string, parentId?: number) =>
    apiGet<R[]>(`/api/admin/content/${resource}${parentId ? `?parent_id=${parentId}` : ''}`, { cache: false }),
  create: <R>(resource: string, body: Record<string, unknown>) => apiSend<R>(`/api/admin/content/${resource}`, 'POST', body),
  update: <R>(resource: string, id: number, body: Record<string, unknown>) => apiSend<R>(`/api/admin/content/${resource}/${id}`, 'PUT', body),
  remove: (resource: string, id: number) => apiSend<void>(`/api/admin/content/${resource}/${id}`, 'DELETE'),
  uploadMedia: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/admin/media', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-PalMind-Client': 'web' } });
    if (!res.ok) throw new Error((await res.json()).detail ?? 'upload failed');
    return (await res.json()) as { file_path: string; bytes: number };
  },
};
