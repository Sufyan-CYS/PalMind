"""Knowledge index for the mentor (RAG): everything PalMind teaches, split into small searchable passages.

Sources: lesson text, tips and examples, question explanations (with the right answer), books, stories
and lab goals - for the child's grade and the grades below it (returning children study earlier lessons).
Search is BM25 over normalised Arabic/English terms (definite article, singular/broken plural and
Palestinian question words handled), fully offline. A strict gate decides whether a question is really
about this content; if not, the mentor does not ask the language model at all.
"""
from __future__ import annotations

import math
import re
import threading
import time
from collections import Counter
from dataclasses import dataclass, field

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    BookPage,
    EducationalBook,
    Grade,
    InteractiveActivity,
    LabExperiment,
    LearningContent,
    Lesson,
    Question,
    Subject,
    VirtualLab,
)
from app.models.literacy import Story

# question words and fillers (MSA + Palestinian) that say nothing about the topic
STOPWORDS = {
    "ما", "ماذا", "هو", "هي", "في", "من", "على", "عن", "الى", "إلى", "كيف", "لماذا", "اشرح", "اشرحي", "لي", "لنا", "هل",
    "شو", "ايش", "إيش", "يعني", "ليش", "ليه", "بدي", "بدنا", "اشرحلي", "احكيلي", "قلي", "قللي", "وين", "متى", "قديش",
    "كم", "مين", "بتعرف", "ممكن", "لو", "سمحت", "هاد", "هاي", "هذا", "هذه", "ذلك", "تلك", "يا", "مع", "او", "أو", "ان",
    "أن", "إن", "كان", "كانت", "يكون", "عند", "بس", "كمان", "اكثر", "أكثر", "شي", "اشي", "إشي", "منيح", "كتير", "كثير",
    "الهم", "لهم", "الها", "اله", "نفس", "بنفس", "عشان", "لانه", "لأنه", "اذا", "إذا", "لما", "يلي", "اللي", "الي",
    "صار", "بصير", "بيصير", "شلون", "زي", "مثل", "طيب", "انا", "أنا", "انت", "إنت", "احنا", "إحنا",
    "what", "is", "the", "a", "an", "of", "explain", "how", "why", "me", "to", "about", "please", "do", "does", "are",
    "can", "you", "tell", "and", "or", "in", "on", "for", "with", "it", "this", "that", "my", "i", "we",
}
_PREFIXES = ("وال", "بال", "فال", "كال", "لل", "ال")
_SUFFIXES = ("ات", "ون", "ين", "ان", "ها", "هم")
KIND_WEIGHT = {"lesson": 1.15, "tip": 1.1, "book": 1.05, "story": 1.0, "lab": 1.0, "example": 0.9, "question": 0.85}
SOURCE_LABEL = {"lesson": "درس", "tip": "درس", "example": "درس", "question": "تمرين", "book": "كتاب",
                "story": "قصة", "lab": "مختبر"}


def normalize(text: str) -> str:
    text = text.lower()
    text = re.sub("[ً-ْـ]", "", text)  # harakat and tatweel
    text = re.sub("[إأآا]", "ا", text)
    text = re.sub("ة", "ه", text)
    return re.sub("ى", "ي", text)


def _skeleton(word: str) -> str | None:
    """Matching key so singular and broken plural meet: الكسر / الكسور -> كسر."""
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
    sk = word[0] + re.sub("[اويىه]", "", word[1:])
    return sk if len(sk) >= 3 else None


_STOP_NORM = {normalize(w) for w in STOPWORDS}


def _term(w: str) -> str:
    """One word -> its index term: the skeleton, else the word without a joined prefix (بالـ، والـ، الـ)."""
    sk = _skeleton(w)
    if sk:
        return sk
    for p in _PREFIXES:
        if w.startswith(p) and len(w) - len(p) >= 3:
            return w[len(p):]
    return w


