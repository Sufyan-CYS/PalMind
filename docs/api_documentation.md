# PalMind – REST API

Interactive documentation is generated from the code:

* Swagger UI: **http://localhost:8000/docs** (click *Authorize* and paste the `access_token` from a login response)
* ReDoc: http://localhost:8000/redoc · OpenAPI JSON: http://localhost:8000/openapi.json

## Conventions

* JSON in/out. Validation errors → `422` with Pydantic details.
* Auth: the login endpoints set an **httpOnly, SameSite=Lax** cookie `palmind_session` (browser) and also return
  `access_token` for API clients (`Authorization: Bearer …`).
* Cookie-authenticated `POST/PUT/DELETE` must send `X-PalMind-Client: web` (CSRF defence) → otherwise `403`.
* Roles: `401` not logged in · `403` wrong role / not your grade · `423` account temporarily locked (5 failed logins → 5 min).
* Queueable writes accept an optional `client_ref` (≤64 chars). Re-sending the same `client_ref` returns the original result.

## Endpoints

### Authentication
| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/auth/login-options` | public | avatar gallery + picture-symbol alphabet (no student data) |
| POST | `/api/auth/student-login` | public | `{username, avatar_id, symbols[3-4]}` → session |
| POST | `/api/auth/admin-login` | public | `{username, password}` → session |
| POST | `/api/auth/logout` | any | revokes the token server-side (`revoked_tokens`) |
| GET | `/api/auth/me` | any | current user |
| GET | `/api/health` | public | liveness (used for offline detection) |

### Students
| GET | `/api/students/me` | student | profile |
|---|---|---|---|
| PUT | `/api/students/me` | student | display name / language |
| GET | `/api/students/me/progress` | student | per-subject & per-skill mastery, recent results |

### Subjects & lessons
| GET | `/api/grades` | any | the 12 grades (city buildings) |
|---|---|---|---|
| GET | `/api/subjects?grade_id=` | any | students: only their grade (+ completion & mastery) |
| GET | `/api/subjects/{id}` | any | one subject |
| GET | `/api/subjects/{id}/lessons` | any | lessons with the student's status |
| GET | `/api/lessons/{id}` | any | content blocks + videos (opening starts progress) |
| GET | `/api/lessons/{id}/activities` | any | quizzes **without answers**, adaptively ordered |

### Assessments & adaptive learning
| POST | `/api/assessments/submit` | student | `{activity_id, answers[], client_ref?}` → score, feedback, skill change, points, achievements |
|---|---|---|---|
| GET | `/api/assessments/results?lesson_id=` | student | history |
| GET | `/api/adaptive-learning/path` | student | ordered steps + recommendations |
| POST | `/api/adaptive-learning/update` | student | recompute now |
| POST | `/api/adaptive-learning/recommendations/{id}/dismiss` | student | hide one |

### Games, labs, books
| GET | `/api/games`, `/api/games/{id}` | any | games of my grade |
|---|---|---|---|
| POST | `/api/games/{id}/results` | student | `{score, max_score, duration_sec, client_ref?}` |
| GET | `/api/labs`, `/api/labs/{id}` | any | labs for my grade range, with experiments |
| POST | `/api/labs/{id}/results` | student | `{experiment_id, observations, conclusion, success, client_ref?}` |
| GET | `/api/books`, `/api/books/{id}` | any | 3D books with pages |

### Passport, mentor, feedback
| GET | `/api/passport` | student | passport, stamps, achievements |
|---|---|---|---|
| GET | `/api/passport/achievements` | student | achievements |
| GET | `/api/mentor/messages` | student | conversation |
| POST | `/api/mentor/ask` | student | `{message, language}` → mentor reply with lesson links |
| POST | `/api/feedback` | student | `{lesson_id?, rating 1-5, comment}` |

### Admin (role `admin`)
| GET | `/api/admin/dashboard` | totals, 7-day activity, students per grade, weakest skills, top students, feedback, logs |
|---|---|---|
| GET / POST | `/api/admin/students` | list (`q`, `grade_id`) / create (username, name, grade, avatar, symbols) |
| GET / PUT / DELETE | `/api/admin/students/{id}` | read / update (reset symbols, unlock, deactivate) / delete with all data |
| GET | `/api/admin/students/{id}/progress` | detailed progress |
| GET | `/api/admin/logs` | audit trail |
| GET · PUT | `/api/admin/settings` · `/api/admin/settings/{key}` | system settings |
| POST | `/api/admin/media` | upload local video/image (type & size checked) → `/media/...` |
| GET | `/api/admin/feedback` | all feedback |
| CRUD | `/api/admin/content/{resource}` and `/{resource}/{id}` | `resource` ∈ subjects, lessons, contents, videos, activities, questions, skills, games, labs, experiments, books, pages, avatars. `GET` supports `?parent_id=`. Every write is logged. |

## Example

```bash
curl -s -X POST localhost:8000/api/auth/student-login -H "Content-Type: application/json" \
  -d '{"username":"demo.student","avatar_id":4,"symbols":["sun","olive","book"]}'
```
