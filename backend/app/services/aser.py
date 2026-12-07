"""Quick one-to-one level check, modelled on ASER / Teaching at the Right Level (not the official tool).

The teacher sits with one child for about two minutes, shows a card and taps «نجح / ما نجح»:

* reading - start at the paragraph: read it (3 mistakes or fewer) -> try the story; else words -> letters.
  Levels: 0 beginner, 1 letters, 2 words, 3 paragraph, 4 story.
* maths - numbers 1-9 -> 10-99 -> subtraction with borrowing (2 of 2) -> division (1 of 1).
  Levels: 0 beginner, 1 numbers 1-9, 2 numbers 10-99, 3 subtraction, 4 division.

Two card sets (A, B) so a child is not shown the same words before and after. Results feed the class
distribution "before / now", which is how ASER/TaRL programmes report progress.
"""
from __future__ import annotations

READING_LEVELS = [
    {"level": 0, "ar": "مبتدئ", "en": "Beginner"},
    {"level": 1, "ar": "يعرف الحروف", "en": "Letters"},
    {"level": 2, "ar": "يقرأ كلمات", "en": "Words"},
    {"level": 3, "ar": "يقرأ فقرة", "en": "Paragraph"},
    {"level": 4, "ar": "يقرأ قصة", "en": "Story"},
]
MATH_LEVELS = [
    {"level": 0, "ar": "مبتدئ", "en": "Beginner"},
    {"level": 1, "ar": "أعداد 1–9", "en": "Numbers 1-9"},
    {"level": 2, "ar": "أعداد 10–99", "en": "Numbers 10-99"},
    {"level": 3, "ar": "طرح", "en": "Subtraction"},
    {"level": 4, "ar": "قسمة", "en": "Division"},
]
LEVELS = {"reading": READING_LEVELS, "math": MATH_LEVELS}

CARDS = {
    "A": {
        "letters": ["ب", "س", "م", "ل", "ر", "ع", "ق", "ح", "ط", "ف"],
        "words": ["قلم", "باب", "شمس", "بيت", "ولد", "جمل", "وردة", "سمك", "نور", "خبز"],
        "paragraph": "هذا بيت سامي. البيت صغير وجميل. في البيت شجرة زيتون. سامي يحب الشجرة.",
        "story": ("في الصباح خرج كريم مع جدّه إلى البحر. كانت الشمس دافئة والسماء صافية. "
                  "جلسا على الرمل وأكلا الخبز والزعتر. طار طائر أبيض فوق الموج. "
                  "ضحك كريم وركض خلفه. قال الجد: البحر واسع مثل أحلامك. "
                  "جمع كريم صدفة جميلة لأمه. ثم عادا إلى البيت سعيدين."),
        "numbers_1_9": [3, 7, 1, 9, 5],
        "numbers_10_99": [42, 18, 76, 90, 35],
        "subtraction": [[52, 17], [81, 46]],
        "division": [846, 3],
    },
    "B": {
        "letters": ["ت", "ش", "ن", "ك", "د", "غ", "ص", "ج", "ظ", "و"],
        "words": ["كتاب", "ماء", "بنت", "زيت", "قمر", "حصان", "تفاح", "شجرة", "طير", "يد"],
        "paragraph": "ذهبت نور إلى المدرسة. معها حقيبة زرقاء. قرأت نور قصة. فرحت المعلّمة بها.",
        "story": ("كانت ليلى تحب الرسم كثيرًا. في يوم ممطر لم تستطع الخروج. "
                  "أخذت ورقة وألوانًا ورسمت قوس قزح. ثم رسمت بيتًا وحديقة وطائرة ورقية. "
                  "جاء أخوها الصغير وجلس بجانبها. أعطته ليلى قلمًا أحمر. "
                  "رسما معًا شمسًا كبيرة. وعلّقا الرسمة على الحائط."),
        "numbers_1_9": [8, 2, 6, 4, 9],
        "numbers_10_99": [57, 23, 64, 11, 98],
        "subtraction": [[63, 28], [74, 39]],
        "division": [725, 5],
    },
}

GUIDE = {
    "reading": [
        "ابدأ بالفقرة: إذا قرأها الطفل بثلاثة أخطاء أو أقل فهو يقرأ فقرة، وجرّب القصة.",
        "القصة: إذا قرأها بثلاثة أخطاء أو أقل فمستواه «يقرأ قصة».",
        "إذا تعثّر بالفقرة، انتقل للكلمات: يختار 5 كلمات ويقرأ 4 منها صحيحة على الأقل.",
        "إذا تعثّر بالكلمات، انتقل للحروف: يختار 5 حروف ويعرف 4 منها على الأقل.",
    ],
    "math": [
        "الأعداد 1–9: يعرف 4 من 5 على الأقل.",
        "الأعداد 10–99: يعرف 4 من 5 على الأقل.",
        "الطرح مع الاستلاف: يحلّ المسألتين صحيحتين.",
        "القسمة (ثلاث منازل على منزلة): يحلّ المسألة صحيحة.",
    ],
}


def reading_level(paragraph: bool, story: bool | None, words: bool | None, letters: bool | None) -> int:
    if paragraph:
        return 4 if story else 3
    if words:
        return 2
    return 1 if letters else 0


def math_level(n1_9: bool, n10_99: bool | None, subtraction: bool | None, division: bool | None) -> int:
    if not n1_9:
        return 0
    if not n10_99:
        return 1
    if not subtraction:
        return 2
    return 4 if division else 3


def story_level_for(reading: int | None, grade: int) -> int:
    """Which story shelf suits a child: from the latest reading level, else from the grade."""
    if reading is not None:
        return {0: 1, 1: 1, 2: 2, 3: 3, 4: 4}[reading]
    return min(max(grade, 1), 4)
