# PalMind – Database Schema & ERD

SQLite (file `data/database/palmind.db`), managed with **SQLAlchemy 2** models
(`backend/app/models/`) and **Alembic** migrations (`backend/migrations/versions/`).
Foreign keys are enforced (`PRAGMA foreign_keys=ON`) and WAL journaling is enabled.

## Tables (33)

| Area | Tables |
|---|---|
| Identity | `users`, `student_profiles`, `avatars`, `avatar_authentication`, `revoked_tokens` |
| Curriculum | `grades`, `subjects`, `lessons`, `learning_content`, `educational_videos`, `interactive_activities`, `questions`, `learning_skills` |
| Activities | `educational_games`, `virtual_labs`, `lab_experiments`, `educational_books`, `book_pages` |
| Student data | `student_answers`, `assessment_results`, `student_skill_progress`, `lesson_progress`, `game_results`, `lab_results` |
| Adaptive engine | `adaptive_learning_paths`, `adaptive_path_steps`, `learning_recommendations` |
| Engagement | `learning_feedback`, `mentor_messages`, `learning_passports`, `passport_achievements` |
| Administration | `admin_activity_logs`, `system_settings` |

All 23 tables requested in the specification exist with the same names; extra tables
(`grades`, `questions`, `book_pages`, `lesson_progress`, `game_results`, `lab_results`,
`adaptive_path_steps`, `mentor_messages`, `revoked_tokens`, `educational_books`) normalise data that
would otherwise be stored as JSON blobs.

## Key constraints

| Constraint | Purpose |
|---|---|
| `users.username` UNIQUE | one login name per account |
| `student_profiles.user_id` UNIQUE | a user has at most one student profile |
| `avatar_authentication.user_id` UNIQUE | one picture-password per student |
| `subjects (grade_id, code)` UNIQUE | a subject code appears once per grade |
| `learning_skills.code` UNIQUE | skills are globally addressable (`g5.math.fracadd`) |
| `student_skill_progress (student_id, skill_id)` UNIQUE | one mastery row per student × skill |
| `lesson_progress (student_id, lesson_id)` UNIQUE | one progress row per student × lesson |
| `learning_passports.student_id` / `.passport_number` UNIQUE | one passport per student |
| `passport_achievements (passport_id, code)` UNIQUE | an achievement is earned once |
| `book_pages (book_id, page_number)` UNIQUE | page ordering |
| `assessment_results.client_ref`, `game_results.client_ref`, `lab_results.client_ref` UNIQUE | idempotent offline sync |
| Indexes | every FK column used in filters, `ix_lessons_subject_order`, `ix_results_student_created`, `admin_activity_logs.created_at` |

`ON DELETE CASCADE` removes a student's answers/results/progress/passport with the account,
and a subject's lessons/content/questions with the subject. `RESTRICT` prevents deleting a
grade or avatar still in use; `SET NULL` keeps history when a referenced lesson/skill is deleted.

## ERD

```mermaid
erDiagram
    users ||--o| student_profiles : "has (if student)"
    users ||--o| avatar_authentication : "logs in with"
    users ||--o{ admin_activity_logs : "performs (admin)"
    avatars ||--o{ student_profiles : "represents"
    avatars ||--o{ avatar_authentication : "secret part"
    grades ||--o{ student_profiles : "enrols"
    grades ||--o{ subjects : "contains"
    subjects ||--o{ lessons : "contains"
    subjects ||--o{ learning_skills : "defines"
    subjects ||--o{ educational_games : "offers"
    lessons ||--o{ learning_content : "has"
    lessons ||--o{ educational_videos : "has"
    lessons ||--o{ interactive_activities : "has"
    lessons ||--o{ educational_games : "linked game"
    interactive_activities ||--o{ questions : "asks"
    learning_skills ||--o{ questions : "measured by"
    virtual_labs ||--o{ lab_experiments : "contains"
    educational_books ||--o{ book_pages : "contains"

    student_profiles ||--o{ assessment_results : "takes"
    assessment_results ||--o{ student_answers : "contains"
    questions ||--o{ student_answers : "answered in"
    student_profiles ||--o{ student_skill_progress : "masters"
    learning_skills ||--o{ student_skill_progress : "tracked"
    student_profiles ||--o{ lesson_progress : "progresses"
    student_profiles ||--o{ game_results : "plays"
    student_profiles ||--o{ lab_results : "experiments"
    lab_experiments ||--o{ lab_results : "recorded"
    student_profiles ||--o| adaptive_learning_paths : "follows"
    adaptive_learning_paths ||--o{ adaptive_path_steps : "ordered steps"
    lessons ||--o{ adaptive_path_steps : "scheduled"
    student_profiles ||--o{ learning_recommendations : "receives"
    student_profiles ||--o{ learning_feedback : "gives"
    student_profiles ||--o{ mentor_messages : "chats"
    student_profiles ||--o| learning_passports : "owns"
    learning_passports ||--o{ passport_achievements : "stamped with"

    users {
        int id PK
        string username UK
        string role
        string password_hash
        int failed_login_attempts
        datetime locked_until
    }
    student_profiles {
        int id PK
        int user_id FK,UK
        int grade_id FK
        int avatar_id FK
    }
    avatar_authentication {
        int id PK
        int user_id FK,UK
        int avatar_id FK
        string secret_hash
    }
    grades {
        int id PK
        int number UK
    }
    subjects {
        int id PK
        int grade_id FK
        string code
    }
    lessons {
        int id PK
        int subject_id FK
        int order_index
        bool is_published
    }
    questions {
        int id PK
        int activity_id FK
        int skill_id FK
        json options
        int correct_index
        int difficulty
    }
    assessment_results {
        int id PK
        int student_id FK
        int activity_id FK
        float percent
        string client_ref UK
    }
    student_skill_progress {
        int id PK
        int student_id FK
        int skill_id FK
        float mastery
    }
    learning_passports {
        int id PK
        int student_id FK,UK
        string passport_number UK
        int points
        int level
    }
```

## Migrations

```powershell
cd backend
alembic upgrade head          # create / upgrade the schema
alembic revision --autogenerate -m "describe change"   # after editing models
alembic downgrade -1          # roll back one step
```
The initial migration is `backend/migrations/versions/20261124_0001_initial_schema.py`.
The test-suite builds its database by running these real migrations.
