"""The smart mentor ('المرشد الذكي').

A fully offline, rule-based tutor: it detects the student's intent (Arabic or
English), reads their real progress / adaptive path from the database, and
searches the lessons of their grade to explain a topic. No external AI API.
"""
from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adaptive_learning.engine import generate_path
from app.models import (
    AdaptiveLearningPath,
    LearningContent,
    Lesson,
    MentorMessage,
    StudentProfile,
    StudentSkillProgress,
    Subject,
)
from app.services import llm_service
from app.services.passport_service import award, get_or_create_passport

INTENTS: dict[str, list[str]] = {
    "greeting": ["مرحبا", "اهلا", "أهلا", "السلام", "صباح", "مساء", "hello", "hi", "hey"],
    "next": ["ماذا", "التالي", "ابدأ", "أبدأ", "ادرس", "أدرس", "next", "start", "what should", "study"],
    "weak": ["ضعف", "ضعيف", "صعب", "اصعب", "أصعب", "weak", "hard", "difficult", "struggle"],
    "progress": ["تقدم", "تقدمي", "مستوى", "مستواي", "نقاط", "نقاطي", "progress", "level", "points", "score"],
    "motivate": ["تعبت", "ملل", "مللت", "حزين", "زهقت", "لا أستطيع", "tired", "bored", "sad", "can't", "give up"],
    "thanks": ["شكرا", "شكراً", "thanks", "thank you"],
}
STOPWORDS = {"ما", "هو", "هي", "في", "من", "على", "عن", "الى", "إلى", "كيف", "لماذا", "اشرح", "اشرحي", "لي",
             "what", "is", "the", "a", "an", "of", "explain", "how", "why", "me", "to", "about", "please", "do"}


def _normalize(text: str) -> str:
    text = text.lower()
    text = re.sub("[إأآا]", "ا", text)
    text = re.sub("ة", "ه", text)
    text = re.sub("ى", "ي", text)
    return text


def detect_intent(text: str) -> str:
    norm = _normalize(text)
    for intent, words in INTENTS.items():
        if any(_normalize(w) in norm for w in words):
            return intent
    return "explain"


def _tokens(text: str) -> set[str]:
    # letters only - the old range ؀-ۿ also swallowed Arabic punctuation (؟ ، ؛)
    words = re.findall(r"[\wء-ي]+", _normalize(text))
    words = [w.strip("_") for w in words if w.strip("_")]
    out = set()
    for w in words:
        if w in STOPWORDS or len(w) < 2:
            continue
        out.add(w)
        if w.startswith("ال") and len(w) > 3:  # strip Arabic definite article
            out.add(w[2:])
        sk = _skeleton(w)
        if sk:
            out.add("~" + sk)
    return out


_PREFIXES = ("وال", "بال", "فال", "كال", "لل", "ال")
_SUFFIXES = ("ات", "ون", "ين", "ان", "ها", "هم")


def _skeleton(word: str) -> str | None:
    """A light Arabic matching key so singular and (broken) plural forms meet:
    الكسر / كسور / الكسور -> كسر, كتاب / الكتب -> كتب. Only for Arabic words of 3+ letters."""
    if not re.fullmatch(r"[ء-ي]+", word):
        return None
    for p in _PREFIXES:
        if word.startswith(p) and len(word) - len(p) >= 3:
            word = word[len(p):]
            break
    for s in _SUFFIXES:
        if word.endswith(s) and len(word) - len(s) >= 3:
            word = word[: -len(s)]
            break
    sk = word[0] + re.sub("[اويىه]", "", word[1:])  # drop long vowels / final ta marbuta (normalised to ه)
    return sk if len(sk) >= 3 else None


