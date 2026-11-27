"""reset-admin-password: a new password for an admin who forgot it (command line / Start menu)."""
from datetime import datetime, timedelta, timezone

import pytest

from app import cli
from app.database.session import SessionLocal
from app.models import AdminActivityLog, User
from tests.conftest import ADMIN_PASSWORD


def _login(client, password):
    return client.post("/api/auth/admin-login", json={"username": "test.admin", "password": password}).status_code


def test_reset_sets_the_new_password_and_clears_a_lockout(client, admin_headers):
    with SessionLocal() as db:
        u = db.query(User).filter_by(username="test.admin").one()
        u.failed_login_attempts, u.locked_until = 5, datetime.now(timezone.utc) + timedelta(minutes=10)
        db.commit()
    try:
        assert cli.reset_admin_password("TEST.ADMIN", "brand-new-pass-123") == "test.admin"
        assert _login(client, "brand-new-pass-123") == 200
        assert _login(client, ADMIN_PASSWORD) == 401
        with SessionLocal() as db:
            u = db.query(User).filter_by(username="test.admin").one()
            assert u.locked_until is None
            assert db.query(AdminActivityLog).filter_by(action="password_reset", entity_id=u.id).count() >= 1
    finally:
        cli.reset_admin_password("test.admin", ADMIN_PASSWORD)  # other tests log in with it
    assert _login(client, ADMIN_PASSWORD) == 200


def test_reset_refuses_short_passwords_and_unknown_admins(admin_headers):
    with pytest.raises(SystemExit):
        cli.reset_admin_password("test.admin", "short")
    with pytest.raises(SystemExit, match="No admin called"):
        cli.reset_admin_password("nobody.here", "long-enough-password")
