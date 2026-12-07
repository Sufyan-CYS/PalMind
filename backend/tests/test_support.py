"""Return-to-school support: placement test, gap lessons, wellbeing check-ins and the class olive tree."""
from app.database.session import SessionLocal
from app.models import Question
from tests.conftest import avatar_id


def _student(client, admin_headers, username, grade):
    grades = {g["number"]: g["id"] for g in client.get("/api/grades", headers=admin_headers).json()}
    body = {"username": username, "display_name": username, "grade_id": grades[grade], "avatar_id": avatar_id("owl"),
            "symbols": ["sun", "moon", "star"]}
    assert client.post("/api/admin/students", json=body, headers=admin_headers).status_code == 201
    r = client.post("/api/auth/student-login", json={"username": username, "avatar_id": avatar_id("owl"),
                                                     "symbols": ["sun", "moon", "star"]})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _run_placement(client, headers, subject, knows_up_to):
    """Answer like a child who masters every level up to ``knows_up_to``."""
    answers = []
    for _ in range(14):
        r = client.post("/api/placement/next", json={"subject_code": subject, "answers": answers}, headers=headers)
        assert r.status_code == 200, r.text
        body = r.json()
        if body["done"]:
            return body
        q = body["question"]
        assert "correct_index" not in q  # never leaked to the client
        with SessionLocal() as db:
            question = db.get(Question, q["id"])
            level = question.activity.lesson.subject.grade.number
            right = question.correct_index
        pick = right if level <= knows_up_to else (right + 1) % len(q["options"])
        answers.append({"question_id": q["id"], "selected_index": pick})
    raise AssertionError("placement never finished")


def test_placement_finds_the_gap_and_opens_lower_grade_lessons(client, admin_headers):
    headers = _student(client, admin_headers, "place.kid1", 4)
    status = client.get("/api/placement/status", headers=headers).json()
    assert status["needs_placement"] is True and status["enrolled_grade"] == 4

    result = _run_placement(client, headers, "math", knows_up_to=2)
    assert result["placed_level"] == 2 and result["gap"] == 2 and result["asked"] <= 10

    plan = client.get("/api/placement/status", headers=headers).json()["plan"]
    math_plan = next(p for p in plan if p["subject_code"] == "math")
    assert [s["grade"] for s in math_plan["steps"]] == [3]
    sid = math_plan["steps"][0]["subject_id"]
    assert client.get(f"/api/subjects/{sid}/lessons", headers=headers).status_code == 200
    # arabic was not tested (no gap known) -> grade-3 arabic stays closed
    with SessionLocal() as db:
        from app.models import Grade, Subject
        ar3 = db.query(Subject).join(Grade).filter(Grade.number == 3, Subject.code == "arabic").one().id
    assert client.get(f"/api/subjects/{ar3}/lessons", headers=headers).status_code == 403


def test_strong_student_places_at_grade_and_earns_achievement(client, admin_headers):
    headers = _student(client, admin_headers, "place.kid2", 3)
    for code in ("arabic", "math", "english"):
        res = _run_placement(client, headers, code, knows_up_to=6)
        assert res["placed_level"] == 3 and res["gap"] == 0
    assert any(a["code"] == "placement_done" for a in res["new_achievements"])
    status = client.get("/api/placement/status", headers=headers).json()
    assert status["needs_placement"] is False and status["plan"] == []


def test_placement_ignores_tampered_answers(client, admin_headers):
    headers = _student(client, admin_headers, "place.kid3", 3)
    with SessionLocal() as db:  # an answer for a grade-6 question is not part of this search
        from app.models import Grade, InteractiveActivity, Lesson, Subject
        q6 = db.query(Question).join(InteractiveActivity).join(Lesson).join(Subject).join(Grade) \
            .filter(Grade.number == 6).first()
        fake = {"question_id": q6.id, "selected_index": q6.correct_index}
    r = client.post("/api/placement/next", json={"subject_code": "math", "answers": [fake, fake, fake]}, headers=headers)
    assert r.json()["done"] is False and r.json()["asked"] == 0
    assert client.post("/api/placement/next", json={"subject_code": "music", "answers": []},
                       headers=headers).status_code == 422


