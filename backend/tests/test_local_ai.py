"""Local language model features (the model is replaced by a fake in these tests)."""
import json

from tests.conftest import login_admin, login_student


def _first_activity(client, headers):
    subjects = client.get("/api/subjects", headers=headers).json()
    science = next(s for s in subjects if s["code"] == "science")
    lesson = client.get(f"/api/subjects/{science['id']}/lessons", headers=headers).json()[0]
    return client.get(f"/api/lessons/{lesson['id']}/activities", headers=headers).json()[0]


def _new_student(client, admin_headers, username):
    grades = {g["number"]: g["id"] for g in client.get("/api/grades", headers=admin_headers).json()}
    body = {"username": username, "display_name": username, "grade_id": grades[5], "avatar_id": 1,
            "symbols": ["sun", "moon", "star"]}
    assert client.post("/api/admin/students", json=body, headers=admin_headers).status_code == 201
    r = client.post("/api/auth/student-login", json={"username": username, "avatar_id": 1, "symbols": ["sun", "moon", "star"]})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_mentor_uses_rules_when_no_model(client, student_headers):
    r = client.post("/api/mentor/ask", json={"message": "ماذا أدرس الآن؟"}, headers=student_headers).json()
    assert r["reply"]["meta"]["engine"] == "rules"


def test_mentor_uses_local_model_with_grounded_context(client, student_headers, fake_llm):
    fake_llm["replies"].append("ابدأ بدرس الخلية يا بطل 🌱")
    r = client.post("/api/mentor/ask", json={"message": "اشرح لي النواة", "language": "ar"},
                    headers=student_headers).json()
    assert r["reply"]["text"] == "ابدأ بدرس الخلية يا بطل 🌱"
    assert r["reply"]["meta"]["engine"] == "llm"
    assert r["reply"]["meta"]["links"], "lesson links still come from the real search"
    system = fake_llm["calls"][0]["messages"][0]["content"]
    assert "العربية" in system and "السياق" in system and "النواة" in system  # lesson text is in the context
    assert fake_llm["calls"][0]["messages"][-1] == {"role": "user", "content": "اشرح لي النواة"}


def test_mentor_falls_back_when_model_fails(client, student_headers, monkeypatch, fake_llm):
    from app.services import llm_service

    def broken(*a, **k):
        raise llm_service.LLMUnavailable("down")
    monkeypatch.setattr(llm_service, "chat", broken)
    r = client.post("/api/mentor/ask", json={"message": "كيف تقدمي؟"}, headers=student_headers).json()
    assert r["reply"]["meta"]["engine"] == "rules" and "نقطة" in r["reply"]["text"]


def test_explain_requires_answering_first(client, admin_headers, fake_llm):
    headers = _new_student(client, admin_headers, "fresh.kid")  # has never answered anything
    act = _first_activity(client, headers)
    r = client.post("/api/mentor/explain", json={"question_id": act["questions"][0]["id"]}, headers=headers)
    assert r.status_code == 403


def test_explain_after_answering(client, admin_headers, fake_llm):
    headers = _new_student(client, admin_headers, "explain.kid")
    act = _first_activity(client, headers)
    answers = [{"question_id": q["id"], "selected_index": 0} for q in act["questions"]]
    client.post("/api/assessments/submit", json={"activity_id": act["id"], "answers": answers}, headers=headers)
    fake_llm["replies"].append("لأن الكائن الحي ينمو ويتغذى.")
    r = client.post("/api/mentor/explain", json={"question_id": act["questions"][0]["id"], "language": "ar"},
                    headers=headers)
    assert r.status_code == 200 and r.json() == {"text": "لأن الكائن الحي ينمو ويتغذى.", "engine": "llm"}
    prompt = fake_llm["calls"][-1]["messages"][-1]["content"]
    assert "Correct answer" in prompt and "The child chose" in prompt


def test_explain_unknown_question(client, student_headers):
    assert client.post("/api/mentor/explain", json={"question_id": 999999}, headers=student_headers).status_code == 404


def test_admin_question_drafts_are_validated_not_saved(client, admin_headers, fake_llm):
    act = client.get("/api/admin/content/activities", headers=admin_headers).json()[0]
    qs_url = "/api/admin/content/questions"
    before = len(client.get(qs_url, params={"parent_id": act["id"]}, headers=admin_headers).json())
    good = {"prompt_ar": "ما لون السماء؟", "prompt_en": "What colour is the sky?",
            "options": [{"ar": "أزرق", "en": "Blue"}, {"ar": "أحمر", "en": "Red"}, {"ar": "أخضر", "en": "Green"}],
            "correct_index": 0, "difficulty": 1, "explanation_ar": "السماء زرقاء", "explanation_en": "The sky is blue"}
    bad = {"prompt_ar": "سؤال", "options": [{"ar": "أ", "en": "A"}], "correct_index": 3}
    fake_llm["replies"].append(json.dumps({"questions": [good, bad]}, ensure_ascii=False))
    r = client.post("/api/admin/ai/suggest-questions", json={"activity_id": act["id"], "count": 2}, headers=admin_headers)
    assert r.status_code == 200
    drafts = r.json()["drafts"]
    assert len(drafts) == 1 and drafts[0]["activity_id"] == act["id"] and drafts[0]["correct_index"] == 0
    assert fake_llm["calls"][0]["json_mode"] is True
    after = len(client.get(qs_url, params={"parent_id": act["id"]}, headers=admin_headers).json())
    assert after == before  # nothing is saved until a teacher adds the draft
    assert client.post(qs_url, json=drafts[0], headers=admin_headers).status_code == 201