def _words(text: str) -> list[str]:
    out = []
    for w in re.findall(r"[\wء-ي]+", normalize(text)):
        w = w.strip("_")
        if len(w) < 2 or w in _STOP_NORM or w.isdigit():
            continue
        if w[0] in "بوفلك" and w[1:] in _STOP_NORM:  # بشو، وهاد ...
            continue
        out.append(w)
    return out


def terms(text: str) -> list[str]:
    """Index terms of a text: each content word as its skeleton (or itself), so variants meet."""
    return [_term(w) for w in _words(text)]


def _variants(w: str) -> list[str]:
    """A question word and its spoken forms: بجمع/بتعمل/بنحسب (Palestinian present tense) -> جمع/عمل/حسب,
    وبالخلية -> خلية. The first variant the index knows is used."""
    forms = [w]
    if len(w) >= 4 and w[0] in "وفلبك":
        forms.append(w[1:])
    if len(w) >= 5 and w[:2] in ("بت", "بي", "بن", "لت", "لي", "وب", "فب"):
        forms.append(w[2:])
    if len(w) >= 6 and w[:3] in ("وبت", "وبي", "وبن"):
        forms.append(w[3:])
    return forms


def query_terms(text: str, df: Counter) -> list[str]:
    out = []
    for w in _words(text):
        cands = [_term(v) for v in _variants(w)]
        out.append(next((c for c in cands if df.get(c)), cands[0]))
    return list(dict.fromkeys(out))


@dataclass
class Passage:
    id: str
    kind: str
    title: str
    text: str  # Arabic (or the only language the source has)
    lesson_id: int | None = None
    grade: int | None = None
    tf: Counter = field(default_factory=Counter)
    length: int = 0


@dataclass
class Index:
    passages: list[Passage]
    df: Counter
    avg_len: float

    def search(self, query: str, k: int = 4, own_grade: int | None = None) -> list[tuple[float, Passage, set[str]]]:
        q = query_terms(query, self.df)
        if not q or not self.passages:
            return []
        n = len(self.passages)
        out = []
        for p in self.passages:
            matched = {t for t in q if p.tf.get(t)}
            if not matched:
                continue
            score = 0.0
            for t in matched:
                idf = math.log(1 + (n - self.df[t] + 0.5) / (self.df[t] + 0.5))
                tf = p.tf[t]
                score += idf * tf * 2.5 / (tf + 1.5 * (0.25 + 0.75 * p.length / self.avg_len))
            if own_grade is not None and p.grade == own_grade:
                score *= 1.15  # prefer the child's own grade over earlier grades
            score *= KIND_WEIGHT.get(p.kind, 1.0)  # an explanation answers better than a worked exercise
            out.append((score, p, matched))
        out.sort(key=lambda x: -x[0])
        return out[:k]


def relevant(query: str, hits: list[tuple[float, Passage, set[str]]], index: "Index") -> bool:
    """Strict gate: the best passages must cover most of what the question is about."""
    q = set(query_terms(query, index.df))
    if not q or not hits:
        return False
    covered = set().union(*(m for _, _, m in hits[:2]))
    need = 1 if len(q) == 1 else max(2, math.ceil(0.6 * len(q)))
    return len(covered) >= min(need, len(q)) and hits[0][0] >= 1.0


def _split(text: str, limit: int = 420) -> list[str]:
    """Long texts become passages of a few sentences."""
    sentences = [s.strip() for s in re.split(r"(?<=[.!؟?\n])\s+", text or "") if s.strip()]
    chunks, cur = [], ""
    for s in sentences:
        if cur and len(cur) + len(s) > limit:
            chunks.append(cur)
            cur = s
        else:
            cur = f"{cur} {s}".strip()
    if cur:
        chunks.append(cur)
    return chunks


