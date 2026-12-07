"""The smart mentor ('المرشد الذكي').

A fully offline tutor: it detects the student's intent (Arabic or English), reads their real
progress / adaptive path from the database, and answers topic questions with retrieval-augmented
generation (RAG) over PalMind's own content only (app/services/knowledge.py):
* a question that PalMind's content does not cover is answered with a polite "not in your lessons",
  and never reaches the language model;
* the local model gets numbered sources and must return its answer with a sentence quoted from one of
  them; the quote is checked against that source, otherwise the mentor answers with the source text itself.
No external AI API.
"""
from __future__ import annotations

import json
import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.adaptive_learning.engine import generate_path
from app.models import (
    AdaptiveLearningPath,
    Lesson,
    MentorMessage,
    StudentProfile,
    StudentSkillProgress,
    Subject,
)
from app.services import knowledge, llm_service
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


def _retrieve(db: Session, profile: StudentProfile, message: str) -> list:
    """Passages of PalMind's content that really answer the question, or [] (strict gate)."""
    idx = knowledge.index_for(db, profile.grade.number)
    hits = idx.search(message, k=4, own_grade=profile.grade.number)
    return hits if knowledge.relevant(message, hits, idx) else []


def _sources(hits: list) -> list[dict]:
    seen, out = set(), []
    for _, p, _ in hits:
        key = (p.kind, p.title)
        if key not in seen:
            seen.add(key)
            out.append({"kind": p.kind, "label": knowledge.SOURCE_LABEL.get(p.kind, ""), "title": p.title,
                        "lesson_id": p.lesson_id})
    return out[:3]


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
        hits = _retrieve(db, profile, message)
        if hits:
            # show an explanation rather than a tip or an exercise when one is nearly as relevant
            top = hits[0][0]
            best = next((p for sc, p, _ in hits if p.kind in ("lesson", "book", "story") and sc >= 0.7 * top), hits[0][1])
            label = knowledge.SOURCE_LABEL.get(best.kind, "")
            text = (f"وجدت هذا في {label} «{best.title}»:\n{best.text}" if ar
                    else f"I found this in PalMind ({best.title}):\n{best.text}")
            lesson_ids = list(dict.fromkeys(p.lesson_id for _, p, _ in hits if p.lesson_id))[:2]
            links = [_lesson_link(lesson) for i in lesson_ids if (lesson := db.get(Lesson, i))]
            return text, {"intent": intent, "links": links, "suggestions": suggestions_ar if ar else suggestions_en,
                          "found": True, "sources": _sources(hits), "_hits": hits}
        text = ("لم أجد هذا في دروس PalMind وقصصها، لذلك لا أستطيع الإجابة عنه. اسألني عن درس من دروسك، أو: ماذا أدرس الآن؟"
                if ar else "I couldn't find that in PalMind's lessons and stories, so I can't answer it. "
                           "Ask me about one of your lessons, or: what should I study now?")
        return text, {"intent": intent, "links": [], "found": False, "sources": [],
                      "suggestions": suggestions_ar if ar else suggestions_en}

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


GROUNDED_AR = """أنت «مرشد PalMind»، معلّم لطيف لأطفال فلسطين في {grade_label}.
أجب عن سؤال الطفل من «المصادر» المرقّمة أدناه فقط، وهي من دروس PalMind وقصصه. ممنوع أي معلومة من خارجها أو من معرفتك العامة.
- إذا لم يكن الجواب في المصادر فاجعل found قيمتها false.
- الجواب بالعربية الفصحى البسيطة، حتى 70 كلمة، دافئ ومشجّع، ويمكنك استخدام رمز تعبيري واحد.
- quote جملة منقولة حرفيًا من المصدر الذي استخدمته، تثبت الجواب.
أعد JSON فقط بهذا الشكل: {{"found": true, "answer": "...", "source": 1, "quote": "..."}}"""

GROUNDED_EN = """You are "PalMind mentor", a kind tutor for Palestinian children in {grade_label}.
Answer the child's question ONLY from the numbered SOURCES below (PalMind's own lessons and stories).
Never use anything outside them or your general knowledge.
- If the answer is not in the sources, set found to false.
- Answer in simple English, at most 70 words, warm and encouraging; one emoji allowed.
- quote is a sentence copied word for word from the source you used, proving the answer.
Return JSON only: {{"found": true, "answer": "...", "source": 1, "quote": "..."}}"""