def test_admin_drafts_503_without_model(client, admin_headers):
    act = client.get("/api/admin/content/activities", headers=admin_headers).json()[0]
    r = client.post("/api/admin/ai/suggest-questions", json={"activity_id": act["id"]}, headers=admin_headers)
    assert r.status_code == 503


def test_students_cannot_use_admin_ai(client, student_headers):
    r = client.post("/api/admin/ai/suggest-questions", json={"activity_id": 1}, headers=student_headers)
    assert r.status_code == 403


def test_teacher_sees_mentor_conversation(client):
    s_headers = login_student(client)
    client.post("/api/mentor/ask", json={"message": "مرحبا"}, headers=s_headers)
    a_headers = login_admin(client)
    me = client.get("/api/students/me", headers=s_headers).json()
    msgs = client.get(f"/api/admin/students/{me['id']}/mentor", headers=a_headers).json()
    assert any(m["sender"] == "student" and m["text"] == "مرحبا" for m in msgs)
    assert client.get(f"/api/admin/students/{me['id']}/mentor", headers=s_headers).status_code == 403


def test_language_guard_rejects_chinese_and_retries(monkeypatch):
    from app.services import llm_service
    assert llm_service.language_ok("النواة تتحكم في الخلية", "ar")
    assert not llm_service.language_ok("النواة 细胞里的核仁", "ar")
    assert not llm_service.language_ok("The nucleus controls the cell", "ar")
    assert llm_service.language_ok("The nucleus controls the cell", "en")

    replies = ["细胞里的核仁是个很重要的地方", "النواة مركز التحكم في الخلية"]
    monkeypatch.setattr(llm_service, "chat", lambda messages, **k: replies.pop(0))
    assert llm_service.chat_in_language([{"role": "user", "content": "x"}], "ar") == "النواة مركز التحكم في الخلية"

    replies2 = ["中文", "还是中文"]
    monkeypatch.setattr(llm_service, "chat", lambda messages, **k: replies2.pop(0))
    try:
        llm_service.chat_in_language([{"role": "user", "content": "x"}], "ar")
        raise AssertionError("expected LLMUnavailable")
    except llm_service.LLMUnavailable:
        pass


def test_mentor_never_shows_wrong_language(client, student_headers, fake_llm):
    fake_llm["replies"].extend(["细胞里的核仁", "还是中文"])
    r = client.post("/api/mentor/ask", json={"message": "اشرح لي النواة"}, headers=student_headers).json()
    assert r["reply"]["meta"]["engine"] == "rules"
    assert "核" not in r["reply"]["text"]


def test_off_curriculum_questions_never_reach_the_model(client, student_headers, fake_llm):
    r = client.post("/api/mentor/ask", json={"message": "ما عاصمة فرنسا؟"}, headers=student_headers).json()
    assert r["reply"]["meta"]["engine"] == "rules" and fake_llm["calls"] == []
    assert "لم أجد" in r["reply"]["text"]


def test_arabic_question_mark_does_not_break_lesson_search():
    from app.services.mentor_service import _tokens
    assert "الميتوكوندريا" in _tokens("ما هي الميتوكوندريا؟")
    assert not any("؟" in t for t in _tokens("لماذا؟ كيف؛ متى،"))


def test_language_guard_rejects_stray_foreign_words_but_allows_lesson_vocabulary():
    from app.services import llm_service
    assert not llm_service.language_ok("البلاستيدات تجعل النبات verte الأخضر", "ar")
    assert llm_service.language_ok("كلمة Green تعني أخضر", "ar", source="Lesson: Green = أخضر")


def test_salvage_keeps_complete_arabic_sentences_before_a_drift():
    from app.services import llm_service
    drifted = ("الميتوكوندريا هي محطة الطاقة في الخلية لأنها تنتج الطاقة اللازمة للخلية. "
               "الريبوسوم يصنع البروتينات ولا ينتج الطاقة. تذكر أن الميتوكوندريا تشبه电站，提供能量。")
    assert llm_service.salvage(drifted, "ar") == ("الميتوكوندريا هي محطة الطاقة في الخلية لأنها تنتج الطاقة اللازمة للخلية. "
                                                  "الريبوسوم يصنع البروتينات ولا ينتج الطاقة.")
    assert llm_service.salvage("النواة 细胞里的核仁", "ar") is None  # nothing complete to keep


def test_mentor_search_matches_singular_and_broken_plural():
    from app.services.mentor_service import _tokens
    # «الكسر» (singular) must find the lesson «جمع الكسور» (broken plural)
    assert _tokens("شو يعني الكسر؟") & _tokens("جمع الكسور")
    assert _tokens("بدي أقرأ كتاب") & _tokens("مكتبة الكتب")
    assert not (_tokens("ضوء الشمس") & _tokens("جمع الكسور"))
