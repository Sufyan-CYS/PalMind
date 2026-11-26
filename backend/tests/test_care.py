"""Journal (private), safeguarding alerts from the mentor, and the reading fluency check."""
import base64

from app.services import reading_service, safeguarding, voice_service
from tests.test_support import _student

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def test_journal_is_private_and_accepts_text_or_drawing(client, admin_headers):
    a = _student(client, admin_headers, "journal.kid1", 2)
    b = _student(client, admin_headers, "journal.kid2", 2)
    assert client.get("/api/journal/prompt", headers=a).json()["prompt"]
    r = client.post("/api/journal", headers=a, json={"prompt": "شو إشي حلو صار معك اليوم؟", "text": "لعبت مع أخوي"})
    assert r.status_code == 201
    d = client.post("/api/journal", headers=a, json={"drawing_png": "data:image/png;base64," + base64.b64encode(PNG).decode()})
    assert d.status_code == 201 and d.json()["has_drawing"] is True
    assert client.get(f"/api/journal/{d.json()['id']}/drawing", headers=a).content == PNG
    assert len(client.get("/api/journal", headers=a).json()) == 2
    # another child can neither see nor delete it
    assert client.get("/api/journal", headers=b).json() == []
    assert client.get(f"/api/journal/{d.json()['id']}/drawing", headers=b).status_code == 404
    assert client.delete(f"/api/journal/{d.json()['id']}", headers=b).status_code == 404
    assert client.post("/api/journal", headers=a, json={"text": "  "}).status_code == 422
    assert client.post("/api/journal", headers=a, json={"drawing_png": "data:image/png;base64,bm90IGEgcG5n"}).status_code == 422


def test_detection_catches_worry_and_ignores_idioms():
    assert safeguarding.detect("بدّي أموت") == "self_harm"
    assert safeguarding.detect("أبوي بيضربني") == "abuse"
    assert safeguarding.detect("بخاف من البيت") == "danger"
    assert safeguarding.detect("I want to die") == "self_harm"
    assert safeguarding.detect("بدي اموت من الضحك") is None
    assert safeguarding.detect("كيف بضرب ٧ في ٣؟") is None
    assert safeguarding.detect("شو يعني الكسر؟") is None


def test_worrying_message_gets_a_caring_reply_and_alerts_the_teacher(client, admin_headers, fake_llm):
    h = _student(client, admin_headers, "care.kid1", 3)
    r = client.post("/api/mentor/ask", headers=h, json={"message": "حدا بيضربني بالبيت"})
    assert r.status_code == 200, r.text
    reply = r.json()["reply"]
    assert reply["meta"]["intent"] == "safeguarding" and "مش لحالك" in reply["text"]
    assert fake_llm["calls"] == []  # never sent to the model
    alerts = client.get("/api/admin/safeguarding", headers=admin_headers).json()
    mine = next(a for a in alerts if a["student"] == "care.kid1")
    assert mine["category"] == "abuse" and "بيضربني" in mine["excerpt"]
    assert client.get("/api/admin/safeguarding", headers=h).status_code == 403
    assert client.post(f"/api/admin/safeguarding/{mine['id']}/resolve", headers=admin_headers, json={"note": "تواصلنا مع المرشد"}).json()["ok"]
    assert all(a["id"] != mine["id"] for a in client.get("/api/admin/safeguarding", headers=admin_headers).json())


def test_reading_fluency_scores_words_correct_per_minute(client, admin_headers, monkeypatch):
    h = _student(client, admin_headers, "read.kid1", 1)
    passages = client.get("/api/reading", headers=h).json()
    assert passages and passages[0]["last"] is None
    p = passages[0]
    monkeypatch.setattr(voice_service, "transcribe_accurate", lambda audio, lang: p["text"])
    r = client.post(f"/api/reading/{p['id']}/attempt", headers=h, data={"duration_ms": "30000"},
                    files={"audio": ("a.webm", b"\x1a\x45", "audio/webm")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["words_correct"] == body["words_total"] and body["accuracy"] == 1.0
    assert body["wcpm"] == round(body["words_total"] / 0.5, 1)
    assert client.get("/api/reading", headers=h).json()[0]["last"]["wcpm"] == body["wcpm"]


def test_fluency_score_and_band():
    f = reading_service.score("هذا بيتي وأنا أحب بيتي", "هذا بيتي انا احب", 6)
    assert f.words_total == 5 and f.words_correct == 4 and f.wcpm == 40.0
    assert reading_service.band(35, 1) == "on_track" and reading_service.band(20, 1) == "growing"
    assert reading_service.band(5, 1) == "needs_support"
