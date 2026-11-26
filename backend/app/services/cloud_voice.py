"""Online voice (ElevenLabs Eleven v4) for a natural Palestinian-dialect narrator.

* Used only when an API key and a voice are configured (``.env``: PALMIND_ELEVENLABS_API_KEY,
  PALMIND_ELEVENLABS_VOICE_ID). The dialect comes from the chosen voice - a Palestinian voice from
  the ElevenLabs library, or a consented clone of a real Palestinian teacher.
* Every line is stored once in ``data/content/voice/``. A stored line plays from disk, so
  everything that was ever spoken online keeps working offline (and costs nothing the second time).
* No internet / quota / error: the caller falls back to the local Piper voice; after a failure the
  service is not retried for a short while, so children never wait on a dead connection.
"""
from __future__ import annotations

import hashlib
import json
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

from app.core.config import CONTENT_DIR, ELEVENLABS_API_KEY, ELEVENLABS_MODEL, ELEVENLABS_VOICE_ID

API = "https://api.elevenlabs.io/v1"
STORE_DIR = CONTENT_DIR / "voice"
TIMEOUT_S = 20
BACKOFF_S = 120
_state = {"down_until": 0.0}
_lock = threading.Lock()


class CloudVoiceError(RuntimeError):
    pass


def configured() -> bool:
    return bool(ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID)


def _key(text: str, lang: str) -> str:
    return hashlib.sha1(f"{ELEVENLABS_MODEL}|{ELEVENLABS_VOICE_ID}|{lang}|{text}".encode("utf-8")).hexdigest()


def stored(text: str, lang: str) -> Path | None:
    if not ELEVENLABS_VOICE_ID:
        return None
    p = STORE_DIR / f"{_key(text, lang)}.mp3"
    return p if p.exists() else None


def _request(path: str, payload: dict | None = None, query: str = "") -> bytes:
    req = urllib.request.Request(f"{API}{path}{query}", method="POST" if payload is not None else "GET",
                                 data=json.dumps(payload).encode("utf-8") if payload is not None else None,
                                 headers={"xi-api-key": ELEVENLABS_API_KEY, "Content-Type": "application/json",
                                          "Accept": "audio/mpeg" if payload is not None else "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:  # noqa: S310 - fixed https endpoint
        return r.read()


def speak(text: str, lang: str) -> bytes:
    """MP3 bytes for ``text`` (already cleaned for speech). Stored lines need no internet."""
    hit = stored(text, lang)
    if hit:
        return hit.read_bytes()
    if not configured():
        raise CloudVoiceError("ElevenLabs is not configured")
    if time.time() < _state["down_until"]:
        raise CloudVoiceError("ElevenLabs recently unreachable - using the local voice")
    body = {"text": text, "model_id": ELEVENLABS_MODEL, "language_code": lang,
            "voice_settings": {"stability": 0.5, "similarity_boost": 0.8, "use_speaker_boost": True}}
    try:
        audio = _request(f"/text-to-speech/{ELEVENLABS_VOICE_ID}", body, "?output_format=mp3_44100_128")
    except (urllib.error.URLError, OSError, ValueError) as e:
        with _lock:
            _state["down_until"] = time.time() + BACKOFF_S
        raise CloudVoiceError(str(e)) from e
    if len(audio) < 200:
        raise CloudVoiceError("empty audio from ElevenLabs")
    STORE_DIR.mkdir(parents=True, exist_ok=True)
    (STORE_DIR / f"{_key(text, lang)}.mp3").write_bytes(audio)
    return audio


def list_voices() -> list[dict]:
    """Voices in the account (add Palestinian voices from the ElevenLabs Voice Library first)."""
    data = json.loads(_request("/voices"))
    return [{"voice_id": v["voice_id"], "name": v.get("name", ""), "labels": v.get("labels", {}),
             "category": v.get("category", "")} for v in data.get("voices", [])]


def sample(voice_id: str, text: str, lang: str = "ar") -> bytes:
    """One-off sample with any voice (used to compare voices before choosing one)."""
    body = {"text": text, "model_id": ELEVENLABS_MODEL, "language_code": lang}
    return _request(f"/text-to-speech/{voice_id}", body, "?output_format=mp3_44100_128")
