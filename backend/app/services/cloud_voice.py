"""Narrator voice in Palestinian/Levantine dialect: a free local model (Leva-TTS server on this
machine, preferred) or the online ElevenLabs Eleven v4 voice.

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

from app.core.config import (
    CONTENT_DIR,
    ELEVENLABS_API_KEY,
    ELEVENLABS_MODEL,
    ELEVENLABS_VOICE_ID,
    LOCAL_NARRATOR_URL,
    LOCAL_NARRATOR_VOICE,
    STORED_VOICE,
)

API = "https://api.elevenlabs.io/v1"
STORE_DIR = CONTENT_DIR / "voice"
TIMEOUT_S = 20
BACKOFF_S = 120
LOCAL_BACKOFF_S = 10
_state = {"down_until": 0.0}
_lock = threading.Lock()


class CloudVoiceError(RuntimeError):
    pass


def provider() -> str:
    if LOCAL_NARRATOR_URL:
        return "local"
    if ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID:
        return "elevenlabs"
    return ""


def configured() -> bool:
    return bool(provider())


def _local_voice() -> str:
    """The local narrator whose stored lines we use: the running server's, or a replay-only voice."""
    return LOCAL_NARRATOR_VOICE if LOCAL_NARRATOR_URL else STORED_VOICE


def _voice_tag() -> str:
    v = _local_voice()
    return f"local|{v}" if v else f"{ELEVENLABS_MODEL}|{ELEVENLABS_VOICE_ID}"


def _key(text: str, lang: str) -> str:
    return hashlib.sha1(f"{_voice_tag()}|{lang}|{text}".encode("utf-8")).hexdigest()


def stored(text: str, lang: str) -> Path | None:
    if not (_local_voice() or ELEVENLABS_VOICE_ID):
        return None
    for ext in (".wav", ".mp3"):
        p = STORE_DIR / f"{_key(text, lang)}{ext}"
        if p.exists():
            return p
    return None


def media_type(path_or_bytes) -> str:
    data = path_or_bytes if isinstance(path_or_bytes, bytes) else path_or_bytes.read_bytes()[:4]
    return "audio/wav" if data[:4] == b"RIFF" else "audio/mpeg"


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
        raise CloudVoiceError("narrator recently unreachable - using the Piper voice")
    if provider() == "local":
        return _speak_local(text, lang)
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


def _speak_local(text: str, lang: str) -> bytes:
    """Free local narrator (tools/leva_server.py). Arabic only; English stays with Piper."""
    if lang != "ar":
        raise CloudVoiceError("the local narrator speaks Arabic only")
    req = urllib.request.Request(f"{LOCAL_NARRATOR_URL}/speak", data=json.dumps({"text": text}).encode("utf-8"),
                                 method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:  # noqa: S310 - local URL from settings
            audio = r.read()
    except (urllib.error.URLError, OSError, ValueError) as e:
        with _lock:  # the local server may still be loading its model: try again soon
            _state["down_until"] = time.time() + LOCAL_BACKOFF_S
        raise CloudVoiceError(str(e)) from e
    if audio[:4] != b"RIFF":
        raise CloudVoiceError("the local narrator returned no audio")
    STORE_DIR.mkdir(parents=True, exist_ok=True)
    (STORE_DIR / f"{_key(text, lang)}.wav").write_bytes(audio)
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