def _search_lessons(db: Session, profile: StudentProfile, query: str) -> list[tuple[Lesson, str]]:
    q = _tokens(query)
    if not q:
        return []
    lessons = db.scalars(
        select(Lesson).join(Subject).where(Subject.grade_id == profile.grade_id, Lesson.is_published.is_(True))
    ).all()
    scored = []
    for lesson in lessons:
        texts = [lesson.title_ar, lesson.title_en, lesson.summary_ar, lesson.summary_en]
        contents = db.scalars(select(LearningContent).where(LearningContent.lesson_id == lesson.id)).all()
        texts += [c.body_ar for c in contents] + [c.body_en for c in contents]
        bag = _tokens(" ".join(texts))
        score = len(q & bag)
        if score:
            snippet = contents[0] if contents else None
            scored.append((score, lesson, snippet))
    scored.sort(key=lambda t: -t[0])
    return [(l, (s.body_ar if s else l.summary_ar) + "||" + (s.body_en if s else l.summary_en)) for _, l, s in scored[:2]]


def _lesson_link(lesson: Lesson) -> dict:
    return {"type": "lesson", "id": lesson.id, "title_ar": lesson.title_ar, "title_en": lesson.title_en}


def build_reply(db: Session, profile: StudentProfile, message: str, lang: str) -> tuple[str, dict]:
    name = profile.user.display_name.split()[0]
    intent = detect_intent(message)
    ar = lang == "ar"
    links: list[dict] = []
    suggestions_ar = ["ماذا أدرس الآن؟", "ما نقاط ضعفي؟", "كيف تقدمي؟"]
    suggestions_en = ["What should I study now?", "What are my weak points?", "How is my progress?"]

    if intent == "greeting":
        text = (f"أهلًا {name}! أنا مرشدك في PalMind. اسألني عن درس، أو عن خطوتك التالية."
                if ar else f"Hi {name}! I'm your PalMind mentor. Ask me about a lesson or your next step.")
    elif intent == "thanks":
        text = "على الرحب والسعة! أنا هنا دائمًا." if ar else "You're welcome! I'm always here."
    elif intent == "motivate":
        text = ("كل خطوة صغيرة تقرّبك من هدفك 🌱. خذ استراحة قصيرة، ثم جرّب لعبة تعليمية ممتعة."
                if ar else "Every small step counts 🌱. Take a short break, then try a fun learning game.")
    elif intent in ("next", "weak"):
        path = db.scalar(select(AdaptiveLearningPath).where(AdaptiveLearningPath.student_id == profile.id))
        if path is None:
            path = generate_path(db, profile)
        wanted = ("review",) if intent == "weak" else ("review", "next")
        steps = [s for s in path.steps if s.status in wanted][:2]
        if not steps:
            text = ("لا توجد نقاط ضعف واضحة حاليًا - رائع! تابع الدروس الجديدة." if ar and intent == "weak"
                    else "No clear weak spots right now - great! Keep going with new lessons." if intent == "weak"
                    else path.focus_ar if ar else path.focus_en)
        else:
            lines = [f"• {s.lesson.title_ar if ar else s.lesson.title_en} — {s.reason_ar if ar else s.reason_en}" for s in steps]
            head = "إليك ما أنصحك به:" if ar else "Here's what I recommend:"
            text = head + "\n" + "\n".join(lines)
            links = [_lesson_link(s.lesson) for s in steps]
    elif intent == "progress":
        passport = get_or_create_passport(db, profile)
        skills = db.scalars(select(StudentSkillProgress).where(StudentSkillProgress.student_id == profile.id)).all()
        avg = round(100 * sum(s.mastery for s in skills) / len(skills)) if skills else 0
        text = (f"مستواك {passport.level} ولديك {passport.points} نقطة. أكملت {passport.lessons_completed} دروس، "
                f"ومتوسط إتقان مهاراتك {avg}٪. سلسلة أيامك: {passport.streak_days} 🔥"
                if ar else
                f"You're level {passport.level} with {passport.points} points. You completed "
                f"{passport.lessons_completed} lessons, average skill mastery {avg}%. Streak: {passport.streak_days} 🔥")
    else:
        found = _search_lessons(db, profile, message)
        if found:
            lesson, snippet = found[0]
            s_ar, s_en = snippet.split("||", 1)
            text = (f"وجدت هذا في درس «{lesson.title_ar}»:\n{s_ar}" if ar
                    else f"I found this in \"{lesson.title_en}\":\n{s_en}")
            links = [_lesson_link(l) for l, _ in found]
        else:
            text = ("لم أجد هذا الموضوع في دروس صفك بعد. جرّب كلمة أخرى، أو اسألني: ماذا أدرس الآن؟"
                    if ar else "I couldn't find that topic in your grade's lessons. Try another word, or ask: what should I study now?")

    meta = {"intent": intent, "links": links, "suggestions": suggestions_ar if ar else suggestions_en}
    return text, meta


