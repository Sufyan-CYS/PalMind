"""Recitation (تسميع): word alignment, scoring, spaced repetition and the API (speech model stubbed)."""
from datetime import date, timedelta

from app.services import recitation_service as rs
from app.services import voice_service
from tests.conftest import avatar_id

FATIHA_2 = "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ"


def test_normalize_ignores_diacritics_and_hamza_forms():
    assert rs.normalize("الْحَمْدُ لِلَّهِ") == "الحمد لله"
    assert rs.normalize("أَحَدٌ إِلَهِ آمنة") == "احد اله امنه"


def test_perfect_recitation_scores_full():
    a = rs.assess(FATIHA_2, "الحمد لله رب العالمين")
    assert a.score == 1.0 and all(w["status"] == "ok" for w in a.words)


def test_missing_and_wrong_words_are_reported():
    a = rs.assess(FATIHA_2, "الحمد لله العالمين")
    assert [w["status"] for w in a.words] == ["ok", "ok", "missing", "ok"]
    assert a.score == 0.75
    b = rs.assess("قُلْ هُوَ اللَّهُ أَحَدٌ", "قل هو الرحمن احد")
    assert [w["status"] for w in b.words] == ["ok", "ok", "wrong", "ok"]
    assert b.words[2]["heard"] == "الرحمن"


def test_small_speech_model_slips_are_forgiven():
    # real Whisper output seen during testing: "الزيطون" for "الزيتون", article dropped
    a = rs.assess("صَباحُ الْخَيْرِ يا فَلّاحْ", "صباح خير يا فلاح")
    assert a.score == 1.0
    assert rs.same_word("الزيتون", "الزيطون")
    assert not rs.same_word("قل", "هو")


def test_unrelated_extra_words_reduce_the_score():
    a = rs.assess("أُمّي وَأَبي", "امي وابي وكلام كثير لا علاقة له")
    assert a.score < 0.5


def test_spaced_repetition_levels(client):
    from app.database.session import SessionLocal
    from app.models import StudentProfile
    from app.models.recitation import RecitationItem
    with SessionLocal() as db:
        profile = db.query(StudentProfile).first()
        item = db.query(RecitationItem).first()
        today = date(2026, 1, 1)
        p = rs.update_progress(db, profile, item, 0.95, True, today)
        assert p.level == 1 and p.next_review == today + timedelta(days=2)
        p = rs.update_progress(db, profile, item, 0.95, True, today)
        assert p.level == 2 and p.next_review == today + timedelta(days=4)
        p = rs.update_progress(db, profile, item, 0.3, True, today)
        assert p.level == 1 and p.next_review == today + timedelta(days=1)
        db.rollback()


def _grade1_student(client, admin_headers, username):
    grades = {g["number"]: g["id"] for g in client.get("/api/grades", headers=admin_headers).json()}
    body = {"username": username, "display_name": username, "grade_id": grades[1], "avatar_id": avatar_id("owl"),
            "symbols": ["sun", "moon", "star"]}
    assert client.post("/api/admin/students", json=body, headers=admin_headers).status_code == 201
    r = client.post("/api/auth/student-login", json={"username": username, "avatar_id": avatar_id("owl"),
                                                     "symbols": ["sun", "moon", "star"]})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_grade1_has_textbook_subjects_and_memorisation_texts(client, admin_headers):
    headers = _grade1_student(client, admin_headers, "rec.kid1")
    codes = {s["code"] for s in client.get("/api/subjects", headers=headers).json()}
    assert codes == {"arabic", "math", "english", "islamic", "national"}
    items = client.get("/api/recitations", headers=headers).json()
    kinds = {i["kind"] for i in items}
    assert {"quran", "poem", "text"} <= kinds
    fatiha = next(i for i in items if i["title"] == "سورة الفاتحة")
    assert len(fatiha["lines"]) == 7 and fatiha["progress"]["level"] == 0 and fatiha["progress"]["due"] is True


def test_recite_whole_text_and_line(client, admin_headers, monkeypatch):
    headers = _grade1_student(client, admin_headers, "rec.kid2")
    ikhlas = next(i for i in client.get("/api/recitations", headers=headers).json() if i["title"] == "سورة الإخلاص")
    monkeypatch.setattr(voice_service, "transcribe_accurate", lambda audio, lang: "قل هو الله احد الله الصمد لم يلد ولم يولد ولم يكن له كفوا احد")
    r = client.post(f"/api/recitations/{ikhlas['id']}/attempt", headers=headers,
                    files={"audio": ("a.webm", b"\x1a\x45", "audio/webm")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["score"] == 1.0 and body["progress"]["level"] == 1 and body["points_earned"] == 20
    assert any(a["code"] == "memorizer" for a in body["new_achievements"])

    monkeypatch.setattr(voice_service, "transcribe_accurate", lambda audio, lang: "الله")
    r = client.post(f"/api/recitations/{ikhlas['id']}/attempt?line_index=1", headers=headers,
                    files={"audio": ("a.webm", b"\x1a\x45", "audio/webm")})
    assert r.json()["score"] == 0.5 and r.json()["progress"]["level"] == 1  # a single line never lowers the level
    detail = client.get(f"/api/recitations/{ikhlas['id']}", headers=headers).json()
    assert len(detail["attempts"]) == 2


def test_recitation_access_and_validation(client, admin_headers, student_headers, monkeypatch):
    items = client.get("/api/admin/recitations", headers=admin_headers).json()
    grade1_item = items[0]["id"]
    # test.student is in grade 5: grade-1 texts are not theirs
    r = client.post(f"/api/recitations/{grade1_item}/attempt", headers=student_headers,
                    files={"audio": ("a.webm", b"x", "audio/webm")})
    assert r.status_code == 403
    headers = _grade1_student(client, admin_headers, "rec.kid3")
    assert client.post(f"/api/recitations/{grade1_item}/attempt?line_index=99", headers=headers,
                       files={"audio": ("a.webm", b"x", "audio/webm")}).status_code == 422

    def unavailable(*a, **k):
        raise voice_service.VoiceUnavailable("no model")
    monkeypatch.setattr(voice_service, "transcribe_accurate", unavailable)
    assert client.post(f"/api/recitations/{grade1_item}/attempt", headers=headers,
                       files={"audio": ("a.webm", b"x", "audio/webm")}).status_code == 503


def test_teacher_uploads_recitation_audio(client, admin_headers):
    items = client.get("/api/admin/recitations", headers=admin_headers).json()
    quran = next(i for i in items if i["kind"] == "quran")
    assert client.post(f"/api/admin/recitations/{quran['id']}/audio", headers=admin_headers,
                       files={"file": ("x.exe", b"MZ", "application/octet-stream")}).status_code == 422
    r = client.post(f"/api/admin/recitations/{quran['id']}/audio", headers=admin_headers,
                    files={"file": ("fatiha.mp3", b"ID3fake", "audio/mpeg")})
    assert r.status_code == 200
    audio = client.get(f"/api/recitations/{quran['id']}/audio", headers=admin_headers)
    assert audio.status_code == 200 and audio.content == b"ID3fake"


def test_admin_adds_text(client, admin_headers, student_headers):
    subj = client.get("/api/admin/content/subjects", headers=admin_headers).json()[0]
    r = client.post("/api/admin/recitations", headers=admin_headers,
                    json={"subject_id": subj["id"], "kind": "poem", "title": "نشيد جديد", "lines": ["سطر أول", "سطر ثان"]})
    assert r.status_code == 201
    assert client.post("/api/admin/recitations", headers=student_headers,
                       json={"subject_id": subj["id"], "title": "x", "lines": ["y"]}).status_code == 403
