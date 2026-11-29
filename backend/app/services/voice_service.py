"""Offline voice for PalMind - both directions, no internet needed.

* Speech-to-text (voice answers): faster-whisper. The best downloaded model is used
  (``small`` if present, else ``base``; override with PALMIND_WHISPER_SIZE).
  Download once with ``python -m app.cli download-voice-model --size small``.
* Text-to-speech (natural voice on every device): Piper with the Arabic voice
  ``ar_JO-kareem-medium`` and English ``en_US-lessac-medium`` in ``data/models/piper``.
  Generated audio is cached on disk so repeated phrases play instantly.

If a package or model is missing the matching feature reports itself unavailable and
the rest of PalMind keeps working (the browser's own speech voices are used instead).
"""
from __future__ import annotations

import hashlib
import io
import os
import re
import shutil
import tempfile
import threading
import wave
from pathlib import Path

from app.core.config import CACHE_DIR, MODELS_DIR

WHISPER_SIZES = ("small", "base", "tiny")
PIPER_DIR = MODELS_DIR / "piper"
PIPER_VOICES = {"ar": "ar_JO-kareem-medium", "en": "en_US-lessac-medium"}
TTS_CACHE_DIR = CACHE_DIR / "tts"
TTS_CACHE_MAX_FILES = 800
ARABIC = re.compile(r"[؀-ۿ]")

_stt_model = None
_stt_dir: Path | None = None
_voices: dict[str, object] = {}
_lock = threading.Lock()
# Piper voices (and their onnx sessions / diacritizer) are not thread-safe: one synthesis per voice at a time
_synth_locks = {"ar": threading.Lock(), "en": threading.Lock()}


class VoiceUnavailable(RuntimeError):
    pass


def _installed(module: str) -> bool:
    # the desktop app switches off a voice library that failed its start-up check
    if module in os.getenv("PALMIND_DISABLE_MODULES", "").split(","):
        return False
    try:
        __import__(module)
    except ImportError:
        return False
    return True


# ---------------------------------------------------------------- speech-to-text
def whisper_dir() -> Path | None:
    """Folder of the speech-recognition model to use, or None if none is downloaded."""
    explicit = os.getenv("PALMIND_WHISPER_SIZE")
    for size in ([explicit] if explicit else WHISPER_SIZES):
        d = MODELS_DIR / f"whisper-{size}"
        if (d / "model.bin").exists():
            return d
    return None


def status() -> dict:
    stt_pkg = _installed("faster_whisper")
    wdir = whisper_dir()
    tts = tts_status()
    return {
        "available": stt_pkg and wdir is not None,   # speech-to-text (kept for compatibility)
        "package_installed": stt_pkg,
        "model_ready": wdir is not None,
        "model": wdir.name if wdir else None,
        "tts_available": tts["available"],
        "tts_voices": tts["voices"],
    }


def _get_stt():
    global _stt_model, _stt_dir
    wdir = whisper_dir()
    if not _installed("faster_whisper") or wdir is None:
        raise VoiceUnavailable("Voice input is not installed on this server "
                               "(run: python -m app.cli download-voice-model --size small)")
    with _lock:
        if _stt_model is None or _stt_dir != wdir:
            from faster_whisper import WhisperModel
            _stt_model = WhisperModel(str(wdir), device="cpu", compute_type="int8")
            _stt_dir = wdir
    return _stt_model


def transcribe(audio: bytes, language: str) -> str:
    """Return the text spoken in ``audio`` (webm/opus, ogg, wav ...)."""
    model = _get_stt()
    segments, _info = model.transcribe(io.BytesIO(audio), language=language, beam_size=1, vad_filter=True)
    return " ".join(seg.text.strip() for seg in segments).strip()


ACCURATE_SIZE = "large-v3-turbo"  # +4.7 points word accuracy on Arabic test clips, ~3x slower on CPU
_acc_model = None


