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
