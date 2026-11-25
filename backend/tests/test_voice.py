"""Voice input endpoint (the speech model itself is replaced by a stub here)."""
from app.services import voice_service


def test_status_reports_missing_model(client, monkeypatch, tmp_path):
    monkeypatch.setattr(voice_service, "MODELS_DIR", tmp_path)
    monkeypatch.setattr(voice_service, "PIPER_DIR", tmp_path / "piper")
    body = client.get("/api/voice/status").json()
    assert body["available"] is False and body["model_ready"] is False


def test_transcribe_requires_login(client):
    r = client.post("/api/voice/transcribe", files={"audio": ("a.webm", b"x", "audio/webm")})
    assert r.status_code == 401


def test_transcribe_503_when_not_installed(client, student_headers, monkeypatch):
    def boom(*_a, **_k):
        raise voice_service.VoiceUnavailable("not installed")
    monkeypatch.setattr(voice_service, "transcribe", boom)
    r = client.post("/api/voice/transcribe", headers=student_headers, files={"audio": ("a.webm", b"x", "audio/webm")})
    assert r.status_code == 503


def test_transcribe_returns_text(client, student_headers, monkeypatch):
    seen = {}
    def fake(audio, language):
        seen.update(audio=audio, language=language)
        return "الإجابة الثانية"
    monkeypatch.setattr(voice_service, "transcribe", fake)
    r = client.post("/api/voice/transcribe?language=ar", headers=student_headers,
                    files={"audio": ("a.webm", b"E", "audio/webm")})
    assert r.status_code == 200 and r.json()["text"] == "الإجابة الثانية"
    assert seen == {"audio": b"E", "language": "ar"}


def test_transcribe_validation(client, student_headers):
    assert client.post("/api/voice/transcribe", headers=student_headers,
                       files={"audio": ("a.txt", b"hi", "text/plain")}).status_code == 422
    assert client.post("/api/voice/transcribe?language=fr", headers=student_headers,
                       files={"audio": ("a.webm", b"x", "audio/webm")}).status_code == 422


def test_status_reports_missing_tts(client, monkeypatch, tmp_path):
    monkeypatch.setattr(voice_service, "PIPER_DIR", tmp_path / "piper")
    body = client.get("/api/voice/status").json()
    assert body["tts_available"] is False and body["tts_voices"] == []


def test_speak_returns_wav(client, monkeypatch):
    seen = {}

    def fake(text, lang):
        seen.update(text=text, lang=lang)
        return b"RIFF....WAVE"
    monkeypatch.setattr(voice_service, "synthesize", fake)
    r = client.get("/api/voice/speak", params={"text": "مرحبا", "lang": "ar"})
    assert r.status_code == 200 and r.headers["content-type"] == "audio/wav" and r.content == b"RIFF....WAVE"
    assert seen == {"text": "مرحبا", "lang": "ar"}
    assert client.get("/api/voice/speak", params={"text": "x" * 601}).status_code == 422


def test_speak_503_without_voice(client, monkeypatch, tmp_path):
    monkeypatch.setattr(voice_service, "PIPER_DIR", tmp_path / "none")
    assert client.get("/api/voice/speak", params={"text": "hello"}).status_code == 503


def test_detect_lang():
    assert voice_service.detect_lang("مرحبا") == "ar"
    assert voice_service.detect_lang("Next lesson") == "en"
    assert voice_service.detect_lang("123", fallback="en") == "en"


def test_ai_status(client):
    body = client.get("/api/ai/status").json()
    assert set(body) >= {"llm", "llm_model", "stt", "tts"} and body["llm"] is False


def test_speech_text_is_cleaned_for_listening():
    t = voice_service.prepare_speech_text("🎓 أهلًا بك في PalMind — يلّا نبلّش! • درس «الخلية»", "ar")
    assert t == "أهلًا بك في بال مايند، يلّا نبلّش! درس الخلية."
    assert voice_service.prepare_speech_text("Welcome to PALMIND 🎉", "en") == "Welcome to Pal Mind."
    assert voice_service.prepare_speech_text("🎉 ✨", "ar") == ""
