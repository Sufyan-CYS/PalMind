"""Notebook photo check: a local vision model (Gemma 3 4B via Ollama) looks at a photo of the
child's notebook and gives short, kind feedback in Palestinian dialect. Nothing leaves the server.

The model only *describes and encourages*; it never gives a grade that counts. Stars are a
playful hint (1-3), the teacher keeps the real assessment."""
from __future__ import annotations

import base64
import json
import re

from app.core.config import OLLAMA_VISION_MODEL
from app.services import llm_service

MAX_BYTES = 6 * 1024 * 1024
IMAGE_MAGIC = (b"\xff\xd8\xff", b"\x89PNG", b"RIFF")  # jpeg, png, webp

PROMPT = """أنت معلّم لطيف لأطفال فلسطينيين في الصف {grade}. هذه صورة من دفتر الطالب.
المطلوب من الطالب: {task}
خطوة 1: صف بدقة ما هو مكتوب أو مرسوم فعلًا في الصورة.
خطوة 2: قارن ذلك بالمطلوب. إذا كتب الطالب شيئًا آخر غير المطلوب (حرفًا أو رقمًا أو كلمة مختلفة) فإن matches = false و stars = 1.
أجب بصيغة JSON فقط:
{{"seen": "ما هو مكتوب فعلًا (جملة قصيرة)", "required": "ما هو المطلوب باختصار", "matches": true/false,
  "stars": 1-3, "feedback_ar": "جملتان قصيرتان مشجّعتان باللهجة الفلسطينية البسيطة: ماذا أحسن، وماذا يحسّن"}}
قواعد: لا تذكر أي شيء عن شكل الطفل أو مكانه. إذا كانت الصورة غير واضحة أو ليست دفترًا قل ذلك بلطف واجعل matches false.
اكتب بالعربية فقط."""

WRONG_TARGET = "شكلك كتبت شي غير المطلوب يا بطل. اقرأ المطلوب كمان مرّة وجرّب، أنا متأكد إنك بتقدر!"
FALLBACK_UNCLEAR = "الصورة مش واضحة كفاية يا بطل. قرّب الدفتر من الكاميرا في مكان فيه ضو وجرّب كمان مرّة."


class VisionUnavailable(RuntimeError):
    pass


def available() -> bool:
    return llm_service.vision_available()


def is_image(data: bytes) -> bool:
    return any(data.startswith(m) for m in IMAGE_MAGIC)


def check_notebook(image: bytes, task: str, grade: int) -> dict:
    if not available():
        raise VisionUnavailable(f"Vision model {OLLAMA_VISION_MODEL} is not installed")
    msg = {"role": "user", "content": PROMPT.format(grade=grade, task=task[:300]),
           "images": [base64.b64encode(image).decode("ascii")]}
    try:
        raw = llm_service.chat([msg], json_mode=True, max_tokens=300, model=OLLAMA_VISION_MODEL, temperature=0.1)
    except llm_service.LLMUnavailable as e:
        raise VisionUnavailable(str(e)) from e
    return parse_reply(raw, task)


def parse_reply(raw: str, task: str) -> dict:
    try:
        data = json.loads(raw)
    except ValueError:
        data = {}
    feedback = str(data.get("feedback_ar") or "").strip()
    if not feedback or not llm_service.language_ok(feedback, "ar", task):
        return {"seen": "", "matches": False, "stars": 1, "feedback_ar": FALLBACK_UNCLEAR, "model_ok": False}
    try:
        stars = min(3, max(1, int(data.get("stars", 2))))
    except (TypeError, ValueError):
        stars = 2
    seen = str(data.get("seen") or "").strip()
    matches = bool(data.get("matches"))
    if not matches:
        stars = 1
    elif stars < 2:  # small models copy "1" from the instructions; a matching page earns at least 2
        stars = 2
    if matches and _wrong_target(task, seen):  # the model praised the wrong letter / number
        matches, stars, feedback = False, 1, WRONG_TARGET
    if not llm_service.language_ok(seen or "نص", "ar", task):
        seen = ""
    return {"seen": seen[:200], "matches": matches, "stars": stars,
            "feedback_ar": feedback[:400], "model_ok": True}


_QUOTED = re.compile("[«\"'“]([^»\"'”]{1,3})[»\"'”]")
_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def _targets(text: str) -> set[str]:
    out = {m.strip() for m in _QUOTED.findall(text)}
    out |= set(re.findall("[0-9٠-٩]", text))
    return {t.translate(_DIGITS) for t in out if t}


def _wrong_target(task: str, seen: str) -> bool:
    """True when the task names a letter/number and the model saw only a different one."""
    want, got = _targets(task), _targets(seen)
    return bool(want and got and not (want & got))
