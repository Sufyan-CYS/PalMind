"""Test fixtures: every test session gets a fresh SQLite file built by the real Alembic migrations."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="palmind-test-"))
os.environ["PALMIND_DATABASE_URL"] = f"sqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["PALMIND_MEDIA_DIR"] = str(_TMP / "media")
os.environ["PALMIND_SECRET_KEY"] = "test-secret-key-not-for-production-0123456789"
os.environ["PALMIND_NO_DOTENV"] = "1"  # never pick up a developer's real .env (API keys) in tests
os.environ["PALMIND_ELEVENLABS_API_KEY"] = ""
os.environ["PALMIND_ELEVENLABS_VOICE_ID"] = ""
os.environ["PALMIND_BACKUP_DIR"] = str(_TMP / "backups")
os.environ["PALMIND_AUTO_BACKUP"] = "0"  # tests make their backups explicitly

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.security import hash_secret, symbols_to_secret  # noqa: E402
from app.database.seed import seed_all  # noqa: E402
from app.database.session import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Avatar, AvatarAuthentication, Grade, StudentProfile, User  # noqa: E402

BACKEND = Path(__file__).resolve().parents[1]
ADMIN_PASSWORD = "Test-Admin-Password-123"
STUDENT = {"username": "test.student", "avatar_code": "fox", "symbols": ["moon", "tree", "key"], "grade": 5}
OTHER = {"username": "other.student", "avatar_code": "cat", "symbols": ["sun", "sun", "fish"], "grade": 2}


@pytest.fixture(scope="session", autouse=True)
def database():
    cfg = Config(str(BACKEND / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND / "migrations"))
    command.upgrade(cfg, "head")
    with SessionLocal() as db:
        seed_all(db)
        db.add(User(username="test.admin", display_name="Test Admin", role="admin",
                    password_hash=hash_secret(ADMIN_PASSWORD)))
        for s in (STUDENT, OTHER):
            avatar = db.query(Avatar).filter_by(code=s["avatar_code"]).one()
            grade = db.query(Grade).filter_by(number=s["grade"]).one()
            u = User(username=s["username"], display_name=s["username"].title(), role="student")
            u.student_profile = StudentProfile(grade_id=grade.id, avatar_id=avatar.id)
            u.avatar_auth = AvatarAuthentication(avatar_id=avatar.id,
                                                 secret_hash=hash_secret(symbols_to_secret(s["symbols"])))
            db.add(u)
        db.commit()
    yield


@pytest.fixture(autouse=True)
def no_real_llm(monkeypatch):
    """Tests never talk to a real Ollama; individual tests install a fake model when needed."""
    from app.services import llm_service
    monkeypatch.setattr(llm_service, "available", lambda: False)
    monkeypatch.setattr(llm_service, "installed", lambda model: False)


@pytest.fixture()
def fake_llm(monkeypatch):
    """Replace the local model with a recorder that returns scripted replies."""
    from app.services import llm_service
    calls: list = []
    replies: list = []

    def chat(messages, **kwargs):
        calls.append({"messages": messages, **kwargs})
        return replies.pop(0) if replies else "رد تجريبي من النموذج"
    monkeypatch.setattr(llm_service, "available", lambda: True)
    monkeypatch.setattr(llm_service, "installed", lambda model: True)
    monkeypatch.setattr(llm_service, "chat", chat)
    return {"calls": calls, "replies": replies}


@pytest.fixture()
def client():
    return TestClient(app)


def avatar_id(code: str) -> int:
    with SessionLocal() as db:
        return db.query(Avatar).filter_by(code=code).one().id


def login_student(client: TestClient, who: dict = STUDENT) -> dict:
    r = client.post("/api/auth/student-login", json={
        "username": who["username"], "avatar_id": avatar_id(who["avatar_code"]), "symbols": who["symbols"]})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def login_admin(client: TestClient) -> dict:
    r = client.post("/api/auth/admin-login", json={"username": "test.admin", "password": ADMIN_PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def student_headers(client):
    return login_student(client)


@pytest.fixture()
def admin_headers(client):
    return login_admin(client)
