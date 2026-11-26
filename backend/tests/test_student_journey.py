"""API + integration tests: the full student journey from login to saved progress."""
from tests.conftest import login_student


def _first_lesson(client, headers):
    subjects = client.get("/api/subjects", headers=headers).json()
    math = next(s for s in subjects if s["code"] == "math")
    lessons = client.get(f"/api/subjects/{math['id']}/lessons", headers=headers).json()
    return math, lessons[0]


def test_subjects_are_only_for_my_grade(client, student_headers):
    me = client.get("/api/students/me", headers=student_headers).json()
    subjects = client.get("/api/subjects", headers=student_headers).json()
    assert len(subjects) == 4
    assert all(s["grade_id"] == me["grade_id"] for s in subjects)
    other_grade = me["grade_id"] + 1
    assert client.get("/api/subjects", params={"grade_id": other_grade}, headers=student_headers).status_code == 403


def test_student_cannot_open_other_grade_lesson(client, student_headers, admin_headers):
    other = client.get("/api/admin/content/lessons", headers=admin_headers).json()
    me = client.get("/api/students/me", headers=student_headers).json()
    subjects = {s["id"]: s for s in client.get("/api/admin/content/subjects", headers=admin_headers).json()}
    foreign = next(l for l in other if subjects[l["subject_id"]]["grade_id"] != me["grade_id"])
    assert client.get(f"/api/lessons/{foreign['id']}", headers=student_headers).status_code == 403


def test_activities_never_leak_answers(client, student_headers):
    _, lesson = _first_lesson(client, student_headers)
    acts = client.get(f"/api/lessons/{lesson['id']}/activities", headers=student_headers).json()
    assert acts and acts[0]["questions"]
    assert "correct_index" not in acts[0]["questions"][0]
    assert "correct_index" not in str(acts)


