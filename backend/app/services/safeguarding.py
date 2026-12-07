"""Safeguarding: notice when a child writes something worrying and tell a real adult at once.

* Matching is deliberately simple and transparent (keyword phrases in Palestinian Arabic, MSA and
  English after normalisation) - a false alarm costs a teacher a minute, a missed one costs much more.
* The child gets a warm, fixed reply (never a model-generated one) that thanks them, says they are not
  alone, says honestly that their teacher will be told, and points to the nearest trusted adult.
* No diagnosis and no storage of more than a short excerpt.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import StudentProfile
from app.models.support import SafeguardAlert
from app.services.recitation_service import normalize

# phrases are written as children type them; they are normalised (no diacritics, unified hamza/ta marbuta)
PATTERNS: dict[str, list[str]] = {
    "self_harm": [
        "بدي اموت", "نفسي اموت", "بدي انتحر", "انتحر", "انتحار", "اقتل حالي", "اقتل نفسي", "اذي حالي", "اذي نفسي",
        "بجرح حالي", "بجرح نفسي", "مش بدي اعيش", "ما بدي اعيش", "اريد ان اموت",
        "kill myself", "suicide", "hurt myself", "want to die", "end my life",
    ],
    "abuse": [
        "بيضربني", "بتضربني", "بضربني", "حدا بيضربني", "بيلمسني", "لمسني", "تحرش", "بياذيني", "بتاذيني", "بيعذبني",
        "someone hits me", "hits me", "touched me", "hurts me",
    ],
    "danger": [
        "بخاف من البيت", "بخاف ارجع عالبيت", "حدا بهددني", "بهددني", "مش امن", "انا بخطر", "في حدا بلاحقني",
        "i am in danger", "someone threatens me", "not safe at home",
    ],
}
_NORMALISED = {cat: [normalize(p) for p in phrases] for cat, phrases in PATTERNS.items()}

REPLY_AR = ("شكراً إنك حكيتلي، هاد كتير شجاع منك. اللي بتحس فيه مهم، وإنت مش لحالك. "
            "رح أخبّر معلّمك عشان يكون جنبك ويساعدك. وإذا إنت بخطر هلّق، روح فوراً لأقرب شخص كبير بتثق فيه.")
REPLY_EN = ("Thank you for telling me - that was very brave. What you feel matters, and you are not alone. "
            "I will let your teacher know so they can be there for you. If you are in danger right now, "
            "go straight to the nearest adult you trust.")


IDIOMS = [normalize(p) for p in ("من الضحك", "من الجوع", "من الملل", "من الفرح", "of laughter", "laughing")]


def detect(text: str) -> str | None:
    """Return the category of a worrying message, or None."""
    t = normalize(text.lower())
    if any(i in t for i in IDIOMS):  # "بدي اموت من الضحك" = dying of laughter
        return None
    padded = f" {t} "
    for cat, phrases in _NORMALISED.items():
        if any(p and (f" {p} " in padded or (len(p) > 6 and p in t)) for p in phrases):
            return cat
    return None


def raise_alert(db: Session, profile: StudentProfile, text: str, category: str, source: str = "mentor") -> SafeguardAlert:
    alert = SafeguardAlert(student_id=profile.id, source=source, category=category, excerpt=text.strip()[:300])
    db.add(alert)
    return alert


def reply(lang: str) -> str:
    return REPLY_AR if lang == "ar" else REPLY_EN
