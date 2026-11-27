"""First-run setup: create the first admin from the computer that runs PalMind.

The desktop app has no console, so the teacher creates the first admin in the browser window.
This only works while there is no admin yet, and only from the machine itself: requests that
came through a proxy or tunnel (e.g. a public Cloudflare link) are refused.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_secret
from app.database.session import get_db
from app.models import User

router = APIRouter(prefix="/api/setup", tags=["Authentication"])

_LOCAL_HOSTS = {"127.0.0.1", "::1", "localhost"}
_PROXY_HEADERS = ("x-forwarded-for", "x-forwarded-host", "x-real-ip", "forwarded", "cf-connecting-ip", "cf-ray")


def is_local_request(request: Request) -> bool:
    client = request.client.host if request.client else ""
    host = (request.headers.get("host") or "").rsplit(":", 1)[0].strip("[]").lower()
    proxied = any(h in request.headers for h in _PROXY_HEADERS)
    return client in _LOCAL_HOSTS and host in _LOCAL_HOSTS and not proxied


def _has_admin(db: Session) -> bool:
    return db.scalar(select(User.id).where(User.role == "admin").limit(1)) is not None


class SetupStatus(BaseModel):
    needs_admin: bool
    allowed_here: bool


class SetupAdminIn(BaseModel):
    username: str = Field(min_length=3, max_length=40, pattern=r"^[A-Za-z0-9._-]+$")
    display_name: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=10, max_length=200)
    demo_student: bool = False


@router.get("/status", response_model=SetupStatus, summary="Does this PalMind still need its first admin?")
def setup_status(request: Request, db: Session = Depends(get_db)):
    return SetupStatus(needs_admin=not _has_admin(db), allowed_here=is_local_request(request))


@router.post("/admin", status_code=201, summary="Create the first admin (only once, only on this computer)")
def create_first_admin(payload: SetupAdminIn, request: Request, response: Response, db: Session = Depends(get_db)):
    if not is_local_request(request):
        raise HTTPException(403, "First-run setup only works on the computer that runs PalMind.")
    if _has_admin(db):
        raise HTTPException(409, "An admin already exists.")
    username = payload.username.lower()
    if db.scalar(select(User.id).where(User.username == username)):
        raise HTTPException(409, "This username is taken.")
    admin = User(username=username, display_name=payload.display_name, role="admin",
                 password_hash=hash_secret(payload.password))
    db.add(admin)
    db.commit()
    demo = None
    if payload.demo_student:
        from app.database.seed import seed_demo_student
        demo = seed_demo_student(db)
    # one-time codes for «نسيت كلمة السر؟» - shown once on the setup page, to print or write down
    from app.services import recovery_service
    codes = recovery_service.generate(db, admin)
    return {"username": username, "demo_student": demo, "recovery_codes": codes}