def _build(db: Session, grade_number: int) -> Index:
    passages: list[Passage] = []

    def add(pid: str, kind: str, title: str, text: str, lesson_id=None, grade=None, extra: str = "") -> None:
        for i, chunk in enumerate(_split(text) or ([title] if title else [])):
            p = Passage(f"{pid}.{i}", kind, title, chunk, lesson_id, grade)
            words = terms(f"{title} {title} {chunk} {extra}")  # the title counts twice
            p.tf, p.length = Counter(words), max(1, len(words))
            passages.append(p)

    rows = db.execute(select(Lesson, Subject, Grade).join(Subject, Subject.id == Lesson.subject_id)
                      .join(Grade, Grade.id == Subject.grade_id)
                      .where(Grade.number <= grade_number, Lesson.is_published.is_(True))).all()
    lesson_grade = {lesson.id: (g.number, lesson.title_ar) for lesson, _, g in rows}
    for lesson, _, g in rows:
        add(f"l{lesson.id}", "lesson", lesson.title_ar, lesson.summary_ar or lesson.title_ar, lesson.id, g.number,
            extra=f"{lesson.title_en} {lesson.summary_en or ''}")
    if lesson_grade:
        for c in db.scalars(select(LearningContent).where(LearningContent.lesson_id.in_(lesson_grade))):
            g, title = lesson_grade[c.lesson_id]
            add(f"c{c.id}", c.kind if c.kind in ("tip", "example") else "lesson", title, c.body_ar, c.lesson_id, g,
                extra=c.body_en or "")
        for q, act in db.execute(select(Question, InteractiveActivity)
                                 .join(InteractiveActivity, InteractiveActivity.id == Question.activity_id)
                                 .where(InteractiveActivity.lesson_id.in_(lesson_grade))):
            try:
                right = q.options[q.correct_index]["ar"]
            except (IndexError, KeyError, TypeError):
                continue
            g, title = lesson_grade[act.lesson_id]
            text = f"{q.prompt_ar} الإجابة: {right}. {q.explanation_ar or ''}".strip()
            add(f"q{q.id}", "question", title, text, act.lesson_id, g, extra=f"{q.prompt_en} {q.explanation_en or ''}")
    for page, book in db.execute(select(BookPage, EducationalBook).join(EducationalBook, EducationalBook.id == BookPage.book_id)
                                 .where(EducationalBook.min_grade <= grade_number)):
        add(f"b{page.id}", "book", f"{book.title_ar}: {page.title_ar}", page.body_ar)
    for s in db.scalars(select(Story)):
        add(f"s{s.id}", "story", s.title, s.text)
    for e, lab in db.execute(select(LabExperiment, VirtualLab).join(VirtualLab, VirtualLab.id == LabExperiment.lab_id)
                             .where(VirtualLab.min_grade <= grade_number)):
        add(f"x{e.id}", "lab", f"{lab.title_ar}: {e.title_ar}", e.goal_ar or e.title_ar)

    df: Counter = Counter()
    for p in passages:
        df.update(p.tf.keys())
    avg = sum(p.length for p in passages) / len(passages) if passages else 1.0
    return Index(passages, df, avg)


_cache: dict[int, tuple[tuple, float, Index]] = {}
_lock = threading.Lock()
TTL_S = 300


def _signature(db: Session) -> tuple:
    """Changes whenever a teacher adds or edits content, so the index is rebuilt."""
    return tuple(db.scalar(select(func.count(m.id)) .select_from(m)) for m in (Lesson, LearningContent, Question, Story, BookPage)) + (
        db.scalar(select(func.max(Story.id))), db.scalar(select(func.max(LearningContent.id))))


def index_for(db: Session, grade_number: int) -> Index:
    sig = _signature(db)
    with _lock:
        hit = _cache.get(grade_number)
        if hit and hit[0] == sig and time.time() - hit[1] < TTL_S:
            return hit[2]
    idx = _build(db, grade_number)
    with _lock:
        _cache[grade_number] = (sig, time.time(), idx)
    return idx


def clear_cache() -> None:
    with _lock:
        _cache.clear()
