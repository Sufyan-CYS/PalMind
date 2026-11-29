"""Saad's audio is tidied (tools/voice_trim.py) and English sentences never go to his Arabic voice."""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from voice_trim import tidy, word_count  # noqa: E402

SR = 24000


def _tone(s):
    return 0.5 * np.sin(2 * np.pi * 220 * np.linspace(0, s, int(SR * s), dtype=np.float32))


def _sil(s):
    return np.zeros(int(SR * s), dtype=np.float32)


def test_silence_is_trimmed_and_long_pauses_shortened():
    raw = np.concatenate([_sil(0.8), _tone(0.5), _sil(0.9), _tone(0.6), _sil(0.6)])
    out = tidy(raw, SR, "أهلًا يا بطل.")
    assert len(out) / SR < 1.7  # was 3.4 s: silence gone, the 0.9 s pause shortened, both words kept
    assert len(out) / SR > 1.1


def test_a_letter_sound_keeps_only_its_first_burst():
    raw = np.concatenate([_sil(0.7), _tone(0.35), _sil(0.6), _tone(0.9), _sil(0.4)])  # «خُ» then babble
    assert word_count("خُ.") == 1
    assert len(tidy(raw, SR, "خُ.")) / SR < 0.65


def test_silent_audio_is_left_alone():
    raw = _sil(1.0)
    assert len(tidy(raw, SR, "خُ.")) == len(raw)


def test_english_on_an_arabic_page_uses_the_english_voice(monkeypatch):
    from app.services import cloud_voice, voice_service

    asked = {}
    monkeypatch.setattr(cloud_voice, "configured", lambda: True)
    monkeypatch.setattr(cloud_voice, "stored", lambda text, lang: None)

    def fake_speak(text, lang):
        asked["cloud"] = lang
        raise cloud_voice.CloudVoiceError("the local narrator speaks Arabic only")

    monkeypatch.setattr(cloud_voice, "speak", fake_speak)
    monkeypatch.setattr(voice_service, "synthesize", lambda text, lang=None: asked.setdefault("piper", lang) and b"RIFF")
    voice_service.synthesize_any("Yesterday I went to school.", "ar")
    assert asked["cloud"] == "en" and asked["piper"] == "en"
