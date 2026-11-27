"""The desktop launcher (palmind_desktop.py) is not imported by the app, so check it here."""
import importlib
import sys
from pathlib import Path


def _launcher():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    return importlib.import_module("palmind_desktop")


def test_launcher_imports_and_prefers_the_bigger_mentor_model(monkeypatch):
    d = _launcher()
    assert d.MENTOR_MODELS == ("qwen2.5:7b", "qwen2.5:3b")
    monkeypatch.delenv("PALMIND_OLLAMA_MODEL", raising=False)
    monkeypatch.setattr(d, "_start_ollama", lambda: None)
    monkeypatch.setattr(d, "_get_json", lambda url, timeout=1.5: {"models": [{"name": "qwen2.5:3b"}, {"name": "gemma3:4b"}]})
    d._choose_mentor_model()
    import os
    assert os.environ["PALMIND_OLLAMA_MODEL"] == "qwen2.5:3b"
    monkeypatch.delenv("PALMIND_OLLAMA_MODEL")
    monkeypatch.setattr(d, "_get_json", lambda url, timeout=1.5: {"models": [{"name": "qwen2.5:3b"}, {"name": "qwen2.5:7b"}]})
    d._choose_mentor_model()
    assert os.environ["PALMIND_OLLAMA_MODEL"] == "qwen2.5:7b"
    monkeypatch.delenv("PALMIND_OLLAMA_MODEL")


def test_narrator_config_points_the_app_at_saad(monkeypatch, tmp_path):
    import json
    import os
    d = _launcher()
    monkeypatch.delenv("PALMIND_LOCAL_NARRATOR_URL", raising=False)
    (tmp_path / "data" / "logs").mkdir(parents=True)
    d._start_narrator(tmp_path)  # no narrator.json: nothing changes (school computers)
    assert "PALMIND_LOCAL_NARRATOR_URL" not in os.environ
    (tmp_path / "data" / "narrator.json").write_text(json.dumps({"python": "C:/nope/python.exe", "script": "C:/nope/x.py",
                                                                 "speaker": "Saad", "port": 8099}), encoding="utf-8")
    monkeypatch.setattr(d, "_get_json", lambda url, timeout=1.5: None)
    d._start_narrator(tmp_path)  # configured but missing on disk: stays on stored lines + Piper
    assert "PALMIND_LOCAL_NARRATOR_URL" not in os.environ
    monkeypatch.setattr(d, "_get_json", lambda url, timeout=1.5: {"ok": True})
    d._start_narrator(tmp_path)  # already running: just use it
    assert os.environ["PALMIND_LOCAL_NARRATOR_URL"] == "http://127.0.0.1:8099"
    assert os.environ["PALMIND_LOCAL_NARRATOR_VOICE"] == "Saad"
    monkeypatch.delenv("PALMIND_LOCAL_NARRATOR_URL")
    monkeypatch.delenv("PALMIND_LOCAL_NARRATOR_VOICE")


def test_fixed_lines_cover_stories_games_and_the_interface():
    from app import cli
    lines = set(cli.fixed_lines())
    assert "عندي قطّة صغيرة." in lines  # story sentence
    assert "قطّة" in lines or "قطّة صغيرة" in lines or "صغيرة" in lines  # single words for tap-to-hear
    assert "أرنب" in lines and "سَ" in lines  # phonics word and syllable
    assert "قصصي" in lines and "الألعاب" in lines  # interface labels read on press
    assert not any("${" in line for line in lines)
