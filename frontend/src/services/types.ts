// Types mirroring the FastAPI/Pydantic schemas (see backend/app/schemas).

export interface Avatar { id: number; code: string; name_ar: string; name_en: string; emoji: string; color: string }
export interface Symbol { code: string; emoji: string }
export interface LoginOptions { avatars: Avatar[]; symbols: Symbol[] }

export interface SessionUser {
  id: number; username: string; display_name: string; role: 'student' | 'admin';
  preferred_language: 'ar' | 'en'; grade_id: number | null; grade_number: number | null; avatar: Avatar | null;
}
export interface LoginOut { user: SessionUser; access_token: string; expires_at: string }

export interface Grade { id: number; number: number; name_ar: string; name_en: string; color: string }
export interface Subject {
  id: number; grade_id: number; code: string; name_ar: string; name_en: string; icon: string; color: string;
  order_index: number; lessons_count: number; completed_count: number; mastery: number;
}
export interface LessonBrief {
  id: number; subject_id: number; title_ar: string; title_en: string; summary_ar: string; summary_en: string;
  order_index: number; difficulty: number; status: string | null; best_percent: number | null;
}
export interface Content { id: number; order_index: number; kind: 'text' | 'tip' | 'example'; body_ar: string; body_en: string }
export interface Scene { icon: string; text_ar: string; text_en: string }
export interface Video { id: number; title_ar: string; title_en: string; kind: 'scene' | 'file' | 'cartoon'; file_path: string | null; scenes: Scene[]; duration_sec: number }
export interface LessonDetail extends LessonBrief { subject: Subject; contents: Content[]; videos: Video[] }
export interface QuestionPublic { id: number; prompt_ar: string; prompt_en: string; options: { ar: string; en: string }[]; difficulty: number; skill_id: number | null }
export interface Activity {
  id: number; lesson_id: number; title_ar: string; title_en: string; activity_type: string;
  instructions_ar: string; instructions_en: string; pass_percent: number; recommended_difficulty: number; questions: QuestionPublic[];
}
export interface AnswerFeedback { question_id: number; selected_index: number; correct_index: number; is_correct: boolean; explanation_ar: string; explanation_en: string }
export interface Achievement { code: string; title_ar: string; title_en: string; icon: string; earned_at?: string }
export interface AssessmentResult {
  result_id: number; score: number; total: number; percent: number; passed: boolean; points_earned: number;
  answers: AnswerFeedback[]; skills: { skill_id: number; name_ar: string; name_en: string; before: number; after: number }[];
  new_achievements: Achievement[];
}
export interface ResultSummary { id: number; activity_id: number; lesson_id: number; score: number; total: number; percent: number; passed: boolean; created_at: string }
export interface Progress {
  lessons_completed: number; lessons_total: number; average_percent: number;
  subjects: { subject_id: number; name_ar: string; name_en: string; icon: string; color: string; lessons_total: number; lessons_completed: number; mastery: number }[];
  skills: { skill_id: number; code: string; name_ar: string; name_en: string; subject_id: number; mastery: number; attempts: number; correct: number }[];
  recent_results: ResultSummary[];
}
export interface PathStep {
  order_index: number; status: 'review' | 'next' | 'upcoming' | 'done'; mastery: number; reason_ar: string; reason_en: string;
  lesson: LessonBrief; subject_name_ar: string; subject_name_en: string; subject_icon: string;
}
export interface Recommendation { id: number; rec_type: string; target_type: 'lesson' | 'game' | 'lab' | 'book'; target_id: number; message_ar: string; message_en: string; priority: number }
export interface LearningPath { version: number; generated_at: string; focus_ar: string; focus_en: string; steps: PathStep[]; recommendations: Recommendation[] }

export interface Game { id: number; subject_id: number; lesson_id: number | null; title_ar: string; title_en: string; game_type: 'quick_math' | 'memory' | 'word_order' | 'constellation' | 'phonics'; config: Record<string, unknown>; points: number; building_slot: number | null }
export interface Experiment { id: number; lab_id: number; title_ar: string; title_en: string; goal_ar: string; goal_en: string; config: Record<string, unknown>; order_index: number }
export interface Lab { id: number; code: string; lab_type: 'circuit' | 'density' | 'plant' | 'book3d' | 'tracing' | 'mathlab' | 'sort'; title_ar: string; title_en: string; description_ar: string; description_en: string; min_grade: number; max_grade: number; experiments?: Experiment[] }
export interface BookPage { id: number; page_number: number; title_ar: string; title_en: string; body_ar: string; body_en: string; icon: string }
export interface Book { id: number; subject_code: string; min_grade: number; max_grade: number; title_ar: string; title_en: string; cover_color: string; pages?: BookPage[] }
export interface Reward { id: number; points_earned: number; new_achievements: Achievement[] }

export interface Passport {
  passport_number: string; level: number; points: number; next_level_points: number; lessons_completed: number;
  labs_completed: number; games_played: number; streak_days: number; last_activity_date: string | null; issued_at: string;
  student_name: string; grade_name_ar: string; grade_name_en: string; avatar_emoji: string; achievements: Achievement[];
  stamps: { subject_id: number; name_ar: string; name_en: string; icon: string; color: string; done: number; total: number; stamped: boolean }[];
}
export interface MentorMessage { id: number; sender: 'student' | 'mentor'; text: string; meta: { intent?: string; engine?: 'llm' | 'rules'; links?: { type: string; id: number; title_ar: string; title_en: string }[]; suggestions?: string[]; found?: boolean; sources?: { kind: string; label: string; title: string; lesson_id: number | null }[]; grounded?: { kind: string; label: string; title: string; quote: string } }; created_at: string }

// ---- admin ----
export interface StudentAdmin {
  id: number; profile_id: number; username: string; display_name: string; is_active: boolean; locked: boolean;
  grade_id: number; grade_number: number; avatar_id: number; avatar_emoji: string; school_name: string | null;
  created_at: string; last_login_at: string | null; points: number; level: number; lessons_completed: number; average_percent: number;
}
export interface AdminLog { id: number; admin_user_id: number | null; action: string; entity_type: string; entity_id: number | null; details: Record<string, unknown>; created_at: string }
export interface Dashboard {
  totals: Record<string, number>; average_percent: number;
  activity_last_7_days: { date: string; attempts: number; average: number }[];
  students_per_grade: { grade_id: number; number: number; name_ar: string; name_en: string; students: number }[];
  weakest_skills: { skill_id: number; name_ar: string; name_en: string; mastery: number; students: number }[];
  top_students: { name: string; username: string; points: number; level: number }[];
  recent_feedback: { id: number; rating: number; comment: string; lesson: string | null; student: string; created_at: string }[];
  recent_logs: AdminLog[];
}
export interface Setting { key: string; value: string; description: string; updated_at: string }
