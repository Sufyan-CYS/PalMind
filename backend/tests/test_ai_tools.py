"""Notebook photo check (vision model stubbed) and textbook PDF -> lesson drafts."""
import json

import fitz

from tests.test_support import _student

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64


def test_notebook_check_uses_the_vision_model_and_guards_language(client, admin_headers, fake_llm):
    headers = _student(client, admin_headers, "note.kid1", 1)
    assert client.get("/api/notebook/status", headers=headers).json()["available"] is True
    fake_llm["replies"].append(json.dumps({"seen": "حرف الباء مكتوب خمس مرات", "matches": True, "stars": 3,
                                           "feedback_ar": "ما شاء الله عليك! حرف الباء واضح وحلو."}))
    r = client.post("/api/notebook/check", headers=headers, data={"task": "اكتب حرف ب خمس مرات"},
                    files={"image": ("n.png", PNG, "image/png")})
    assert r.status_code == 200, r.text
    assert r.json()["stars"] == 3 and r.json()["model_ok"] is True
    call = fake_llm["calls"][-1]
    assert call["model"] == "gemma3:4b" and call["messages"][0]["images"]
    # the model drifts into Chinese -> a safe dialect message instead
    fake_llm["replies"].append(json.dumps({"feedback_ar": "很好", "stars": 3}))
    r = client.post("/api/notebook/check", headers=headers, data={"task": "ب"}, files={"image": ("n.png", PNG, "image/png")})
    assert r.json()["model_ok"] is False and "الصورة" in r.json()["feedback_ar"]
    bad = client.post("/api/notebook/check", headers=headers, data={"task": "ب"},
                      files={"image": ("n.txt", b"hello", "text/plain")})
    assert bad.status_code == 415


def test_notebook_check_unavailable_without_model(client, admin_headers):
    headers = _student(client, admin_headers, "note.kid2", 1)
    assert client.get("/api/notebook/status", headers=headers).json()["available"] is False
    r = client.post("/api/notebook/check", headers=headers, data={"task": "ب"}, files={"image": ("n.png", PNG, "image/png")})
    assert r.status_code == 503


def _pdf() -> bytes:
    doc = fitz.open()
    for text in ("The water cycle\nWater evaporates from the sea. Clouds form in the sky. Rain falls on the land.",
                 "Plants need water.\nThey drink it through their roots."):
        page = doc.new_page()
        page.insert_text((72, 72), text)
    doc.new_page()  # an empty (scanned-like) page
    return doc.tobytes()


def test_pdf_to_lesson_draft_and_save(client, admin_headers, fake_llm):
    r = client.post("/api/admin/pdf-import", headers=admin_headers, files={"file": ("b.pdf", _pdf(), "application/pdf")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert [p["scanned"] for p in body["pages"]] == [False, False, True]
    subject = next(s for s in client.get("/api/subjects", headers=admin_headers).json() if s["code"] == "science")
    fake_llm["replies"].append(json.dumps({
        "title_ar": "دورة الماء", "title_en": "The water cycle", "summary_ar": "الماء يتبخر ثم ينزل مطرًا.",
        "explain_ar": "يتبخر الماء من البحر وتتكوّن الغيوم ثم ينزل المطر.", "explain_en": "Water evaporates...",
        "cartoon": [{"speaker": "owl", "say_ar": "تعالوا نشوف رحلة نقطة الماء!"}, {"speaker": "x", "say_ar": "مطر!"}],
        "questions": [{"prompt_ar": "من أين يتبخر الماء؟", "options": [{"ar": "البحر"}, {"ar": "الحجر"}], "correct_index": 0},
                      {"prompt_ar": "سؤال خاطئ", "options": [{"ar": "أ"}], "correct_index": 3}]}))
    d = client.post("/api/admin/pdf-import/draft", headers=admin_headers,
                    json={"token": body["token"], "subject_id": subject["id"], "first_page": 1, "last_page": 2}).json()
    assert d["source"] == "ai" and d["title_ar"] == "دورة الماء" and "evaporates" in d["source_text"]
    assert len(d["questions"]) == 1 and d["cartoon"][1]["speaker"] == "owl"
    d["subject_id"] = subject["id"]
    saved = client.post("/api/admin/pdf-import/lesson", headers=admin_headers, json=d)
    assert saved.status_code == 201, saved.text
    assert saved.json()["is_published"] is False
    lesson = client.get(f"/api/lessons/{saved.json()['lesson_id']}", headers=admin_headers).json()
    assert lesson["title_ar"] == "دورة الماء"


def test_pdf_draft_without_model_and_validation(client, admin_headers):
    r = client.post("/api/admin/pdf-import", headers=admin_headers, files={"file": ("b.pdf", _pdf(), "application/pdf")})
    token = r.json()["token"]
    subject = client.get("/api/subjects", headers=admin_headers).json()[0]
    d = client.post("/api/admin/pdf-import/draft", headers=admin_headers,
                    json={"token": token, "subject_id": subject["id"], "first_page": 1, "last_page": 1}).json()
    assert d["source"] == "rules" and d["title_ar"] == "The water cycle"
    assert client.post("/api/admin/pdf-import/draft", headers=admin_headers,
                       json={"token": token, "subject_id": subject["id"], "first_page": 1, "last_page": 9}).status_code == 422
    assert client.post("/api/admin/pdf-import", headers=admin_headers,
                       files={"file": ("x.pdf", b"not a pdf", "application/pdf")}).status_code == 415
    assert client.post("/api/admin/pdf-import/draft", headers=admin_headers,
                       json={"token": "../../etc", "subject_id": 1, "first_page": 1, "last_page": 1}).status_code == 422


def test_vision_reply_catches_praise_for_the_wrong_letter():
    from app.services import vision_service as vs
    wrong = json.dumps({"seen": "أرى الحرف 'ب' خمس مرات", "matches": True, "stars": 3, "feedback_ar": "ممتاز يا بطل!"})
    r = vs.parse_reply(wrong, "اكتب الرقم «٥» خمس مرّات")
    assert r["matches"] is False and r["stars"] == 1 and "غير المطلوب" in r["feedback_ar"]
    right = json.dumps({"seen": "الحرف «ب» مكتوب خمس مرات", "matches": True, "stars": 1, "feedback_ar": "خطّك حلو يا بطل!"})
    r = vs.parse_reply(right, "اكتب حرف «ب» عدّة مرّات")
    assert r["matches"] is True and r["stars"] == 2
