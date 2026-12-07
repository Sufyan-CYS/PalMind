"""Client for a local large language model served by Ollama (default: Qwen2.5 7B).

Everything stays on the school's own machine: no internet, no cloud API, no student
data leaves the server. When Ollama is not running, ``available()`` is False and every
caller falls back to PalMind's rule-based behaviour.
"""
from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.request
from typing import Any

from app.core.config import OLLAMA_MODEL, OLLAMA_TIMEOUT, OLLAMA_URL, OLLAMA_VISION_MODEL

_status_cache: dict[str, Any] = {"at": 0.0, "value": None}


class LLMUnavailable(RuntimeError):
    pass


def _request(path: str, payload: dict | None = None, timeout: float = 3) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(OLLAMA_URL + path, data=data, method="POST" if data else "GET",
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 - local URL from settings
        return json.loads(r.read().decode("utf-8"))


def status(force: bool = False) -> dict:
    """{'available', 'model', 'installed_models'} - cached for 30 s."""
    if not force and _status_cache["value"] is not None and time.time() - _status_cache["at"] < 30:
        return _status_cache["value"]
    try:
        tags = _request("/api/tags")
        names = [m.get("name", "") for m in tags.get("models", [])]
        value = {"available": OLLAMA_MODEL in names, "model": OLLAMA_MODEL, "installed_models": names}
    except (urllib.error.URLError, OSError, ValueError):
        value = {"available": False, "model": OLLAMA_MODEL, "installed_models": []}
    _status_cache.update(at=time.time(), value=value)
    return value


def available() -> bool:
    return bool(status()["available"])


def installed(model: str) -> bool:
    return model in status()["installed_models"]


def vision_available() -> bool:
    return installed(OLLAMA_VISION_MODEL)


_THINK = re.compile(r"<think>.*?(</think>|$)", re.S)


def chat(messages: list[dict[str, Any]], *, json_mode: bool = False, max_tokens: int = 350,
         temperature: float = 0.2, model: str | None = None) -> str:
    """Send a chat to the local model and return its reply text.

    ``model`` picks another installed model (e.g. the vision model); messages may carry
    ``images`` (base64) for vision models. Qwen3 "thinking" is switched off and stripped."""
    model = model or OLLAMA_MODEL
    if not (available() if model == OLLAMA_MODEL else installed(model)):
        raise LLMUnavailable(f"Local model {model} is not available (is Ollama running?)")
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "stream": False,
        "keep_alive": "30m",
        "options": {"temperature": temperature, "num_predict": max_tokens},
    }
    if json_mode:
        payload["format"] = "json"
    if model.startswith("qwen3"):
        payload["think"] = False
    try:
        out = _request("/api/chat", payload, timeout=OLLAMA_TIMEOUT)
    except (urllib.error.URLError, OSError, ValueError) as e:
        _status_cache["value"] = None
        raise LLMUnavailable(str(e)) from e
    text = _THINK.sub("", (out.get("message") or {}).get("content", "")).strip()
    if not text:
        raise LLMUnavailable("Empty reply from the local model")
    return text


# Qwen models occasionally drift into Chinese mid-answer; children must never see that.
_CJK = re.compile(r"[぀-ヿ㐀-䶿一-鿿가-힯]")
_ARABIC = re.compile(r"[؀-ۿ]")
_LATIN = re.compile(r"[A-Za-z]")


def language_ok(text: str, lang: str, source: str = "") -> bool:
    if _CJK.search(text):
        return False
    if lang == "ar":
        letters = len(_ARABIC.findall(text)) + len(_LATIN.findall(text))
        if letters == 0 or len(_ARABIC.findall(text)) / letters < 0.7:
            return False
        # Latin words are only allowed when they come from the source material (e.g. an English
        # lesson's vocabulary); a stray "verte" or "important" in an Arabic answer is rejected.
        allowed = {w.lower() for w in _LATIN_WORD.findall(source)}
        return all(w.lower() in allowed for w in _LATIN_WORD.findall(text))
    return True


_LATIN_WORD = re.compile(r"[A-Za-z]{3,}")


def chat_in_language(messages: list[dict[str, str]], lang: str, **kwargs: Any) -> str:
    """``chat`` that guarantees the reply is in Arabic/English: one retry, then LLMUnavailable."""
    source = "\n".join(m["content"] for m in messages)
    reply = chat(messages, **kwargs)
    good = _usable(reply, lang, source)
    if good:
        return good
    reminder = ("تذكير مهم: اكتب الإجابة كاملة باللغة العربية فقط، بدون أي لغة أخرى."
                if lang == "ar" else "Important: write the whole answer in English only.")
    retry = messages + [{"role": "assistant", "content": reply[:200]}, {"role": "user", "content": reminder}]
    good = _usable(chat(retry, **kwargs), lang, source)
    if good:
        return good
    raise LLMUnavailable("The model answered in the wrong language")


_SENTENCE_END = re.compile(r"[.!؟?۔]")


def salvage(text: str, lang: str, source: str = "", min_chars: int = 40) -> str | None:
    """When the model drifts into another language mid-answer, keep the complete sentences
    written before the drift (e.g. "...للخلية. الريبوسوم يصنع البروتينات." + Chinese -> first part)."""
    cut = _CJK.search(text)
    head = text[: cut.start()] if cut else text
    ends = list(_SENTENCE_END.finditer(head))
    if not ends:
        return None
    head = head[: ends[-1].end()].strip()
    return head if len(head) >= min_chars and language_ok(head, lang, source) else None


def _usable(reply: str, lang: str, source: str) -> str | None:
    if language_ok(reply, lang, source):
        return reply
    return salvage(reply, lang, source)


def warm_up() -> None:
    """Load the model into memory in the background so the first student does not wait."""
    try:
        if available():
            chat([{"role": "user", "content": "مرحبا"}], max_tokens=5)
    except LLMUnavailable:
        pass
