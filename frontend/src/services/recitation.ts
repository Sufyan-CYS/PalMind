import { ApiError, apiGet } from './api';
import type { Achievement } from './types';

export interface MemoProgress { level: number; best_score: number; last_score: number; attempts: number; next_review: string | null; due: boolean }
export interface Recitation {
  id: number; subject_id: number; subject_name_ar: string; subject_name_en: string; subject_icon: string; lesson_id: number | null;
  kind: 'quran' | 'poem' | 'text'; title: string; source: string; lines: string[]; has_audio: boolean; progress: MemoProgress;
  attempts?: { id: number; score: number; line_index: number | null; created_at: string }[];
}
export interface RecitationResult {
  attempt_id: number; score: number; transcript: string; feedback: string; points_earned: number;
  words: { word: string; status: 'ok' | 'wrong' | 'missing'; heard: string }[]; extra: string[];
  new_achievements: Achievement[]; progress: MemoProgress;
}

export const recitationApi = {
  list: () => apiGet<Recitation[]>('/api/recitations'),
  get: (id: number) => apiGet<Recitation>(`/api/recitations/${id}`),
  audioUrl: (id: number) => `/api/recitations/${id}/audio`,
  attempt: async (id: number, audio: Blob, line: number | null, lang: 'ar' | 'en'): Promise<RecitationResult> => {
    const fd = new FormData();
    fd.append('audio', audio, 'recitation.webm');
    const qs = new URLSearchParams({ language: lang });
    if (line !== null) qs.set('line_index', String(line));
    let res: Response;
    try {
      res = await fetch(`/api/recitations/${id}/attempt?${qs}`, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-PalMind-Client': 'web' } });
    } catch {
      throw new ApiError(0, 'offline');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, typeof body.detail === 'string' ? body.detail : `HTTP ${res.status}`, body.detail);
    return body as RecitationResult;
  },
};
