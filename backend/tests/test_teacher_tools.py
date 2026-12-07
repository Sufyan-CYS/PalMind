"""Impact report, weekly support-group plan with peer buddies, lesson-plan assistant, home cards."""
import json

from app.database.session import SessionLocal
from app.models import AssessmentResult, Grade, LearningSkill, StudentProfile, StudentSkillProgress, Subject, User
from tests.test_support import _student


_CACHE: dict = {}


def _setup(client, admin_headers):
    if "skill" in _CACHE:  # the test database is shared: create the class only once
        return _CACHE["skill"]
    _student(client, admin_headers, "tt.weak", 4)
    _student(client, admin_headers, "tt.strong", 4)
    with SessionLocal() as db:
        skill = db.query(LearningSkill).join(Subject).join(Grade).filter(Grade.number == 4, Subject.code == "math").first()
        pid = {u: db.query(StudentProfile).join(User).filter(User.username == u).one().id for u in ("tt.weak", "tt.strong")}
        db.add(StudentSkillProgress(student_id=pid["tt.weak"], skill_id=skill.id, mastery=0.2, attempts=5, correct=1))
        db.add(StudentSkillProgress(student_id=pid["tt.strong"], skill_id=skill.id, mastery=0.9, attempts=5, correct=5))
        lesson_id = skill.subject.lessons[0].id
        act = skill.subject.lessons[0].activities[0].id
        for k, pct in enumerate([40, 50, 45, 60, 70, 80]):
            db.add(AssessmentResult(student_id=pid["tt.weak"], activity_id=act, lesson_id=lesson_id, score=1, total=1, percent=pct, passed=pct >= 70))
        db.commit()
        _CACHE["skill"] = skill.id
        return skill.id


def test_groups_have_buddies_and_weekly_plan(client, admin_headers):
    skill_id = _setup(client, admin_headers)
    data = client.get("/api/admin/class/4", headers=admin_headers).json()
    g = next(x for x in data["remediation_groups"] if x["skill"]["id"] == skill_id)
    assert any(s["name"] == "tt.weak" for s in g["students"]) and any(b["name"] == "tt.strong" for b in g["buddies"])
    plan = client.get("/api/admin/class/4/weekly-plan", headers=admin_headers).json()
    p = next(x for x in plan["plans"] if x["skill"]["id"] == skill_id)
    assert [d["day"] for d in p["days"]] == [1, 2, 3, 4, 5] and p["buddies"][0]["name"] == "tt.strong"


def test_impact_compares_start_and_now(client, admin_headers):
    _setup(client, admin_headers)
    data = client.get("/api/admin/class/4/impact", headers=admin_headers).json()
    row = next(r for r in data["students"] if r["name"] == "tt.weak")
    assert row["quiz_start"] == 45.0 and row["quiz_now"] == 70.0
    assert data["summary"]["quiz_improved"] >= 1


def test_peer_tutor_badge(client, admin_headers):
    _setup(client, admin_headers)
    uid = next(r["user_id"] for r in client.get("/api/admin/class/4", headers=admin_headers).json()["students"] if r["name"] == "tt.strong")
    assert client.post(f"/api/admin/class/students/{uid}/peer-tutor", headers=admin_headers).json()["awarded"] is True
    assert client.post(f"/api/admin/class/students/{uid}/peer-tutor", headers=admin_headers).json()["awarded"] is False


def test_lesson_plan_template_and_ai(client, admin_headers, fake_llm, monkeypatch):
    skill_id = _setup(client, admin_headers)
    fake_llm["replies"].append(json.dumps({"objective": "أن يجمع الطفل عددين بدقة.", "warmup": "تنفّس هادئ وعدّ الأصابع.",
                                           "steps": ["مثال بالحصى", "تمرين على اللوح", "很好"], "pairs_activity": "لعبة العدّ بالأزواج.",
                                           "check": "ثلاثة أسئلة سريعة.", "support": "صديق معلّم بجانبه.", "closing": "تصفيق للجميع."}))
    r = client.post("/api/admin/class/4/lesson-plan", headers=admin_headers, json={"skill_id": skill_id}).json()
    assert r["source"] == "ai" and r["objective"].startswith("أن يجمع") and "很好" not in r["steps"]
    from app.services import llm_service
    monkeypatch.setattr(llm_service, "available", lambda: False)
    t = client.post("/api/admin/class/4/lesson-plan", headers=admin_headers, json={"skill_id": skill_id}).json()
    assert t["source"] == "template" and t["steps"]
    assert client.post("/api/admin/class/3/lesson-plan", headers=admin_headers, json={"skill_id": skill_id}).status_code == 404


def test_home_cards_list_weak_skills(client, admin_headers):
    _setup(client, admin_headers)
    cards = client.get("/api/admin/class/4/home-cards", headers=admin_headers).json()["cards"]
    weak = next(c for c in cards if c["name"] == "tt.weak")
    assert weak["skills"] and "عدّوا" in weak["skills"][0]["activity"]