def test_wellbeing_checkin_and_teacher_alerts(client, admin_headers):
    headers = _student(client, admin_headers, "well.kid1", 2)
    assert client.get("/api/wellbeing/today", headers=headers).json()["mood"] is None
    r = client.post("/api/wellbeing/checkin", json={"mood": "sad"}, headers=headers)
    assert r.json() == {"mood": "sad", "suggest_calm": True}
    r = client.post("/api/wellbeing/checkin", json={"mood": "happy"}, headers=headers)  # same day: updated
    assert r.json()["suggest_calm"] is False
    assert client.get("/api/wellbeing/today", headers=headers).json()["mood"] == "happy"
    assert client.post("/api/wellbeing/checkin", json={"mood": "furious"}, headers=headers).status_code == 422
    # three low days in a week -> a gentle alert for the teacher
    from datetime import date, timedelta
    from app.models import StudentProfile, User
    from app.models.support import WellbeingCheckin
    with SessionLocal() as db:
        pid = db.query(StudentProfile).join(User).filter(User.username == "well.kid1").one().id
        for d in (1, 2, 3):
            db.add(WellbeingCheckin(student_id=pid, day=date.today() - timedelta(days=d), mood="worried"))
        db.commit()
    data = client.get("/api/admin/wellbeing", headers=admin_headers).json()
    alert = next(a for a in data["alerts"] if a["name"] == "well.kid1")
    assert alert["low"] == 3 and data["totals"]["happy"] >= 1
    assert client.get("/api/admin/wellbeing", headers=headers).status_code == 403


def test_class_olive_tree_grows_with_class_points(client, admin_headers):
    headers = _student(client, admin_headers, "tree.kid1", 6)
    t = client.get("/api/class/tree", headers=headers).json()
    assert t["stage"] == 0 and t["next_stage_points"] == 300
    from app.models import LearningPassport, StudentProfile, User
    with SessionLocal() as db:
        p = db.query(LearningPassport).join(StudentProfile).join(User).filter(User.username == "tree.kid1").one()
        p.points = 1000
        db.commit()
    t = client.get("/api/class/tree", headers=headers).json()
    assert t["points"] >= 1000 and t["stage"] >= 2 and t["olives"] >= 8


def test_teacher_heatmap_groups_and_worksheet(client, admin_headers):
    headers = _student(client, admin_headers, "class.kid1", 5)
    from app.models import LearningSkill, StudentProfile, StudentSkillProgress, Subject, User, Grade
    with SessionLocal() as db:
        pid = db.query(StudentProfile).join(User).filter(User.username == "class.kid1").one().id
        skill = db.query(LearningSkill).join(Subject).join(Grade).filter(Grade.number == 5).first()
        db.add(StudentSkillProgress(student_id=pid, skill_id=skill.id, mastery=0.2, attempts=4, correct=1))
        db.commit()
        skill_id = skill.id
    data = client.get("/api/admin/class/5", headers=admin_headers).json()
    row = next(r for r in data["students"] if r["name"] == "class.kid1")
    idx = [s["id"] for s in data["skills"]].index(skill_id)
    assert row["cells"][idx] == 0.2
    group = next(g for g in data["remediation_groups"] if g["skill"]["id"] == skill_id)
    assert any(s["name"] == "class.kid1" for s in group["students"])
    ws = client.get(f"/api/admin/class/5/worksheet?skill_id={skill_id}&count=5", headers=admin_headers).json()
    assert 1 <= len(ws["questions"]) <= 5 and "answer_index" in ws["questions"][0]
    assert client.get(f"/api/admin/class/4/worksheet?skill_id={skill_id}", headers=admin_headers).status_code == 404
    assert client.get("/api/admin/class/5", headers=headers).status_code == 403
