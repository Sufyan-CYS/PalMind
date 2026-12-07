"""Online narrator (ElevenLabs): used when configured, stored for offline replay, Piper as fallback."""
import io
import json
import urllib.error

from app.services import cloud_voice, voice_service

MP3 = b"ID3" + b"\x00" * 400


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _configure(monkeypatch, tmp_path):
    monkeypatch.setattr(cloud_voice, "ELEVENLABS_API_KEY", "test-key")
    monkeypatch.setattr(cloud_voice, "ELEVENLABS_VOICE_ID", "voice123")
    monkeypatch.setattr(cloud_voice, "STORE_DIR", tmp_path / "voice")
    monkeypatch.setitem(cloud_voice._state, "down_until", 0.0)


def test_cloud_voice_is_called_once_then_plays_from_disk(client, monkeypatch, tmp_path):
    _configure(monkeypatch, tmp_path)
    calls = []

    def fake_urlopen(req, timeout):
        calls.append(req)
        return FakeResponse(MP3)
    monkeypatch.setattr(cloud_voice.urllib.request, "urlopen", fake_urlopen)
    r = client.get("/api/voice/speak", params={"text": "يا هلا فيك بمدينة PalMind!", "lang": "ar"})
    assert r.status_code == 200 and r.headers["content-type"] == "audio/mpeg" and r.content == MP3
    req = calls[0]
    assert req.full_url.startswith("https://api.elevenlabs.io/v1/text-to-speech/voice123")
    assert req.get_header("Xi-api-key") == "test-key"
    body = json.loads(req.data)
    assert body["model_id"] == "eleven_v4" and body["language_code"] == "ar" and "بال مايند" in body["text"]
    # second time: stored file, no network (works offline)
    monkeypatch.setattr(cloud_voice.urllib.request, "urlopen", lambda *a, **k: (_ for _ in ()).throw(AssertionError("network")))
    r2 = client.get("/api/voice/speak", params={"text": "يا هلا فيك بمدينة PalMind!", "lang": "ar"})
    assert r2.content == MP3 and len(calls) == 1


def test_offline_falls_back_to_the_local_voice(client, monkeypatch, tmp_path):
    _configure(monkeypatch, tmp_path)

    def offline(*a, **k):
        raise urllib.error.URLError("no internet")
    monkeypatch.setattr(cloud_voice.urllib.request, "urlopen", offline)
    monkeypatch.setattr(voice_service, "synthesize", lambda text, lang=None: b"RIFFfakewav")
    r = client.get("/api/voice/speak", params={"text": "مرحبا", "lang": "ar"})
    assert r.status_code == 200 and r.headers["content-type"] == "audio/wav"
    # while the service is marked down we do not even try the network
    assert cloud_voice._state["down_until"] > 0


def test_status_reports_cloud_voice(client, monkeypatch, tmp_path):
    _configure(monkeypatch, tmp_path)
    body = client.get("/api/voice/status").json()
    assert body["tts_available"] is True and set(body["tts_voices"]) == {"ar", "en"}


def test_without_key_nothing_goes_online(client, monkeypatch, tmp_path):
    monkeypatch.setattr(cloud_voice, "STORE_DIR", tmp_path / "voice")
    monkeypatch.setattr(cloud_voice.urllib.request, "urlopen", lambda *a, **k: (_ for _ in ()).throw(AssertionError("network")))
    monkeypatch.setattr(voice_service, "synthesize", lambda text, lang=None: b"RIFFfakewav")
    r = client.get("/api/voice/speak", params={"text": "مرحبا", "lang": "ar"})
    assert r.headers["content-type"] == "audio/wav"


def test_free_local_narrator_is_preferred_and_stored(client, monkeypatch, tmp_path):
    monkeypatch.setattr(cloud_voice, "LOCAL_NARRATOR_URL", "http://127.0.0.1:8020")
    monkeypatch.setattr(cloud_voice, "STORE_DIR", tmp_path / "voice")
    monkeypatch.setitem(cloud_voice._state, "down_until", 0.0)
    WAV = b"RIFF" + b"\x00" * 300
    calls = []

    def fake_urlopen(req, timeout):
        calls.append(req.full_url)
        return FakeResponse(WAV)
    monkeypatch.setattr(cloud_voice.urllib.request, "urlopen", fake_urlopen)
    r = client.get("/api/voice/speak", params={"text": "يا هلا فيك", "lang": "ar"})
    assert r.headers["content-type"] == "audio/wav" and r.content == WAV
    assert calls == ["http://127.0.0.1:8020/speak"]
    r = client.get("/api/voice/speak", params={"text": "يا هلا فيك", "lang": "ar"})
    assert len(calls) == 1  # stored: plays from disk
    # English is not spoken by the local narrator -> Piper
    monkeypatch.setattr(voice_service, "synthesize", lambda text, lang=None: b"RIFFpiper")
    assert client.get("/api/voice/speak", params={"text": "Hello", "lang": "en"}).content == b"RIFFpiper"


def test_stored_voice_replays_offline_without_its_server(client, monkeypatch, tmp_path):
    """Desktop app: Saad's stored lines play with no narrator server; new sentences use Piper."""
    monkeypatch.setattr(cloud_voice, "LOCAL_NARRATOR_URL", "")
    monkeypatch.setattr(cloud_voice, "STORED_VOICE", "Saad")
    monkeypatch.setattr(cloud_voice, "STORE_DIR", tmp_path / "voice")
    monkeypatch.setattr(cloud_voice.urllib.request, "urlopen", lambda *a, **k: (_ for _ in ()).throw(AssertionError("network")))
    monkeypatch.setattr(voice_service, "synthesize", lambda text, lang=None: b"RIFFpiper")
    spoken = voice_service.prepare_speech_text("يا هلا فيك", "ar")
    (tmp_path / "voice").mkdir()
    SAAD = b"RIFF" + b"\x01" * 300
    (tmp_path / "voice" / f"{cloud_voice._key(spoken, 'ar')}.wav").write_bytes(SAAD)
    assert cloud_voice._voice_tag() == "local|Saad"
    assert client.get("/api/voice/speak", params={"text": "يا هلا فيك", "lang": "ar"}).content == SAAD
    assert client.get("/api/voice/speak", params={"text": "جملة جديدة", "lang": "ar"}).content == b"RIFFpiper"
