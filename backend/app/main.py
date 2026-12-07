"""PalMind FastAPI application.

Run:  uvicorn app.main:app --reload --port 8000   (from the backend/ folder)
Docs: http://localhost:8000/docs  (Swagger)  -  http://localhost:8000/redoc
"""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import (
    activities,
    admin,
    admin_ai,
    admin_content,
    ai_tools,
    assessments,
    auth,
    backup,
    care,
    catalog,
    devices,
    literacy,
    passport,
    recitation,
    recovery,
    setup,
    share,
    students,
    support,
    sync,
    teacher,
    voice,
)
from app.core.config import FRONTEND_DIST, MEDIA_DIR, settings

TAGS = [
    {"name": "Authentication", "description": "Avatar login for students, password login for admins, logout."},
    {"name": "Students", "description": "The logged-in student's own profile and progress."},
    {"name": "Subjects & Lessons", "description": "Grades (city buildings), subjects, lessons, activities."},
    {"name": "Assessments & Adaptive Learning", "description": "Server-side grading, BKT mastery, learning path."},
    {"name": "Games, Labs & Books", "description": "Educational games, virtual labs and 3D books."},
    {"name": "Passport, Mentor & Feedback", "description": "Learning passport, offline smart mentor, feedback."},
    {"name": "Voice & Local AI", "description": "Offline speech in both directions (Whisper, Piper) and local AI status."},
    {"name": "Recitation & Memorisation", "description": "تسميع: the local AI listens, scores memorisation word by word and schedules reviews."},
    {"name": "Return-to-school support", "description": "Placement test, wellbeing check-ins and the class olive tree."},
    {"name": "Admin", "description": "Dashboard, student management, logs, settings (admin role only)."},
    {"name": "Admin - Local AI", "description": "AI-drafted questions (reviewed before saving) and mentor chat logs."},
    {"name": "Admin - Content CRUD", "description": "Create / read / update / delete all educational content."},
]

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="PalMind - العقل الفلسطيني. Offline-first adaptive learning platform API.",
    openapi_tags=TAGS,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    # The offline books (/books/...) are shown inside PalMind's own lab page, so only they may be framed - by us.
    framing = "SAMEORIGIN" if request.url.path.startswith("/books/") else "DENY"
    response.headers.setdefault("X-Frame-Options", framing)
    response.headers.setdefault("Referrer-Policy", "same-origin")
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


for r in (auth, recovery, setup, backup, share, literacy, devices, students, catalog, assessments, activities, passport, recitation, support, care, sync, ai_tools, voice, admin, teacher, admin_ai, admin_content):
    app.include_router(r.router)


@app.on_event("startup")
def _warm_up_local_ai() -> None:
    """Load the local language model in the background so the first mentor question is fast."""
    import os
    import threading

    from app.services import llm_service
    if os.getenv("PALMIND_AI_WARMUP", "1") == "1":
        threading.Thread(target=llm_service.warm_up, daemon=True).start()


@app.on_event("startup")
def _start_auto_backups() -> None:
    """Back up the school's database at start-up and then once a day (data/backups)."""
    from app.services import backup_service
    backup_service.start_auto_backups()


@app.get("/api/health",tags=["Authentication"], summary="Liveness check (used by the frontend's offline detector)")
def health():
    return {"status": "ok", "app": "PalMind"}


MEDIA_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=MEDIA_DIR), name="media")

# Optional: serve the built frontend from the same local server (single-process LAN deployment).
if (FRONTEND_DIST / "index.html").exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        candidate = (FRONTEND_DIST / full_path).resolve()
        if full_path and candidate.is_file() and FRONTEND_DIST.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
