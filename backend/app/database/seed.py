"""Idempotent seed loader.

SEED DATA NOTICE: the curriculum below (data/content/curriculum.json + generated
math lessons) is prototype test content. It is clearly labelled and can be
edited/replaced from the admin dashboard. Math answers are computed, not typed.
"""
from __future__ import annotations

import json
import random
from fractions import Fraction
from typing import Callable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import CONTENT_DIR, MAX_GRADE
from app.database import grade1
from app.core.security import hash_secret, symbols_to_secret
from app.models import (
    Avatar,
    AvatarAuthentication,
    BookPage,
    EducationalBook,
    EducationalGame,
    EducationalVideo,
    Grade,
    InteractiveActivity,
    LabExperiment,
    LearningContent,
    LearningSkill,
    Lesson,
    Question,
    StudentProfile,
    Subject,
    SystemSetting,
    User,
    VirtualLab,
)
from app.models.recitation import RecitationItem
from app.services.passport_service import get_or_create_passport

GRADE_NAMES = [
    ("الأول", "First"), ("الثاني", "Second"), ("الثالث", "Third"),
    ("الرابع", "Fourth"), ("الخامس", "Fifth"), ("السادس", "Sixth"),
]
GRADE_COLORS = ["#2A9690", "#E8AE45", "#5866A8"]

Gen = Callable[[random.Random], tuple[str, str, str, list[str], str, str]]


def _num_options(rng: random.Random, answer, spread: int = 5) -> tuple[list[str], int]:
    """Return 3 distinct options (as strings) containing ``answer`` and its index."""
    opts = {str(answer)}
    while len(opts) < 3:
        if isinstance(answer, int):
            delta = rng.choice([d for d in range(-spread, spread + 1) if d])
            opts.add(str(answer + delta))
        else:
            opts.add(str(round(float(answer) + rng.choice([-1, 1]) * rng.uniform(0.5, spread), 1)))
    lst = list(opts)
    rng.shuffle(lst)
    return lst, lst.index(str(answer))


def _q(rng, ar, en, answer, exp_ar, exp_en, spread=5):
    opts, idx = _num_options(rng, answer, spread)
    return ar, en, opts, idx, exp_ar, exp_en


# --- generators: each returns (prompt_ar, prompt_en, options, correct_index, explanation_ar, explanation_en)
def g_add20(r):
    a, b = r.randint(2, 10), r.randint(1, 9)
    return _q(r, f"كم يساوي {a} + {b}؟", f"What is {a} + {b}?", a + b, f"{a} + {b} = {a+b}", f"{a} + {b} = {a+b}", 3)

def g_sub20(r):
    a = r.randint(10, 20); b = r.randint(1, a - 1)
    return _q(r, f"كم يساوي {a} − {b}؟", f"What is {a} − {b}?", a - b, f"{a} − {b} = {a-b}", f"{a} − {b} = {a-b}", 3)

def g_add100(r):
    a, b = r.randint(12, 60), r.randint(11, 39)
    return _q(r, f"احسب: {a} + {b}", f"Compute {a} + {b}", a + b, f"نجمع الآحاد ثم العشرات: {a+b}", f"Add ones then tens: {a+b}", 10)

def g_sub100(r):
    a = r.randint(40, 99); b = r.randint(11, a - 5)
    return _q(r, f"احسب: {a} − {b}", f"Compute {a} − {b}", a - b, f"الناتج {a-b}", f"The result is {a-b}", 10)

def g_mul(r):
    a, b = r.randint(2, 10), r.randint(2, 10)
    return _q(r, f"كم يساوي {a} × {b}؟", f"What is {a} × {b}?", a * b, f"جدول الضرب: {a*b}", f"Times table: {a*b}", 6)

def g_div(r):
    b, c = r.randint(2, 9), r.randint(2, 10)
    return _q(r, f"كم يساوي {b*c} ÷ {b}؟", f"What is {b*c} ÷ {b}?", c, f"لأن {b} × {c} = {b*c}", f"Because {b} × {c} = {b*c}", 3)