def test_full_journey_login_to_saved_progress(client, admin_headers):
    headers = login_student(client)
    math, lesson = _first_lesson(client, headers)

    detail = client.get(f"/api/lessons/{lesson['id']}", headers=headers).json()
    assert detail["contents"] and detail["videos"]
    assert detail["status"] == "in_progress"

    act = client.get(f"/api/lessons/{lesson['id']}/activities", headers=headers).json()[0]
    # look up the right answers via the admin API to answer everything correctly
    qs = client.get("/api/admin/content/questions", params={"parent_id": act["id"]}, headers=admin_headers).json()
    answers = [{"question_id": q["id"], "selected_index": q["correct_index"], "time_ms": 1500} for q in qs]
    res = client.post("/api/assessments/submit", json={"activity_id": act["id"], "answers": answers,
                                                      "client_ref": "journey-1"}, headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["percent"] == 100 and body["passed"] is True
    assert body["points_earned"] == len(qs) * 10 + 50
    assert all(s["after"] > s["before"] for s in body["skills"])
    codes = {a["code"] for a in body["new_achievements"]}
    assert {"first_lesson", "perfect_score"} <= codes

    # idempotent retry (offline sync) does not double count
    again = client.post("/api/assessments/submit", json={"activity_id": act["id"], "answers": answers,
                                                        "client_ref": "journey-1"}, headers=headers)
    assert again.json()["result_id"] == body["result_id"] and again.json()["points_earned"] == 0

    progress = client.get("/api/students/me/progress", headers=headers).json()
    assert progress["lessons_completed"] >= 1
    assert any(s["subject_id"] == math["id"] and s["lessons_completed"] >= 1 for s in progress["subjects"])

    passport = client.get("/api/passport", headers=headers).json()
    assert passport["points"] >= body["points_earned"] and passport["lessons_completed"] >= 1
    assert passport["passport_number"].startswith("PM-05-")

    # the data is really persisted: a brand-new session sees the same state
    new_headers = login_student(client)
    assert client.get("/api/passport", headers=new_headers).json()["points"] == passport["points"]


def test_wrong_answers_create_review_path(client, admin_headers):
    headers = login_student(client)
    subjects = client.get("/api/subjects", headers=headers).json()
    science = next(s for s in subjects if s["code"] == "science")
    lesson = client.get(f"/api/subjects/{science['id']}/lessons", headers=headers).json()[0]
    act = client.get(f"/api/lessons/{lesson['id']}/activities", headers=headers).json()[0]
    qs = client.get("/api/admin/content/questions", params={"parent_id": act["id"]}, headers=admin_headers).json()
    wrong = [{"question_id": q["id"], "selected_index": (q["correct_index"] + 1) % len(q["options"])} for q in qs]
    r = client.post("/api/assessments/submit", json={"activity_id": act["id"], "answers": wrong}, headers=headers)
    assert r.json()["passed"] is False
    path = client.get("/api/adaptive-learning/path", headers=headers).json()
    review = [s for s in path["steps"] if s["status"] == "review"]
    assert review and review[0]["lesson"]["id"] == lesson["id"]
    assert any(r["rec_type"] == "review" and r["target_id"] == lesson["id"] for r in path["recommendations"])
    # weaker mastery -> easier questions first
    acts = client.get(f"/api/lessons/{lesson['id']}/activities", headers=headers).json()
    assert acts[0]["recommended_difficulty"] == 1


def test_submit_validation(client, student_headers):
    _, lesson = _first_lesson(client, student_headers)
    act = client.get(f"/api/lessons/{lesson['id']}/activities", headers=student_headers).json()[0]
    q = act["questions"][0]["id"]
    bad_dup = [{"question_id": q, "selected_index": 0}, {"question_id": q, "selected_index": 1}]
    assert client.post("/api/assessments/submit", json={"activity_id": act["id"], "answers": bad_dup},
                       headers=student_headers).status_code == 422
    assert client.post("/api/assessments/submit", json={"activity_id": act["id"], "answers": [
        {"question_id": 999999, "selected_index": 0}]}, headers=student_headers).status_code == 422
    assert client.post("/api/assessments/submit", json={"activity_id": act["id"], "answers": [
        {"question_id": q, "selected_index": 9}]}, headers=student_headers).status_code == 422


def test_games_labs_books(client, student_headers):
    games = client.get("/api/games", headers=student_headers).json()
    assert {g["game_type"] for g in games} == {"quick_math", "memory", "word_order", "constellation"}
    assert sorted(g["building_slot"] for g in games if g["building_slot"]) == [1, 2, 3, 4, 5, 6]
    stars = [g for g in games if g["game_type"] == "constellation"]
    assert len(stars) == 1 and stars[0]["building_slot"] is None
    assert stars[0]["config"]["rules"] and stars[0]["config"]["rounds"] == 3
    g = games[0]
    r = client.post(f"/api/games/{g['id']}/results", json={"score": 8, "max_score": 10, "duration_sec": 60},
                    headers=student_headers)
    assert r.status_code == 200 and r.json()["points_earned"] == round(g["points"] * 0.8)
    assert client.post(f"/api/games/{g['id']}/results", json={"score": 11, "max_score": 10},
                       headers=student_headers).status_code == 422

    labs = client.get("/api/labs", headers=student_headers).json()
    assert {l["lab_type"] for l in labs} == {"book3d", "circuit", "density", "plant"}
    lab = client.get(f"/api/labs/{labs[0]['id']}", headers=student_headers).json()
    exp = lab["experiments"][0]
    r = client.post(f"/api/labs/{lab['id']}/results", json={"experiment_id": exp["id"], "success": True,
                                                            "observations": {"bulb": "on"}}, headers=student_headers)
    assert r.status_code == 200 and r.json()["points_earned"] == 40
    r2 = client.post(f"/api/labs/{lab['id']}/results", json={"experiment_id": exp["id"], "success": True},
                     headers=student_headers)
    assert r2.json()["points_earned"] == 10  # only the first success gives the full reward

    books = client.get("/api/books", headers=student_headers).json()
    assert books and all(b["min_grade"] <= 5 <= b["max_grade"] for b in books)
    book = client.get(f"/api/books/{books[0]['id']}", headers=student_headers).json()
    assert len(book["pages"]) == 4


def test_mentor_and_feedback(client, student_headers):
    r = client.post("/api/mentor/ask", json={"message": "ماذا أدرس الآن؟", "language": "ar"}, headers=student_headers)
    assert r.status_code == 200
    assert r.json()["reply"]["meta"]["intent"] == "next"
    r = client.post("/api/mentor/ask", json={"message": "explain the nucleus", "language": "en"},
                    headers=student_headers)
    assert r.json()["reply"]["meta"]["intent"] == "explain"
    assert r.json()["reply"]["meta"]["links"], "mentor should find the cell lesson"
    history = client.get("/api/mentor/messages", headers=student_headers).json()
    assert len(history) >= 4
    fb = client.post("/api/feedback", json={"rating": 5, "comment": "رائع"}, headers=student_headers)
    assert fb.status_code == 201
    assert client.post("/api/feedback", json={"rating": 9}, headers=student_headers).status_code == 422
