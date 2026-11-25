# PalMind – System Architecture

PalMind is a three-tier, **offline-first** full-stack application. Nothing in the core
system needs the internet or any cloud service.

```mermaid
flowchart LR
  subgraph Device["Student / admin browser"]
    UI["React 18 + TypeScript SPA<br/>(Vite, Tailwind, i18n AR/EN, RTL/LTR)"]
    SW["Service Worker (Workbox)<br/>precached app shell + /media cache"]
    IDB[("IndexedDB<br/>cache: last GET responses<br/>outbox: queued results")]
    UI <--> IDB
    SW -. serves shell offline .-> UI
  end

  subgraph Server["Local server (same PC or school LAN)"]
    API["FastAPI REST API<br/>Pydantic validation · JWT cookie auth · RBAC"]
    SVC["Services<br/>assessment · passport · mentor · admin log"]
    ENG["Adaptive learning engine<br/>Bayesian Knowledge Tracing + path + recommendations"]
    ORM["SQLAlchemy 2 ORM"]
    DB[("SQLite<br/>data/database/palmind.db")]
    MEDIA[["Local media<br/>data/content/media"]]
    API --> SVC --> ENG
    SVC --> ORM --> DB
    API --> MEDIA
  end

  UI -- "HTTPS/HTTP JSON /api/*<br/>httpOnly cookie + X-PalMind-Client" --> API
```

## Layers

| Layer | Folder | Responsibility |
|---|---|---|
| Presentation | `frontend/src/pages`, `features`, `components`, `layouts` | Screens, animated SVG city, games, labs, 3D books, admin UI |
| Client state | `frontend/src/context`, `hooks` | Auth session, connectivity & sync, i18n, data loading states |
| Client services | `frontend/src/services` | Typed REST endpoints, IndexedDB cache + outbox |
| API | `backend/app/api/routes` | REST endpoints, OpenAPI docs |
| Auth | `backend/app/auth`, `core/security.py` | JWT, PBKDF2 hashing, RBAC dependencies, CSRF header, revocation |
| Business logic | `backend/app/services`, `adaptive_learning` | Grading, mastery, learning path, passport, mentor |
| Persistence | `backend/app/models`, `database`, `migrations` | Schema, sessions, seed data, Alembic |

## Request flow: a student submits a quiz

1. `QuizRunner` posts answers (+ a random `client_ref`) to `POST /api/assessments/submit`.
2. FastAPI validates the body (Pydantic), authenticates the cookie, checks the role
   (`require_student`) and that the lesson belongs to the student's grade.
3. `assessment_service` grades answers **on the server** (the client never receives
   `correct_index`), stores `assessment_results` + `student_answers`, updates
   `student_skill_progress` with BKT, `lesson_progress`, and the passport (points, streak, achievements).
4. The adaptive engine regenerates `adaptive_learning_paths`/`adaptive_path_steps` and
   `learning_recommendations`; everything commits in one transaction.
5. If the server is unreachable, step 1 stores the request in the IndexedDB outbox; the
   `ConnectivityProvider` pings `/api/health` every 15 s and replays the outbox. The
   `client_ref` unique constraint makes replays idempotent.

## Adaptive learning engine

* **Mastery** – Bayesian Knowledge Tracing per skill (`P(init)=0.3, P(learn)=0.15, P(slip)=0.1, P(guess)=0.2`), updated by quiz answers and game runs.
* **Path** – lessons of the student's grade ordered: `review` (attempted, mastery < 0.75, weakest first) → `next` (first unstarted lesson per subject) → `upcoming` → `done`.
* **Recommendations** – review the weakest lesson, a game for the focus subject, a lab for the grade, a 3D book for the subject.
* **Difficulty** – question order adapts to the lesson's mastery (easy first when mastery < 0.45).
* **Mentor** – rule-based Arabic/English intent detection (next / weak / progress / motivate / explain) that reads the real path and searches lesson text. No external AI.

## The city UI

`frontend/src/components/city` renders an isometric night city in SVG: 12 grade buildings
(height grows with the grade), a hub with the PalMind logo, library, lab, arcade, passport office and mentor tower,
connected by glowing paths with travelling pulses, walking students, buses on a ring road,
wind turbines, swaying trees, flickering windows and drifting fog. A CSS-transitioned
camera flies to any building; the landing page drives it from scroll position.

## Deployment modes

| Mode | How | Who can use it |
|---|---|---|
| Development | `uvicorn` on :8000 + `vite` on :5173 (proxy `/api`, `/media`) | the PC running both |
| Single local server | `npm run build`, then FastAPI serves `frontend/dist` on :8000 | the PC, or every device on the school **LAN** via `http://<server-ip>:8000` (run uvicorn with `--host 0.0.0.0`) |

> The backend must run on a machine the learners can reach. Using PalMind on several
> devices without internet means hosting the backend on the local network (LAN).