def transcribe_accurate(audio: bytes, language: str) -> str:
    """Slower but more accurate recognition for recitation and reading checks, where every word is scored.
    Falls back to the everyday model when the large one is not downloaded."""
    global _acc_model
    adir = MODELS_DIR / f"whisper-{ACCURATE_SIZE}"
    if not (_installed("faster_whisper") and (adir / "model.bin").exists()):
        return transcribe(audio, language)
    with _lock:
        if _acc_model is None:
            from faster_whisper import WhisperModel
            _acc_model = WhisperModel(str(adir), device="cpu", compute_type="int8")
    segments, _info = _acc_model.transcribe(io.BytesIO(audio), language=language, beam_size=5, vad_filter=True)
    return " ".join(seg.text.strip() for seg in segments).strip()


def download_model(size: str = "small") -> Path:
    """Download a Whisper model once from Hugging Face (needs internet only this one time)."""
    if not _installed("faster_whisper"):
        raise VoiceUnavailable("Install the voice packages first: pip install -r requirements-voice.txt")
    from faster_whisper.utils import download_model as _download
    target = MODELS_DIR / f"whisper-{size}"
    target.mkdir(parents=True, exist_ok=True)
    _download(size, output_dir=str(target))
    return target


# ---------------------------------------------------------------- text-to-speech
def tts_status() -> dict:
    from app.services import cloud_voice

    voices = [lang for lang, name in PIPER_VOICES.items() if (PIPER_DIR / f"{name}.onnx").exists()]
    local = _installed("piper") and bool(voices)
    if cloud_voice.configured():
        return {"available": True, "voices": ["ar", "en"], "engine": cloud_voice.provider() + ("+piper" if local else "")}
    return {"available": local, "voices": voices if local else [], "engine": "piper" if local else "none"}


def _espeak_data_dir() -> Path:
    """Piper's phonemizer (espeak-ng, a C library) cannot open non-ASCII paths such as an
    Arabic folder name, so its data is copied once to an ASCII location when needed."""
    from piper.voice import ESPEAK_DATA_DIR
    src = Path(ESPEAK_DATA_DIR)
    if str(src).isascii():
        return src
    base = Path(os.getenv("LOCALAPPDATA") or tempfile.gettempdir())
    target = base / "PalMind" / "espeak-ng-data"
    if not str(target).isascii():
        target = Path(tempfile.gettempdir()) / "palmind-espeak-ng-data"
    if not (target / "phontab").exists():
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(src, target, dirs_exist_ok=True)
    return target


def _voice(lang: str):
    if lang not in _voices:
        with _lock:
            if lang not in _voices:
                from piper import PiperVoice
                path = PIPER_DIR / f"{PIPER_VOICES[lang]}.onnx"
                _voices[lang] = PiperVoice.load(str(path), espeak_data_dir=_espeak_data_dir())
    return _voices[lang]


def detect_lang(text: str, fallback: str = "ar") -> str:
    if ARABIC.search(text):
        return "ar"
    return "en" if re.search(r"[A-Za-z]", text) else fallback


# ---- voice quality ---------------------------------------------------------------
# Slightly slower and steadier than Piper's defaults: clearer for young children.
VOICE_TUNING = {
    "ar": {"length_scale": 1.12, "noise_scale": 0.55, "noise_w_scale": 0.7},
    "en": {"length_scale": 1.05, "noise_scale": 0.6, "noise_w_scale": 0.75},
}
SENTENCE_PAUSE_S = 0.22
LEAD_IN_S = 0.06
FADE_S = 0.012
TTS_VERSION = "v2"  # bump when the audio pipeline changes so cached files are regenerated

_EMOJI = re.compile(
    "[\U0001F000-\U0001FAFF☀-➿⬀-⯿️‍←-⇿⌀-⏿]", flags=re.UNICODE)
_SYMBOLS = re.compile(r"[•·*#_~`|<>\[\]{}«»\"“”]")


