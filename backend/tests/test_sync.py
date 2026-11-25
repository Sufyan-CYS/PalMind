"""USB-file sync between servers (export -> merge, idempotent) and the student's QR card."""
import json

from app.services import sync_service
from tests.test_support import _student


def _upload(client, headers, data):
    return client.post("/api/admin/sync/import", headers=headers,
                       files={"file": ("s.json", json.dumps(data, ensure_ascii=False).encode("utf-8"), "application/json")})


def test_export_then_merge_from_another_server(client, admin_headers):
    _student(client, admin_headers, "sync.kid1", 2)
    client.post("/api/wellbeing/checkin", json={"mood": "calm"}, headers=_student(client, admin_headers, "sync.kid2", 2))
    r = client.get("/api/admin/sync/export?grade=2", headers=admin_headers)
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    data = r.json()
    names = [s["username"] for s in data["students"]]
    assert "sync.kid1" in names and "test.student" not in names  # grade 5 is not in a grade-2 export

    # "the other server": a brand-new student + more points + a recitation done elsewhere
    kid1 = next(s for s in data["students"] if s["username"] == "sync.kid1")
    kid1["passport"]["points"] = 777
    kid1["passport"]["achievements"].append({"code": "memorizer", "title_ar": "حافظ متقن", "title_en": "x", "icon": "📜"})
    newcomer = json.loads(json.dumps(kid1))
    newcomer["username"], newcomer["display_name"] = "sync.newcomer", "طالب جديد"
    data["students"].append(newcomer)
    data["checksum"] = sync_service.checksum(data["students"])

    stats = _upload(client, admin_headers, data).json()
    assert stats["students_created"] == 1 and stats["records_merged"] >= 3
    again = _upload(client, admin_headers, data).json()
    assert again["students_created"] == 0 and again["records_merged"] == 0  # idempotent

    users = {u["username"]: u for u in client.get("/api/admin/students?q=sync", headers=admin_headers).json()}
    assert "sync.newcomer" in users
    # the newcomer logs in with the same avatar secret as on the first server
    from tests.conftest import avatar_id
    login = client.post("/api/auth/student-login", json={"username": "sync.newcomer", "avatar_id": avatar_id("owl"),
                                                         "symbols": ["sun", "moon", "star"]})
    assert login.status_code == 200


def test_damaged_or_foreign_files_are_refused(client, admin_headers, student_headers):
    data = client.get("/api/admin/sync/export?grade=2", headers=admin_headers).json()
    data["students"][0]["passport"]["points"] = 99999  # edited without a new checksum
    assert _upload(client, admin_headers, data).status_code == 422
    assert _upload(client, admin_headers, {"format": "other"}).status_code == 422
    bad = client.post("/api/admin/sync/import", headers=admin_headers, files={"file": ("x.json", b"\xff\xfe", "application/json")})
    assert bad.status_code == 422
    # an admin account in the file is never turned into a student
    data = client.get("/api/admin/sync/export?grade=2", headers=admin_headers).json()
    data["students"][0]["username"] = "test.admin"
    data["checksum"] = sync_service.checksum(data["students"])
    assert _upload(client, admin_headers, data).json()["skipped"] == 1
    assert client.get("/api/admin/sync/export", headers=student_headers).status_code == 403


def test_student_qr_card_has_no_secrets(client, student_headers):
    card = client.get("/api/me/card", headers=student_headers).json()
    assert card["t"] == "palmind-card" and card["u"] == "test.student" and card["g"] == 5
    assert "secret" not in json.dumps(card)
