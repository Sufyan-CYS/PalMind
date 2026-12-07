"""Authentication + authorization (RBAC) tests."""
from tests.conftest import OTHER, STUDENT, avatar_id, login_student


def test_login_options_expose_no_student_data(client):
    r = client.get("/api/auth/login-options")
    assert r.status_code == 200
    body = r.json()
    assert len(body["avatars"]) == 12 and len(body["symbols"]) == 12
    assert "test.student" not in r.text


def test_student_login_sets_httponly_cookie(client):
    r = client.post("/api/auth/student-login", json={
        "username": STUDENT["username"], "avatar_id": avatar_id(STUDENT["avatar_code"]), "symbols": STUDENT["symbols"]})
    assert r.status_code == 200
    assert r.json()["user"]["role"] == "student"
    assert r.json()["user"]["grade_number"] == 5
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


def test_wrong_avatar_or_symbols_rejected(client):
    good_avatar = avatar_id(STUDENT["avatar_code"])
    wrong_avatar = avatar_id("lion")
    r1 = client.post("/api/auth/student-login", json={
        "username": STUDENT["username"], "avatar_id": wrong_avatar, "symbols": STUDENT["symbols"]})
    r2 = client.post("/api/auth/student-login", json={
        "username": STUDENT["username"], "avatar_id": good_avatar, "symbols": ["sun", "sun", "sun"]})
    assert r1.status_code == 401 and r2.status_code == 401
    # generic message: does not reveal which factor was wrong
    assert r1.json()["detail"] == r2.json()["detail"]


def test_invalid_symbol_payload_is_422(client):
    r = client.post("/api/auth/student-login", json={"username": "x1", "avatar_id": 1, "symbols": ["sun", "hack"]})
    assert r.status_code == 422


def test_lockout_after_repeated_failures(client, admin_headers):
    other_avatar = avatar_id(OTHER["avatar_code"])
    for _ in range(5):
        client.post("/api/auth/student-login", json={
            "username": OTHER["username"], "avatar_id": other_avatar, "symbols": ["key", "key", "key"]})
    r = client.post("/api/auth/student-login", json={
        "username": OTHER["username"], "avatar_id": other_avatar, "symbols": OTHER["symbols"]})
    assert r.status_code == 423  # locked even with the right secret
    # admin unlocks
    users = client.get("/api/admin/students", params={"q": OTHER["username"]}, headers=admin_headers).json()
    assert users[0]["locked"] is True
    client.put(f"/api/admin/students/{users[0]['id']}", json={"unlock": True}, headers=admin_headers)
    assert login_student(client, OTHER)


def test_admin_wrong_password(client):
    r = client.post("/api/auth/admin-login", json={"username": "test.admin", "password": "nope"})
    assert r.status_code == 401


def test_password_is_hashed_in_db():
    from app.database.session import SessionLocal
    from app.models import User
    with SessionLocal() as db:
        admin = db.query(User).filter_by(username="test.admin").one()
        assert admin.password_hash.startswith("pbkdf2_sha256$")
        assert "Test-Admin" not in admin.password_hash


def test_protected_routes_require_auth(client):
    for path in ["/api/students/me", "/api/passport", "/api/admin/dashboard", "/api/subjects"]:
        assert client.get(path).status_code == 401


def test_student_cannot_access_admin(client, student_headers):
    assert client.get("/api/admin/dashboard", headers=student_headers).status_code == 403
    assert client.get("/api/admin/students", headers=student_headers).status_code == 403
    r = client.post("/api/admin/content/subjects", headers=student_headers,
                    json={"grade_id": 1, "code": "hack", "name_ar": "x", "name_en": "x"})
    assert r.status_code == 403


def test_admin_cannot_use_student_endpoints(client, admin_headers):
    assert client.get("/api/passport", headers=admin_headers).status_code == 403


def test_logout_revokes_token(client):
    headers = login_student(client)
    assert client.get("/api/students/me", headers=headers).status_code == 200
    assert client.post("/api/auth/logout", headers=headers).status_code == 204
    assert client.get("/api/students/me", headers=headers).status_code == 401


def test_cookie_session_requires_csrf_header_for_writes(client):
    client.post("/api/auth/student-login", json={
        "username": STUDENT["username"], "avatar_id": avatar_id(STUDENT["avatar_code"]), "symbols": STUDENT["symbols"]})
    # cookie is now stored in the client
    assert client.get("/api/students/me").status_code == 200
    assert client.post("/api/adaptive-learning/update").status_code == 403
    assert client.post("/api/adaptive-learning/update", headers={"X-PalMind-Client": "web"}).status_code == 200


def test_tampered_token_rejected(client, student_headers):
    token = student_headers["Authorization"][:-3] + "abc"
    assert client.get("/api/students/me", headers={"Authorization": token}).status_code == 401
