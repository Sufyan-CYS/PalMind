"""Quick level check (ASER-style), weekly parent messages, leveled stories, phonics game."""
from app.database.session import SessionLocal
from app.models import EducationalGame, Grade, User
from app.models.literacy import LevelAssessment, Story
from app.services import aser


def _student_user_id() -> int:
    with SessionLocal() as db:
        return db.query(User).filter_by(username="test.student").one().id


def test_level_rules_follow_the_aser_ladder():
    assert aser.reading_level(paragraph=True, story=True, words=None, letters=None) == 4
    assert aser.reading_level(paragraph=True, story=False, words=None, letters=None) == 3
    assert aser.reading_level(paragraph=False, story=None, words=True, letters=None) == 2
    assert aser.reading_level(paragraph=False, story=None, words=False, letters=True) == 1
    assert aser.reading_level(paragraph=False, story=None, words=False, letters=False) == 0
    assert aser.math_level(True, True, True, False) == 3 and aser.math_level(True, False, None, None) == 1
    assert aser.math_level(False, None, None, None) == 0 and aser.math_level(True, True, True, True) == 4
    assert aser.story_level_for(None, 6) == 4 and aser.story_level_for(0, 5) == 1


def test_cards_save_levels_and_class_before_and_now(client, admin_headers, student_headers):
    cards = client.get("/api/admin/levels/cards?card_set=B", headers=admin_headers).json()
    assert len(cards["cards"]["letters"]) == 10 and cards["levels"]["reading"][4]["en"] == "Story"
    assert client.get("/api/admin/levels/cards?card_set=Z", headers=admin_headers).status_code == 404
    uid = _student_user_id()
    for level in (2, 3):
        r = client.post("/api/admin/levels", headers=admin_headers, json={"student_user_id": uid, "domain": "reading", "level": level})
        assert r.status_code == 201
    assert client.post("/api/admin/levels", headers=admin_headers,
                       json={"student_user_id": uid, "domain": "reading", "level": 7}).status_code == 422
    assert client.post("/api/admin/levels", headers=student_headers,
                       json={"student_user_id": uid, "domain": "math", "level": 1}).status_code == 403
    data = client.get("/api/admin/levels/5", headers=admin_headers).json()
    me = next(s for s in data["students"] if s["user_id"] == uid)
    assert me["reading"]["first"] == 2 and me["reading"]["latest"] == 3 and me["reading"]["count"] == 2
    assert data["distribution"]["reading"]["first"][2] >= 1 and data["distribution"]["reading"]["latest"][3] >= 1


def test_parent_messages_are_ready_to_copy(client, admin_headers):
    data = client.get("/api/admin/class/5/parent-messages", headers=admin_headers).json()
    assert data["call_guide"] and data["messages"]
    msg = next(m for m in data["messages"] if m["name"] == "Test.Student")
    assert msg["text"].startswith("السلام عليكم، أهل Test.Student")
    assert "🏠 نشاط عشر دقائق بالبيت" in msg["text"] and "PalMind" in msg["text"]


def test_stories_shelf_read_along_and_points_once(client, student_headers):
    shelf = client.get("/api/stories", headers=student_headers).json()
    assert len(shelf["stories"]) >= 10 and {s["level"] for s in shelf["stories"]} == {1, 2, 3, 4}
    assert shelf["suggested_level"] in (1, 2, 3, 4)
    one = shelf["stories"][0]
    assert len(one["sentences"]) >= 3 and all(s.endswith((".", "؟", "!")) for s in one["sentences"])
    first = client.post(f"/api/stories/{one['id']}/read", headers=student_headers, json={"listened": True}).json()
    again = client.post(f"/api/stories/{one['id']}/read", headers=student_headers, json={"listened": False}).json()
    assert first == {"points_earned": 10, "first_time": True} and again["points_earned"] == 0
    assert next(s for s in client.get("/api/stories", headers=student_headers).json()["stories"] if s["id"] == one["id"])["read"]


def test_teacher_adds_edits_and_deletes_a_story(client, admin_headers, monkeypatch):
    body = {"title": "البحر الأزرق", "level": 2, "emoji": "🌊", "text": "ذهبنا إلى البحر. الماء أزرق. لعبنا بالرمل."}
    s = client.post("/api/admin/stories", headers=admin_headers, json=body).json()
    assert s["source"] == "teacher" and len(s["sentences"]) == 3
    assert client.put(f"/api/admin/stories/{s['id']}", headers=admin_headers, json={**body, "level": 1}).json()["level"] == 1
    assert any(x["id"] == s["id"] for x in client.get("/api/admin/stories", headers=admin_headers).json())
    assert client.delete(f"/api/admin/stories/{s['id']}", headers=admin_headers).status_code == 204
    from app.services import llm_service
    monkeypatch.setattr(llm_service, "available", lambda: False)
    r = client.post("/api/admin/stories/draft", headers=admin_headers, json={"level": 2, "topic": "الزيتون"})
    assert r.status_code == 503


def test_phonics_game_for_grades_1_and_2_and_stories_seeded():
    from app.database.seed import ensure_phonics_games, ensure_stories
    with SessionLocal() as db:
        assert ensure_phonics_games(db) == 0 and ensure_stories(db) == 0  # idempotent
        for n in (1, 2):
            grade = db.query(Grade).filter_by(number=n).one()
            arabic = next(s for s in grade.subjects if s.code == "arabic")
            g = db.query(EducationalGame).filter_by(subject_id=arabic.id, game_type="phonics").one()
            assert len(g.config["first_letter"]) == 27 and all(len(w[2]) == 1 for w in g.config["first_letter"])
            assert all("".join(sy).replace("ا", "") for _, _, sy in g.config["syllables"])
        assert db.query(Story).filter_by(source="builtin").count() == 10
        assert db.query(LevelAssessment).count() >= 0
