"""Admin journey: dashboard, student CRUD, content CRUD, audit log, settings."""
from tests.conftest import avatar_id


def test_dashboard(client, admin_headers):
    r = client.get("/api/admin/dashboard", headers=admin_headers)
    assert r.status_code == 200
    d = r.json()
    from app.database.session import SessionLocal
    from app.models import Lesson
    with SessionLocal() as db:
        lessons = db.query(Lesson).count()
    assert d["totals"]["grades"] == 6 and d["totals"]["lessons"] == lessons > 100  # grade 1 = full textbook curriculum
    assert len(d["activity_last_7_days"]) == 7
    assert len(d["students_per_grade"]) == 6


def test_student_crud_and_new_student_can_login(client, admin_headers):
    payload = {"username": "Sara.K", "display_name": "سارة", "grade_id": 1, "avatar_id": avatar_id("butterfly"),
               "symbols": ["flower", "star", "heart"]}
    r = client.post("/api/admin/students", json=payload, headers=admin_headers)
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    assert r.json()["username"] == "sara.k"
    assert client.post("/api/admin/students", json=payload, headers=admin_headers).status_code == 409

    login = client.post("/api/auth/student-login", json={"username": "sara.k", "avatar_id": avatar_id("butterfly"),
                                                         "symbols": ["flower", "star", "heart"]})
    assert login.status_code == 200

    r = client.put(f"/api/admin/students/{sid}", json={"display_name": "سارة خالد", "grade_id": 2,
                                                       "symbols": ["sun", "moon", "star"]}, headers=admin_headers)
    assert r.json()["display_name"] == "سارة خالد" and r.json()["grade_number"] == 2
    # the old secret no longer works
    old = client.post("/api/auth/student-login", json={"username": "sara.k", "avatar_id": avatar_id("butterfly"),
                                                       "symbols": ["flower", "star", "heart"]})
    assert old.status_code == 401

    assert client.get(f"/api/admin/students/{sid}/progress", headers=admin_headers).status_code == 200
    assert client.delete(f"/api/admin/students/{sid}", headers=admin_headers).status_code == 204
    assert client.get(f"/api/admin/students/{sid}", headers=admin_headers).status_code == 404

    logs = client.get("/api/admin/logs", headers=admin_headers).json()
    actions = [(l["action"], l["entity_type"]) for l in logs]
    assert ("create", "student") in actions and ("delete", "student") in actions


def test_student_validation(client, admin_headers):
    bad = {"username": "x y!", "display_name": "a", "grade_id": 999, "avatar_id": 1, "symbols": ["sun"]}
    assert client.post("/api/admin/students", json=bad, headers=admin_headers).status_code == 422
    unknown_grade = {"username": "valid1", "display_name": "Valid", "grade_id": 999, "avatar_id": 1,
                     "symbols": ["sun", "moon", "star"]}
    assert client.post("/api/admin/students", json=unknown_grade, headers=admin_headers).status_code == 422


def test_content_crud_flow_visible_to_students(client, admin_headers, student_headers):
    me = client.get("/api/students/me", headers=student_headers).json()
    subj = client.post("/api/admin/content/subjects", headers=admin_headers, json={
        "grade_id": me["grade_id"], "code": "history", "name_ar": "التاريخ", "name_en": "History", "icon": "🏛️",
        "color": "#5866A8", "order_index": 9}).json()
    lesson = client.post("/api/admin/content/lessons", headers=admin_headers, json={
        "subject_id": subj["id"], "title_ar": "حضارة كنعان", "title_en": "Canaanite civilization"}).json()
    client.post("/api/admin/content/contents", headers=admin_headers, json={
        "lesson_id": lesson["id"], "body_ar": "نص", "body_en": "Text"})
    act = client.post("/api/admin/content/activities", headers=admin_headers, json={
        "lesson_id": lesson["id"], "title_ar": "اختبار", "title_en": "Quiz"}).json()
    q = client.post("/api/admin/content/questions", headers=admin_headers, json={
        "activity_id": act["id"], "prompt_ar": "سؤال؟", "prompt_en": "Question?",
        "options": [{"ar": "أ", "en": "A"}, {"ar": "ب", "en": "B"}], "correct_index": 1})
    assert q.status_code == 201

    # the student immediately sees the new subject and lesson through the API
    subjects = client.get("/api/subjects", headers=student_headers).json()
    assert any(s["code"] == "history" for s in subjects)
    lessons = client.get(f"/api/subjects/{subj['id']}/lessons", headers=student_headers).json()
    assert lessons[0]["title_en"] == "Canaanite civilization"

    # update + unpublish hides it from students
    r = client.put(f"/api/admin/content/lessons/{lesson['id']}", headers=admin_headers, json={"is_published": False})
    assert r.status_code == 200 and r.json()["is_published"] is False
    assert client.get(f"/api/lessons/{lesson['id']}", headers=student_headers).status_code == 404

    # required fields cannot be nulled; invalid FK is a 409, not a crash
    assert client.put(f"/api/admin/content/lessons/{lesson['id']}", headers=admin_headers,
                      json={"title_ar": None}).status_code == 422
    assert client.post("/api/admin/content/lessons", headers=admin_headers, json={
        "subject_id": 99999, "title_ar": "x", "title_en": "x"}).status_code == 409
    # unique constraint (grade_id, code)
    assert client.post("/api/admin/content/subjects", headers=admin_headers, json={
        "grade_id": me["grade_id"], "code": "history", "name_ar": "x", "name_en": "x"}).status_code == 409

    # cascade delete removes children
    assert client.delete(f"/api/admin/content/subjects/{subj['id']}", headers=admin_headers).status_code == 204
    assert client.get(f"/api/admin/content/lessons/{lesson['id']}", headers=admin_headers).status_code == 404
    assert client.get(f"/api/admin/content/questions/{q.json()['id']}", headers=admin_headers).status_code == 404


def test_settings(client, admin_headers):
    s = client.get("/api/admin/settings", headers=admin_headers).json()
    assert any(x["key"] == "school_name" for x in s)
    r = client.put("/api/admin/settings/school_name", json={"value": "مدرسة القدس"}, headers=admin_headers)
    assert r.json()["value"] == "مدرسة القدس"
    assert client.put("/api/admin/settings/nope", json={"value": "x"}, headers=admin_headers).status_code == 404


def test_media_upload_rejects_bad_types(client, admin_headers):
    r = client.post("/api/admin/media", headers=admin_headers, files={"file": ("evil.exe", b"MZ", "application/octet-stream")})
    assert r.status_code == 422
    r = client.post("/api/admin/media", headers=admin_headers, files={"file": ("clip.mp4", b"\x00\x00", "video/mp4")})
    assert r.status_code == 200 and r.json()["file_path"].startswith("/media/clip-")