def g_mul_big(r):
    a, b = r.randint(12, 45), r.randint(3, 9)
    return _q(r, f"احسب: {a} × {b}", f"Compute {a} × {b}", a * b, f"{a} × {b} = {a*b}", f"{a} × {b} = {a*b}", 20)

def g_frac_compare(r):
    d = r.randint(3, 9); a, b = r.sample(range(1, d), 2)
    bigger = max(a, b)
    opts = [f"{a}/{d}", f"{b}/{d}"]
    return (f"أيّ الكسرين أكبر؟", f"Which fraction is bigger?", opts, opts.index(f"{bigger}/{d}"),
            "عند تساوي المقامات، الأكبر بسطًا هو الأكبر.", "Same denominator: the bigger numerator wins.")

def g_frac_add(r):
    d = r.randint(4, 12); a, b = r.randint(1, d // 2), r.randint(1, d // 2)
    ans = Fraction(a + b, d)
    wrong = {f"{a+b}/{d*2}", f"{a*b}/{d}", f"{a+b+1}/{d}"}
    opts = [f"{ans.numerator}/{ans.denominator}"] + list(wrong - {f"{ans.numerator}/{ans.denominator}"})[:2]
    r.shuffle(opts)
    return (f"احسب: {a}/{d} + {b}/{d} (بأبسط صورة)", f"Compute {a}/{d} + {b}/{d} (simplest form)", opts,
            opts.index(f"{ans.numerator}/{ans.denominator}"), "نجمع البسطين ونبقي المقام.", "Add numerators, keep the denominator.")

def g_decimal(r):
    a, b = round(r.uniform(1, 9), 1), round(r.uniform(1, 9), 1)
    return _q(r, f"احسب: {a} + {b}", f"Compute {a} + {b}", round(a + b, 1), "نرتب الفواصل العشرية تحت بعضها.", "Line up the decimal points.", 2)

def g_percent(r):
    p = r.choice([10, 20, 25, 50, 75]); n = r.choice([40, 80, 120, 200, 400])
    return _q(r, f"كم يساوي {p}٪ من {n}؟", f"What is {p}% of {n}?", p * n // 100, f"{p}/100 × {n}", f"{p}/100 × {n}", 15)

def g_ratio(r):
    a, b, k = r.randint(1, 5), r.randint(2, 6), r.randint(2, 6)
    return _q(r, f"إذا كانت النسبة {a}:{b} وكان الجزء الأول {a*k}، فما الجزء الثاني؟",
              f"The ratio is {a}:{b}. If the first part is {a*k}, what is the second?", b * k,
              f"نضرب في {k}", f"Multiply by {k}", 6)

# grade -> two topics: (code, title_ar, title_en, explain_ar, explain_en, generator, quick_math ops)
MATH: dict[int, list[tuple[str, str, str, str, str, Gen]]] = {
    1: [("add20", "الجمع ضمن 20", "Addition within 20", "الجمع يعني ضم مجموعتين معًا: 3 تفاحات + 2 تفاحتين = 5 تفاحات.", "Addition puts groups together: 3 apples + 2 apples = 5 apples.", g_add20),
        ("sub20", "الطرح ضمن 20", "Subtraction within 20", "الطرح يعني أخذ جزء من المجموعة: 7 − 3 = 4.", "Subtraction takes away part of a group: 7 − 3 = 4.", g_sub20)],
    2: [("add100", "جمع الأعداد المكونة من منزلتين", "Adding two-digit numbers", "نجمع الآحاد مع الآحاد ثم العشرات مع العشرات.", "Add ones with ones, then tens with tens.", g_add100),
        ("sub100", "طرح الأعداد المكونة من منزلتين", "Subtracting two-digit numbers", "نطرح الآحاد أولًا، وإذا لم يكفِ نستلف من العشرات.", "Subtract ones first; borrow from tens if needed.", g_sub100)],
    3: [("mul", "جدول الضرب", "Times tables", "الضرب جمع متكرر: 4 × 3 = 4 + 4 + 4 = 12.", "Multiplication is repeated addition: 4 × 3 = 12.", g_mul),
        ("div", "القسمة", "Division", "القسمة توزيع بالتساوي: 12 ÷ 3 = 4 لأن 3 × 4 = 12.", "Division shares equally: 12 ÷ 3 = 4 because 3 × 4 = 12.", g_div)],
    4: [("mulbig", "ضرب الأعداد الكبيرة", "Multiplying larger numbers", "نضرب كل منزلة على حدة ثم نجمع: 23 × 4 = 80 + 12 = 92.", "Multiply each place then add: 23 × 4 = 80 + 12 = 92.", g_mul_big),
        ("fraccmp", "مقارنة الكسور", "Comparing fractions", "عند تساوي المقامات نقارن البسوط: 5/8 أكبر من 3/8.", "With equal denominators compare numerators: 5/8 > 3/8.", g_frac_compare)],
    5: [("fracadd", "جمع الكسور", "Adding fractions", "عند تساوي المقامات نجمع البسوط ونبقي المقام ثم نبسّط.", "Same denominators: add numerators, keep the denominator, simplify.", g_frac_add),
        ("decimal", "الأعداد العشرية", "Decimals", "نرتب الفواصل العشرية تحت بعضها ثم نجمع كالأعداد الصحيحة.", "Line up decimal points, then add like whole numbers.", g_decimal)],
    6: [("percent", "النسبة المئوية", "Percentages", "النسبة المئوية جزء من 100: 25٪ من 80 = 25 ÷ 100 × 80 = 20.", "A percentage is a part of 100: 25% of 80 = 20.", g_percent),
        ("ratio", "النسبة والتناسب", "Ratio and proportion", "إذا كانت النسبة 2:3 والجزء الأول 6، نضرب في 3 فيصبح الثاني 9.", "Ratio 2:3 with first part 6 → multiply by 3 → second is 9.", g_ratio)],
}
# The six game halls of the city. Each grade gets one game per hall (building_slot 1..6).
# (slot, subject code, game type, title_ar, title_en, points)
GAME_SLOTS: list[tuple[int, str, str, str, str, int]] = [
    (1, "math", "quick_math", "سباق الحساب السريع", "Quick Math Race", 40),
    (2, "science", "memory", "ذاكرة العلوم", "Science Memory", 30),
    (3, "english", "memory", "ذاكرة الكلمات الإنجليزية", "English Word Memory", 30),
    (4, "arabic", "word_order", "رتّب الحروف العربية", "Arabic Letter Builder", 30),
    (5, "english", "word_order", "رتّب الحروف الإنجليزية", "English Letter Builder", 30),
    (6, "science", "word_order", "رتّب كلمات العلوم", "Science Word Builder", 30),
]
# grade 1 (real textbooks) has National Education instead of Science
SUBJECT_FALLBACK = {"science": "national"}
QUICK_MATH_OPS = {1: ["+", "-"], 2: ["+", "-"], 3: ["×", "÷"], 4: ["×", "+"], 5: ["+", "-", "×"], 6: ["×", "÷"]}


def _load_curriculum() -> dict:
    with open(CONTENT_DIR / "curriculum.json", encoding="utf-8") as fh:
        return json.load(fh)


def _band(cur: dict, grade: int) -> dict:
    return next(b for b in cur["bands"] if b["min"] <= grade <= b["max"])


def _add_lesson(db: Session, subject: Subject, order: int, data: dict, grade: int) -> Lesson:
    code, s_ar, s_en = data["skill"]
    skill = LearningSkill(code=f"g{grade}.{subject.code}.{code}", subject_id=subject.id, name_ar=s_ar, name_en=s_en)
    db.add(skill)
    db.flush()
    lesson = Lesson(subject_id=subject.id, title_ar=data["title_ar"], title_en=data["title_en"],
                    summary_ar=data["summary_ar"], summary_en=data["summary_en"], order_index=order,
                    difficulty=min(3, 1 + order))
    db.add(lesson)
    db.flush()
    for i, (kind, ar, en) in enumerate(data["contents"]):
        db.add(LearningContent(lesson_id=lesson.id, order_index=i, kind=kind, body_ar=ar, body_en=en))
    if data.get("cartoon"):
        db.add(EducationalVideo(lesson_id=lesson.id, title_ar=f"فيديو كرتوني: {data['title_ar']}",
                                title_en=f"Cartoon: {data['title_en']}", kind="cartoon", scenes=data["cartoon"],
                                duration_sec=len(data["cartoon"]) * 6))
    else:
        scenes = [{"icon": ic, "text_ar": ar, "text_en": en} for ic, ar, en in data["scenes"]]
        db.add(EducationalVideo(lesson_id=lesson.id, title_ar=f"فيديو: {data['title_ar']}",
                                title_en=f"Video: {data['title_en']}", kind="scene", scenes=scenes,
                                duration_sec=len(scenes) * 5))
    act = InteractiveActivity(lesson_id=lesson.id, title_ar="اختبر نفسك", title_en="Check yourself",
                              instructions_ar="اختر الإجابة الصحيحة لكل سؤال.",
                              instructions_en="Choose the correct answer for each question.", pass_percent=70)
    db.add(act)
    db.flush()
    for ar, en, options, answer, diff, exp_ar, exp_en in data["questions"]:
        db.add(Question(activity_id=act.id, skill_id=skill.id, prompt_ar=ar, prompt_en=en,
                        options=[{"ar": o[0], "en": o[1]} for o in options], correct_index=answer,
                        difficulty=diff, explanation_ar=exp_ar, explanation_en=exp_en))
    return lesson


def _math_lesson(grade: int, idx: int) -> dict:
    code, t_ar, t_en, ex_ar, ex_en, gen = MATH[grade][idx]
    rng = random.Random(grade * 100 + idx)  # deterministic seed content
    questions = []
    for n in range(5):
        p_ar, p_en, opts, correct, e_ar, e_en = gen(rng)
        questions.append([p_ar, p_en, [[o, o] for o in opts], correct, 1 + n // 2, e_ar, e_en])
    sample = gen(random.Random(grade * 7 + idx))
    return {
        "title_ar": t_ar, "title_en": t_en, "summary_ar": ex_ar, "summary_en": ex_en,
        "skill": [code, t_ar, t_en],
        "contents": [["text", ex_ar, ex_en],
                     ["example", f"مثال: {sample[0]} الإجابة: {sample[2][sample[3]]}",
                      f"Example: {sample[1]} Answer: {sample[2][sample[3]]}"],
                     ["tip", "تحقق من إجابتك دائمًا بطريقة عكسية.", "Always check your answer by working backwards."]],
        "scenes": [["🧮", t_ar, t_en], ["💡", ex_ar, ex_en], ["✅", f"{sample[0]} ← {sample[2][sample[3]]}",
                                                               f"{sample[1]} → {sample[2][sample[3]]}"]],
        "questions": questions,
    }


def _game_config(cur: dict, grade: int, subject_code: str, game_type: str) -> dict:
    band = _band(cur, grade)
    if game_type == "quick_math":
        return {"ops": QUICK_MATH_OPS.get(grade, ["+", "-", "×", "÷"]), "max": min(10 + grade * 5, 99),
                "duration": 60, "target": 15}
    if game_type == "memory":
        return {"pairs": band["memory"][subject_code]}
    return {"words": band["words"][subject_code], "rtl": subject_code in ("arabic", "science")}


def ensure_games(db: Session, cur: dict | None = None) -> int:
    """Make sure every grade has exactly one game in each of the six game halls.

    Idempotent: re-uses an existing game of the same subject/type (assigning its hall),
    otherwise creates it. Returns the number of games created or re-assigned.
    """
    cur = cur or _load_curriculum()
    changed = 0
    for grade in db.scalars(select(Grade).where(Grade.number <= MAX_GRADE)).all():
        subjects = {s.code: s for s in grade.subjects}
        for slot, code, gtype, t_ar, t_en, points in GAME_SLOTS:
            subject = subjects.get(code) or subjects.get(SUBJECT_FALLBACK.get(code, ""))
            if subject is None:
                continue
            games = db.scalars(select(EducationalGame).where(EducationalGame.subject_id == subject.id)).all()
            if any(g.building_slot == slot for g in games):
                continue
            game = next((g for g in games if g.building_slot is None and g.game_type == gtype), None)
            if game is None:
                first_lesson = subject.lessons[0] if subject.lessons else None
                skill = db.scalar(select(LearningSkill).where(LearningSkill.subject_id == subject.id))
                game = EducationalGame(subject_id=subject.id, lesson_id=first_lesson.id if first_lesson else None,
                                       skill_id=skill.id if skill else None, game_type=gtype, points=points,
                                       config=_game_config(cur, grade.number, code, gtype))
                db.add(game)
            game.building_slot = slot
            game.title_ar, game.title_en = t_ar, t_en
            changed += 1
    db.commit()
    return changed


def ensure_labs(db: Session, cur: dict | None = None) -> int:
    """Add labs from the curriculum file that the database does not have yet (by code)."""
    cur = cur or _load_curriculum()
    existing = set(db.scalars(select(VirtualLab.code)))
    added = 0
    for lab in cur["labs"]:
        if lab["code"] in existing:
            continue
        vl = VirtualLab(code=lab["code"], lab_type=lab["lab_type"], title_ar=lab["title_ar"], title_en=lab["title_en"],
                        description_ar=lab["description_ar"], description_en=lab["description_en"],
                        min_grade=lab["min"], max_grade=lab["max"])
        for i, e in enumerate(lab["experiments"]):
            vl.experiments.append(LabExperiment(title_ar=e["title_ar"], title_en=e["title_en"], goal_ar=e["goal_ar"],
                                                goal_en=e["goal_en"], config=e["config"], order_index=i))
        db.add(vl)
        added += 1
    db.commit()
    return added


def ensure_grade1(db: Session) -> bool:
    """Replace grade 1's sample content with the curriculum built from the grade-1 textbooks.

    Idempotent: does nothing when grade 1 already has the textbook subjects (e.g. 'islamic').
    """
    grade = db.scalar(select(Grade).where(Grade.number == 1))
    if grade is None or any(s.code == "islamic" for s in grade.subjects):
        return False
    for old in list(grade.subjects):  # cascades to lessons, questions, skills, games, videos
        db.delete(old)
    db.flush()
    for order, (code, s_ar, s_en, icon, color) in enumerate(grade1.SUBJECTS):
        subject = Subject(grade_id=grade.id, code=code, name_ar=s_ar, name_en=s_en, icon=icon, color=color,
                          order_index=order)
        db.add(subject)
        db.flush()
        for i, d in enumerate(grade1.lessons_for(code)):
            _add_lesson(db, subject, i, d, 1)
    db.flush()
    db.expire(grade)
    return True


def ensure_recitations(db: Session) -> int:
    """Load the grade-1 memorisation texts (Quran, poems, counting...) that are not there yet."""
    grade = db.scalar(select(Grade).where(Grade.number == 1))
    if grade is None:
        return 0
    subjects = {s.code: s for s in grade.subjects}
    existing = {(r.subject_id, r.title) for r in db.scalars(select(RecitationItem))}
    added = 0
    for k, item in enumerate(grade1.RECITATIONS):
        subject = subjects.get(item["subject"])
        if subject is None or (subject.id, item["title"]) in existing:
            continue
        lesson = None
        if item["lesson"]:
            lesson = db.scalar(select(Lesson).where(Lesson.subject_id == subject.id, Lesson.title_ar == item["lesson"]))
        db.add(RecitationItem(subject_id=subject.id, lesson_id=lesson.id if lesson else None, kind=item["kind"],
                              title=item["title"], source=item["source"], lines=item["lines"], order_index=k))
        added += 1
    db.commit()
    return added


# «كوكبة الأعداد الفضائية»: number patterns along a constellation, harder each grade.
STAR_GAME = ("كوكبة الأعداد الفضائية", "Space Number Constellation", 40)
STAR_RULES: dict[int, list[dict]] = {
    1: [{"start": [1, 8], "steps": [1]}, {"start": [1, 6], "steps": [2]}, {"start": [2, 10], "steps": [1, 2]}],
    2: [{"start": [2, 20], "steps": [2, 5]}, {"start": [10, 40], "steps": [10]}, {"start": [5, 30], "steps": [2, 5], "down": True}],
    3: [{"start": [3, 12], "steps": [3, 4]}, {"start": [6, 30], "steps": [6, 7, 8]}, {"start": [10, 50], "steps": [5, 9], "down": True}],
    4: [{"start": [20, 100], "steps": [11, 15, 25]}, {"start": [50, 200], "steps": [25, 50], "down": True}, {"start": [1, 3], "steps": [2], "geometric": True}],
    5: [{"start": [100, 500], "steps": [25, 75, 125]}, {"start": [200, 900], "steps": [50, 150], "down": True}, {"start": [1, 4], "steps": [2, 3], "geometric": True}],
    6: [{"start": [100, 999], "steps": [99, 125, 250]}, {"start": [1, 5], "steps": [2, 3], "geometric": True}, {"start": [500, 2000], "steps": [175, 250], "down": True}],
}


def ensure_star_games(db: Session) -> int:
    """Add the constellation game to every grade's maths (idempotent). Shown in the games list, no city hall."""
    t_ar, t_en, points = STAR_GAME
    added = 0
    for grade in db.scalars(select(Grade).where(Grade.number <= MAX_GRADE)).all():
        subject = next((s for s in grade.subjects if s.code == "math"), None)
        if subject is None:
            continue
        exists = db.scalar(select(EducationalGame.id).where(EducationalGame.subject_id == subject.id,
                                                            EducationalGame.game_type == "constellation"))
        if exists:
            continue
        rules = STAR_RULES.get(grade.number, STAR_RULES[6])
        db.add(EducationalGame(subject_id=subject.id, lesson_id=subject.lessons[0].id if subject.lessons else None,
                               game_type="constellation", title_ar=t_ar, title_en=t_en, points=points,
                               config={"rules": rules, "rounds": 3, "hidden": 3 if grade.number > 1 else 2}))
        added += 1
    db.commit()
    return added


# «اسمع وركّب»: phonological awareness for grades 1-2 (first sound of a word, words from syllables)
PHONICS_GAME = ("اسمع وركّب: أصوات الحروف", "Listen and Build: Letter Sounds", 30)
PHONICS_FIRST_LETTER = [
    ["أرنب", "🐇", "أ"], ["بطّة", "🦆", "ب"], ["تفّاحة", "🍎", "ت"], ["ثعلب", "🦊", "ث"], ["جمل", "🐪", "ج"],
    ["حصان", "🐴", "ح"], ["خروف", "🐑", "خ"], ["دبّ", "🐻", "د"], ["ذئب", "🐺", "ذ"], ["زرافة", "🦒", "ز"],
    ["سمكة", "🐟", "س"], ["شمس", "☀️", "ش"], ["صقر", "🦅", "ص"], ["ضفدع", "🐸", "ض"], ["طائرة", "✈️", "ط"],
    ["ظرف", "✉️", "ظ"], ["عين", "👁️", "ع"], ["غيمة", "☁️", "غ"], ["فيل", "🐘", "ف"], ["قمر", "🌙", "ق"],
    ["كتاب", "📖", "ك"], ["ليمون", "🍋", "ل"], ["موز", "🍌", "م"], ["نحلة", "🐝", "ن"], ["هديّة", "🎁", "ه"],
    ["وردة", "🌹", "و"], ["يد", "✋", "ي"],
]
PHONICS_SYLLABLES = [
    ["سَمَكَة", "🐟", ["سَ", "مَ", "كَة"]], ["جَمَل", "🐪", ["جَ", "مَل"]], ["قَمَر", "🌙", ["قَ", "مَر"]],
    ["شَجَرَة", "🌳", ["شَ", "جَ", "رَة"]], ["بَقَرَة", "🐄", ["بَ", "قَ", "رَة"]], ["دَجَاجَة", "🐔", ["دَ", "جا", "جَة"]],
    ["زَرَافَة", "🦒", ["زَ", "را", "فَة"]], ["كِتَاب", "📖", ["كِ", "تاب"]], ["وَرَقَة", "🍃", ["وَ", "رَ", "قَة"]],
    ["قَلَم", "✏️", ["قَ", "لَم"]], ["حِصَان", "🐴", ["حِ", "صان"]], ["مَدْرَسَة", "🏫", ["مَدْ", "رَ", "سَة"]],
]


def ensure_phonics_games(db: Session) -> int:
    """Add «اسمع وركّب» to grade 1 and 2 Arabic (idempotent). Shown in the games list, no city hall."""
    t_ar, t_en, points = PHONICS_GAME
    added = 0
    for grade in db.scalars(select(Grade).where(Grade.number <= 2)).all():
        subject = next((s for s in grade.subjects if s.code == "arabic"), None)
        if subject is None:
            continue
        if db.scalar(select(EducationalGame.id).where(EducationalGame.subject_id == subject.id,
                                                      EducationalGame.game_type == "phonics")):
            continue
        db.add(EducationalGame(subject_id=subject.id, lesson_id=subject.lessons[0].id if subject.lessons else None,
                               game_type="phonics", title_ar=t_ar, title_en=t_en, points=points,
                               config={"first_letter": PHONICS_FIRST_LETTER, "syllables": PHONICS_SYLLABLES,
                                       "rounds": 8 if grade.number == 1 else 10}))
        added += 1
    db.commit()
    return added


def ensure_stories(db: Session) -> int:
    """Load the built-in leveled stories that are not there yet (idempotent, by title)."""
    from app.database.stories import STORIES
    from app.models.literacy import Story

    have = {s.title for s in db.scalars(select(Story))}
    added = 0
    for level, emoji, title, text in STORIES:
        if title not in have:
            db.add(Story(title=title, level=level, emoji=emoji, text=text, source="builtin"))
            added += 1
    db.commit()
    return added


def ensure_reading(db: Session) -> int:
    """Load the reading-fluency passages that are not there yet (idempotent)."""
    from app.database.reading import PASSAGES
    from app.models.support import ReadingPassage

    grades = {g.number: g for g in db.scalars(select(Grade))}
    existing = {(r.grade_id, r.title) for r in db.scalars(select(ReadingPassage))}
    added = 0
    for number, items in PASSAGES.items():
        grade = grades.get(number)
        if grade is None:
            continue
        for k, (title, text) in enumerate(items):
            if (grade.id, title) not in existing:
                db.add(ReadingPassage(grade_id=grade.id, title=title, text=text, order_index=k))
                added += 1
    db.commit()
    return added


def seed_all(db: Session) -> str:
    if db.scalar(select(Grade.id).limit(1)):
        g1 = ensure_grade1(db)
        n = ensure_games(db)
        labs = ensure_labs(db)
        rec = ensure_recitations(db)
        rd = ensure_reading(db)
        stars = ensure_star_games(db)
        phon = ensure_phonics_games(db)
        st = ensure_stories(db)
        return (f"Database already seeded - grade 1 textbooks {'loaded' if g1 else 'present'}, "
                f"{n} game(s) added/assigned, {stars} constellation game(s), {phon} phonics game(s), "
                f"{st} new story(ies), {labs} new lab(s), "
                f"{rec} new recitation text(s), {rd} new reading passage(s).")
    cur = _load_curriculum()

    for code, ar, en, emoji, color in cur["avatars"]:
        db.add(Avatar(code=code, name_ar=ar, name_en=en, emoji=emoji, color=color))
    for key, value, desc in cur["settings"]:
        db.add(SystemSetting(key=key, value=value, description=desc))

    for n in range(1, MAX_GRADE + 1):
        g_ar, g_en = GRADE_NAMES[n - 1]
        grade = Grade(number=n, name_ar=f"الصف {g_ar}", name_en=f"Grade {n} ({g_en})", color=GRADE_COLORS[(n - 1) % 3])
        db.add(grade)
        db.flush()
        band = _band(cur, n)
        for order, (code, s_ar, s_en, icon, color) in enumerate(cur["subjects"]):
            subject = Subject(grade_id=grade.id, code=code, name_ar=s_ar, name_en=s_en, icon=icon, color=color,
                              order_index=order)
            db.add(subject)
            db.flush()
            lessons_data = [_math_lesson(n, 0), _math_lesson(n, 1)] if code == "math" else band["lessons"][code]
            for i, d in enumerate(lessons_data):
                _add_lesson(db, subject, i, d, n)

    ensure_grade1(db)
    ensure_games(db, cur)
    ensure_star_games(db)
    ensure_phonics_games(db)
    ensure_stories(db)

    for b in cur["books"]:
        book = EducationalBook(subject_code=b["subject_code"], min_grade=b["min"], max_grade=b["max"],
                               title_ar=b["title_ar"], title_en=b["title_en"], cover_color=b["cover_color"])
        for i, (icon, t_ar, t_en, body_ar, body_en) in enumerate(b["pages"], start=1):
            book.pages.append(BookPage(page_number=i, icon=icon, title_ar=t_ar, title_en=t_en,
                                       body_ar=body_ar, body_en=body_en))
        db.add(book)

    for lab in cur["labs"]:
        vl = VirtualLab(code=lab["code"], lab_type=lab["lab_type"], title_ar=lab["title_ar"], title_en=lab["title_en"],
                        description_ar=lab["description_ar"], description_en=lab["description_en"],
                        min_grade=lab["min"], max_grade=lab["max"])
        for i, e in enumerate(lab["experiments"]):
            vl.experiments.append(LabExperiment(title_ar=e["title_ar"], title_en=e["title_en"], goal_ar=e["goal_ar"],
                                                goal_en=e["goal_en"], config=e["config"], order_index=i))
        db.add(vl)
    db.commit()
    ensure_recitations(db)
    ensure_reading(db)
    counts = {m.__tablename__: db.query(m).count() for m in (Grade, Subject, Lesson, Question, EducationalGame,
                                                             VirtualLab, EducationalBook, Avatar)}
    return f"Seeded: {counts}"


DEMO = {"username": "demo.student", "display_name": "طالب تجريبي", "avatar": "owl",
        "symbols": ["sun", "olive", "book"], "grade": 5}


def seed_demo_student(db: Session) -> str:
    """Create a clearly-labelled demo student (for trying the prototype)."""
    if db.scalar(select(User.id).where(User.username == DEMO["username"])):
        return "Demo student already exists."
    avatar = db.scalar(select(Avatar).where(Avatar.code == DEMO["avatar"]))
    grade = db.scalar(select(Grade).where(Grade.number == DEMO["grade"]))
    if not avatar or not grade:
        return "Run 'seed' first."
    user = User(username=DEMO["username"], display_name=DEMO["display_name"], role="student")
    user.student_profile = StudentProfile(grade_id=grade.id, avatar_id=avatar.id, school_name="Demo")
    user.avatar_auth = AvatarAuthentication(avatar_id=avatar.id,
                                            secret_hash=hash_secret(symbols_to_secret(DEMO["symbols"])))
    db.add(user)
    db.flush()
    get_or_create_passport(db, user.student_profile)
    db.commit()
    return (f"Demo student created -> username: {DEMO['username']}, avatar: {avatar.emoji} {avatar.name_en}, "
            f"symbols: {' → '.join(DEMO['symbols'])}, grade {DEMO['grade']}")