def prepare_speech_text(text: str, lang: str) -> str:
    """Make UI / model text pleasant to listen to: no emoji, bullets or markdown, brand read naturally."""
    t = _EMOJI.sub(" ", text)
    t = _SYMBOLS.sub(" ", t)
    t = re.sub(r"\s*[—–-]{1,2}\s*", "، " if lang == "ar" else ", ", t)
    t = re.sub(r"\bpal\s*mind\b", "بال مايند" if lang == "ar" else "Pal Mind", t, flags=re.IGNORECASE)
    t = re.sub(r"\s*\n+\s*", ". ", t)
    t = re.sub(r"\s+", " ", t).strip(" ،,.")
    if t and t[-1] not in ".!?؟":
        t += "."
    return t


def _render(lang: str, text: str) -> bytes:
    """Synthesize sentence by sentence, join with short natural pauses, add soft fades, return WAV."""
    import numpy as np
    from piper import SynthesisConfig

    voice = _voice(lang)
    cfg = SynthesisConfig(normalize_audio=True, volume=0.92, **VOICE_TUNING[lang])
    rate = voice.config.sample_rate
    pause = np.zeros(int(rate * SENTENCE_PAUSE_S), dtype=np.float32)
    fade = max(1, int(rate * FADE_S))
    parts = [np.zeros(int(rate * LEAD_IN_S), dtype=np.float32)]
    with _synth_locks[lang]:
        chunks = list(voice.synthesize(text, syn_config=cfg))
    for chunk in chunks:
        audio = np.asarray(chunk.audio_float_array, dtype=np.float32).copy()
        if audio.size > 2 * fade:
            ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
            audio[:fade] *= ramp
            audio[-fade:] *= ramp[::-1]
        parts += [audio, pause]
    samples = np.concatenate(parts)
    peak = float(np.max(np.abs(samples))) or 1.0
    pcm = (np.clip(samples / peak * 0.89, -1, 1) * 32767).astype(np.int16)  # ~ -1 dBFS peak
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(pcm.tobytes())
    return buf.getvalue()


def synthesize(text: str, lang: str | None = None) -> bytes:
    """Speak ``text`` with the local Piper voice and return WAV bytes (cached on disk)."""
    lang = lang if lang in PIPER_VOICES else detect_lang(text)
    text = prepare_speech_text(text, lang)
    if not text:
        raise ValueError("empty text")
    if not (_installed("piper") and (PIPER_DIR / f"{PIPER_VOICES[lang]}.onnx").exists()):
        raise VoiceUnavailable(f"No local voice installed for '{lang}'")
    key = hashlib.sha1(f"{TTS_VERSION}|{PIPER_VOICES[lang]}|{text}".encode("utf-8")).hexdigest()
    cached = TTS_CACHE_DIR / f"{key}.wav"
    if cached.exists():
        return cached.read_bytes()
    data = _render(lang, text)
    TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cached.write_bytes(data)
    _trim_cache()
    return data


def synthesize_any(text: str, lang: str | None = None) -> tuple[bytes, str]:
    """Best voice available: the online Palestinian narrator (ElevenLabs, stored for offline use),
    else the local Piper voice. Returns (audio bytes, media type)."""
    from app.services import cloud_voice

    lang = lang if lang in PIPER_VOICES else detect_lang(text)
    if lang == "ar" and detect_lang(text) == "en":
        lang = "en"  # an English sentence on an Arabic page: Saad's Arabic voice would mangle it
    spoken = prepare_speech_text(text, lang)
    if not spoken:
        raise ValueError("empty text")
    if cloud_voice.configured() or cloud_voice.stored(spoken, lang):
        try:
            audio = cloud_voice.speak(spoken, lang)
            return audio, cloud_voice.media_type(audio)
        except cloud_voice.CloudVoiceError:
            pass  # offline / quota: the local voice takes over
    return synthesize(text, lang), "audio/wav"


def _trim_cache() -> None:
    files = sorted(TTS_CACHE_DIR.glob("*.wav"), key=lambda p: p.stat().st_mtime)
    for old in files[:-TTS_CACHE_MAX_FILES]:
        old.unlink(missing_ok=True)