# ---------------------------------------------------------------- local language model
SYSTEM_PROMPT_AR = """أنت «مرشد PalMind»، معلّم لطيف لأطفال فلسطين في {grade_label}.
القواعد:
- اكتب الرد كاملًا باللغة العربية الفصحى البسيطة فقط، ولا تستخدم أي لغة أخرى أبدًا. لا تتجاوز 80 كلمة.
- استخدم فقط المعلومات الموجودة في «السياق» أدناه: تقدّم الطالب الحقيقي ونصوص دروسه. لا تضف معلومات أو أمثلة أو تشبيهات غير موجودة فيه.
- إذا كان السؤال خارج هذه الدروس فقل بلطف إنه ليس من دروس صفه، واقترح عليه الدرس التالي من السياق.
- لا تخترع علامات أو نقاطًا أو أسماء دروس. لا تطلب أي معلومات شخصية.
- كن مشجّعًا ودودًا، ويمكنك استخدام رمز تعبيري واحد. لا تستخدم عناوين أو جداول.
- ابقَ في موضوع التعلّم فقط، وارفض بلطف أي شيء غير مناسب للأطفال."""

SYSTEM_PROMPT_EN = """You are "PalMind mentor", a kind tutor for Palestinian school children in {grade_label}.
Rules:
- Reply ONLY in simple English, never any other language. At most 80 words.
- Use ONLY the information in the CONTEXT below (the student's real progress and the text of their lessons).
  Do not add facts, examples or comparisons that are not in it.
- If the question is outside these lessons, say gently that it is not in their lessons and suggest the next lesson from the context.
- Never invent grades, scores or lesson names. Never ask for personal information.
- Be warm and encouraging; you may use one emoji. No headings or tables.
- Stay strictly on learning. Politely refuse anything unsuitable for children."""


def _system_prompt(profile: StudentProfile, lang: str) -> str:
    if lang == "ar":
        return SYSTEM_PROMPT_AR.format(grade_label=profile.grade.name_ar)
    return SYSTEM_PROMPT_EN.format(grade_label=profile.grade.name_en)


def _llm_context(db: Session, profile: StudentProfile, message: str, rule_text: str) -> str:
    path = db.scalar(select(AdaptiveLearningPath).where(AdaptiveLearningPath.student_id == profile.id))
    if path is None:
        path = generate_path(db, profile)
    passport = get_or_create_passport(db, profile)
    lines = [
        f"Student: {profile.user.display_name}, {profile.grade.name_en} ({profile.grade.name_ar}).",
        f"Points {passport.points}, level {passport.level}, lessons completed {passport.lessons_completed}, "
        f"day streak {passport.streak_days}.",
        f"Today's focus: {path.focus_en} / {path.focus_ar}",
    ]
    for st in [s for s in path.steps if s.status in ("review", "next")][:4]:
        lines.append(f"- {st.status}: {st.lesson.title_en} / {st.lesson.title_ar} "
                     f"(mastery {round(st.mastery * 100)}%)")
    for lesson, snippet in _search_lessons(db, profile, message):
        s_ar, s_en = snippet.split("||", 1)
        lines.append(f"Lesson \"{lesson.title_ar}\" says: {s_ar} | {s_en}")
    lines.append(f"Rule-based answer (facts you may rephrase): {rule_text}")
    return "\n".join(lines)


