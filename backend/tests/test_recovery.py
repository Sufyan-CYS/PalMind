"""«نسيت كلمة السر؟»: one-time recovery codes reset a forgotten admin password, offline."""
from app import cli
from app.database.session import SessionLocal
from app.models import AdminRecoveryCode, User
from tests.conftest import ADMIN_PASSWORD

NEW = "Recovered-Pass-2026"


def _codes(client, headers, password=ADMIN_PASSWORD):
    return client.post("/api/admin/recovery-codes", headers=headers, json={"current_password": password})


def _recover(client, code, password=NEW, username="test.admin"):
    return client.post("/api/auth/admin-recover", json={"username": username, "code": code, "new_password": password})


def test_new_codes_need_the_current_password(client, admin_headers):
    assert _codes(client, admin_headers, "wrong-password-x").status_code == 403
    r = _codes(client, admin_headers)
    assert r.status_code == 200
    codes = r.json()["codes"]
    assert len(codes) == 8 and len(set(codes)) == 8
    assert all(len(c) == 9 and c[4] == "-" and not set(c) & set("01OIL") for c in codes)
    assert client.get("/api/admin/recovery-codes", headers=admin_headers).json() == {"remaining": 8, "total": 8}
    with SessionLocal() as db:  # only hashes are stored
        stored = [r.code_hash for r in db.query(AdminRecoveryCode).all()]
        assert not any(c.replace("-", "") in h for c in codes for h in stored)


def test_a_code_resets_the_password_once(client, admin_headers):
    codes = _codes(client, admin_headers).json()["codes"]
    try:
        r = _recover(client, codes[0].lower().replace("-", " "))  # typed loosely from paper
        assert r.status_code == 200 and r.json()["codes_left"] == 7
        assert client.post("/api/auth/admin-login", json={"username": "test.admin", "password": NEW}).status_code == 200
        assert _recover(client, codes[0], "Another-Pass-2026").status_code == 401  # used already
        assert _recover(client, codes[1], "short").status_code == 422
    finally:
        cli.reset_admin_password("test.admin", ADMIN_PASSWORD)


def test_wrong_codes_lock_the_account(client, admin_headers):
    _codes(client, admin_headers)
    try:
        statuses = [_recover(client, "AAAA-AAAA").status_code for _ in range(6)]
        assert statuses[:5] == [401] * 5 and statuses[5] == 423
    finally:
        cli.reset_admin_password("test.admin", ADMIN_PASSWORD)  # also clears the lock


def test_unknown_admin_and_students_get_the_same_answer(client):
    assert _recover(client, "AAAA-AAAA", username="nobody").status_code == 401
    assert _recover(client, "AAAA-AAAA", username="test.student").status_code == 401


def test_setup_gives_codes_with_the_first_admin(client, monkeypatch):
    from app.api.routes import setup as setup_route
    monkeypatch.setattr(setup_route, "is_local_request", lambda request: True)
    monkeypatch.setattr(setup_route, "_has_admin", lambda db: False)  # as on a new computer
    r = client.post("/api/setup/admin", json={"username": "fresh.teacher", "display_name": "Fresh",
                                              "password": "Fresh-Teacher-2026"})
    try:
        assert r.status_code == 201, r.text
        codes = r.json()["recovery_codes"]
        assert len(codes) == 8
        assert _recover(client, codes[3], NEW, username="fresh.teacher").status_code == 200
    finally:
        with SessionLocal() as db:
            db.query(User).filter_by(username="fresh.teacher").delete()
            db.commit()