def _squash(text: str) -> str:
    return re.sub(r"[^\wء-ي]", "", knowledge.normalize(text))


def _quote_ok(quote: str, passage: str) -> bool:
    """The model's quote really is in the source (exactly, or nearly word for word)."""
    q, p = _squash(quote), _squash(passage)
    if len(q) >= 10 and q in p:
        return True
    qt, pt = set(knowledge.terms(quote)), set(knowledge.terms(passage))
    return len(qt) >= 3 and len(qt & pt) / len(qt) >= 0.8


_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
# words a kind explanation may add without adding facts
_GLUE = {knowledge._term(w) for w in ("يعني", "هيك", "بتحصل", "نحصل", "حصل", "ناتج", "الناتج", "مثلا", "مثال", "يا", "بطل",
                                      "شاطر", "تذكر", "تذكّر", "سهل", "طبيعي", "جميل", "رائع", "تعلم", "نتعلم", "لان",
                                      "لأن", "لذلك", "ثم", "بعدين", "اول", "أول", "كمان", "دائما", "مرة", "خطوة")}


def _answer_backed(answer: str, sources: str) -> bool:
    """Guards against added facts: every number must come from the sources (or the question), and most of
    the answer's content words too (a little paraphrase and encouragement is fine)."""
    nums = lambda t: set(re.findall(r"\d+(?:[.,/]\d+)?", t.translate(_DIGITS)))  # noqa: E731
    if not nums(answer) <= nums(sources):
        return False
    words = set(knowledge.terms(answer)) - _GLUE
    if len(words) < 4:
        return True
    known = set(knowledge.terms(sources))
    return len(words - known) / len(words) <= 0.45


def grounded_answer(profile: StudentProfile, message: str, lang: str, hits: list) -> tuple[str, dict] | None:
    """RAG answer from the local model, accepted only if it is backed by a quote from a source."""
    if not llm_service.available():
        return None
    ar = lang == "ar"
    passages = [p for _, p, _ in hits]
    numbered = "\n".join(f"[{i}] ({knowledge.SOURCE_LABEL.get(p.kind, '')} «{p.title}») {p.text}"
                         for i, p in enumerate(passages, 1))
    grade = profile.grade.name_ar if ar else profile.grade.name_en
    system = (GROUNDED_AR if ar else GROUNDED_EN).format(grade_label=grade)
    user = (f"المصادر:\n{numbered}\n\nسؤال الطفل: {message[:500]}" if ar
            else f"SOURCES:\n{numbered}\n\nThe child's question: {message[:500]}")
    try:
        raw = llm_service.chat([{"role": "system", "content": system}, {"role": "user", "content": user}],
                               json_mode=True, max_tokens=400)
        d = json.loads(raw)
    except (llm_service.LLMUnavailable, ValueError):
        return None
    if not isinstance(d, dict) or not d.get("found"):
        return None
    try:
        src = int(d.get("source", 0))
    except (TypeError, ValueError):
        return None
    answer, quote = str(d.get("answer") or "").strip(), str(d.get("quote") or "").strip()
    if not (1 <= src <= len(passages)) or not answer or not _quote_ok(quote, passages[src - 1].text):
        return None  # not provably from PalMind's content
    if not _answer_backed(answer, numbered + " " + message):
        return None  # the quote is real but the answer adds its own facts
    if not llm_service.language_ok(answer, lang, numbered):
        return None
    p = passages[src - 1]
    return answer, {"kind": p.kind, "label": knowledge.SOURCE_LABEL.get(p.kind, ""), "title": p.title, "quote": quote}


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
    hits = meta.pop("_hits", None)
    smart = None
    if meta["intent"] == "explain":
        # RAG: only questions PalMind's content covers reach the model, and only a quoted answer is kept.
        if hits:
            got = grounded_answer(profile, message, lang, hits)
            if got:
                smart, meta["grounded"] = got
    elif meta["intent"] != "thanks":
        smart = llm_reply(db, profile, message, lang, text)
    meta["engine"] = "llm" if smart else "rules"
    q = MentorMessage(student_id=profile.id, sender="student", text=message.strip(), meta={})
    db.add(q)
    r = MentorMessage(student_id=profile.id, sender="mentor", text=smart or text, meta=meta)
    db.add(r)
    passport = get_or_create_passport(db, profile)
    award(db, passport, "mentor_chat")
    db.commit()
    return q, r