def llm_reply(db: Session, profile: StudentProfile, message: str, lang: str, rule_text: str) -> str | None:
    """Ask the local model for a natural reply grounded in the student's data; None if unavailable."""
    if not llm_service.available():
        return None
    history = db.scalars(select(MentorMessage).where(MentorMessage.student_id == profile.id)
                         .order_by(MentorMessage.id.desc()).limit(6)).all()
    label = "السياق" if lang == "ar" else "CONTEXT"
    messages = [{"role": "system", "content": _system_prompt(profile, lang)
                 + f"\n\n{label}:\n" + _llm_context(db, profile, message, rule_text)}]
    for m in reversed(history):
        messages.append({"role": "user" if m.sender == "student" else "assistant", "content": m.text[:600]})
    messages.append({"role": "user", "content": message[:500]})
    try:
        return llm_service.chat_in_language(messages, lang)
    except llm_service.LLMUnavailable:
        return None


def explain_mistake(db: Session, profile: StudentProfile, question, selected_index: int, lang: str) -> tuple[str, str]:
    """Explain why the right option is right (and the chosen one is not). Returns (text, engine)."""
    ar = lang == "ar"
    def opt(i: int) -> str:
        return question.options[i]["ar" if ar else "en"]
    note = (question.explanation_ar if ar else question.explanation_en) or ""
    fallback = (f"الإجابة الصحيحة هي «{opt(question.correct_index)}». {note}" if ar
                else f"The correct answer is \"{opt(question.correct_index)}\". {note}").strip()
    if not llm_service.available():
        return fallback, "rules"
    lesson = question.activity.lesson
    content = " ".join((c.body_ar if ar else c.body_en) for c in lesson.contents)[:1500]
    prompt = (
        f"Question: {question.prompt_ar if ar else question.prompt_en}\n"
        f"The child chose: {opt(selected_index)}\nCorrect answer: {opt(question.correct_index)}\n"
        f"Teacher's note: {note}\n"
        f"Lesson \"{lesson.title_ar if ar else lesson.title_en}\": {content}\n\n"
        "Explain in 2-4 short sentences why the correct answer is right and gently why the chosen one is not "
        "(if the child chose the correct answer, just confirm it). Finish with a tiny tip to remember it."
    )
    messages = [{"role": "system", "content": _system_prompt(profile, lang)},
                {"role": "user", "content": prompt}]
    try:
        return llm_service.chat_in_language(messages, lang, max_tokens=250), "llm"
    except llm_service.LLMUnavailable:
        return fallback, "rules"


def ask(db: Session, profile: StudentProfile, message: str, lang: str) -> tuple[MentorMessage, MentorMessage]:
    # Safeguarding first: a worrying message never goes to the model; a real adult is told at once.
    from app.services import safeguarding
    concern = safeguarding.detect(message)
    if concern:
        safeguarding.raise_alert(db, profile, message, concern)
        q = MentorMessage(student_id=profile.id, sender="student", text=message.strip(), meta={})
        r = MentorMessage(student_id=profile.id, sender="mentor", text=safeguarding.reply(lang),
                          meta={"intent": "safeguarding", "engine": "rules", "links": []})
        db.add_all([q, r])
        db.commit()
        return q, r
    text, meta = build_reply(db, profile, message, lang)
    # Topics that are not in the student's lessons get the safe rule-based answer, never a free model answer.
    off_curriculum = meta["intent"] == "explain" and not meta["links"]
    smart = None if off_curriculum or meta["intent"] == "thanks" else llm_reply(db, profile, message, lang, text)
    meta["engine"] = "llm" if smart else "rules"
    q = MentorMessage(student_id=profile.id, sender="student", text=message.strip(), meta={})
    db.add(q)
    r = MentorMessage(student_id=profile.id, sender="mentor", text=smart or text, meta=meta)
    db.add(r)
    passport = get_or_create_passport(db, profile)
    award(db, passport, "mentor_chat")
    db.commit()
    return q, r
