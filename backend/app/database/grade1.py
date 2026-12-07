"""Grade 1 (part 1) curriculum - prototype built from the five Palestinian grade-1 textbooks:

* لغتنا الجميلة (ar1-p1): 18 letter lessons + poems  * الرياضيات (ma1-p1): 6 units
* English for Palestine 1A (en1-p1): 8 units        * التربية الإسلامية (re1-p1): 4 units, 14 lessons
* التنشئة الوطنية (tw1-p1): 3 units, 10 lessons

Lesson structure, sequence, vocabulary and memorisation texts follow the books. Explanations,
examples and questions are written for PalMind (not copied from the books), so teachers can
edit them from the admin panel. Every lesson carries a cartoon video script (``cartoon``).

Each lesson dict has the same shape the seed loader already understands, plus ``cartoon``.
"""
from __future__ import annotations

import random

SUBJECTS = [
    ("arabic", "لغتنا الجميلة", "Arabic: Our Beautiful Language", "📖", "#E8AE45"),
    ("math", "الرياضيات", "Mathematics", "🔢", "#2A9690"),
    ("english", "English for Palestine", "English for Palestine", "🔤", "#163847"),
    ("islamic", "التربية الإسلامية", "Islamic Education", "🕌", "#5866A8"),
    ("national", "التنشئة الوطنية", "National Education", "🇵🇸", "#2A9690"),
]


def scene(bg: str, speaker: str, ar: str, en: str, prop: dict | None = None) -> dict:
    """One cartoon scene: background, who talks, what they say, what appears on the board."""
    return {"bg": bg, "speaker": speaker, "say_ar": ar, "say_en": en, "prop": prop or {}}


def q(ar: str, en: str, options: list[tuple[str, str]], answer: int, diff: int = 1, exp_ar: str = "", exp_en: str = ""):
    return [ar, en, [list(o) for o in options], answer, diff, exp_ar, exp_en]


def shuffled(options: list[tuple[str, str]], correct: int, rnd: random.Random):
    idx = list(range(len(options)))
    rnd.shuffle(idx)
    return [options[i] for i in idx], idx.index(correct)


# ======================================================================= Arabic letters
NON_CONNECTING = set("درزوذا")
LETTERS = [  # (letter, name, [(word, emoji), ...]) in the book's order
    ("ر", "الرّاء", [("رَقَم", "🔢"), ("زَرافَة", "🦒"), ("قَمَر", "🌙")]),
    ("د", "الدّال", [("دُبّ", "🐻"), ("وَرْدَة", "🌹"), ("يَد", "✋")]),
    ("ب", "الباء", [("بَطَّة", "🦆"), ("كِتاب", "📖"), ("باب", "🚪")]),
    ("م", "الميم", [("مَوْز", "🍌"), ("شَمْس", "☀️"), ("قَلَم", "✏️")]),
    ("ن", "النّون", [("نَحْلَة", "🐝"), ("عِنَب", "🍇"), ("لَيْمون", "🍋")]),
    ("س", "السّين", [("سَمَكَة", "🐟"), ("شَمْس", "☀️"), ("فَرَس", "🐎")]),
    ("ز", "الزّاي", [("زَيْتون", "🫒"), ("زَرافَة", "🦒"), ("مَوْز", "🍌")]),
    ("ح", "الحاء", [("حِصان", "🐴"), ("تُفّاح", "🍎"), ("مِلْح", "🧂")]),
    ("ل", "اللّام", [("لَيْمون", "🍋"), ("قَلَم", "✏️"), ("جَمَل", "🐫")]),
    ("ت", "التّاء", [("تَمْر", "🌴"), ("تُفّاحَة", "🍎"), ("بَيْت", "🏠")]),
    ("ج", "الجيم", [("جَمَل", "🐫"), ("دَجاجَة", "🐔"), ("ثَلْج", "❄️")]),
    ("ف", "الفاء", [("فيل", "🐘"), ("سَفينَة", "🚢"), ("خَروف", "🐑")]),
    ("ع", "العين", [("عِنَب", "🍇"), ("شَمْعَة", "🕯️"), ("ساعَة", "⌚")]),
    ("ش", "الشّين", [("شَمْس", "☀️"), ("فَراشَة", "🦋"), ("عُشّ", "🪺")]),
    ("ص", "الصّاد", [("صَقْر", "🦅"), ("صُنْدوق", "📦"), ("قَميص", "👕")]),
    ("ق", "القاف", [("قَمَر", "🌙"), ("بَقَرَة", "🐄"), ("قِطّ", "🐱")]),
    ("ث", "الثّاء", [("ثَعْلَب", "🦊"), ("مُثَلَّث", "🔺"), ("ثَلْج", "❄️")]),
    ("خ", "الخاء", [("خَروف", "🐑"), ("خُبْز", "🍞"), ("بِطّيخ", "🍉")]),
]
ORDINALS = ["الأوّل", "الثّاني", "الثّالث", "الرّابع", "الخامس", "السّادس", "السّابع", "الثّامن", "التّاسع",
            "العاشر", "الحادي عشر", "الثّاني عشر", "الثّالث عشر", "الرّابع عشر", "الخامس عشر",
            "السّادس عشر", "السّابع عشر", "الثّامن عشر"]
TASHKEEL = "ًٌٍَُِّْ"


def _plain(w: str) -> str:
    return "".join(ch for ch in w if ch not in TASHKEEL)


def _forms(letter: str) -> str:
    if letter in NON_CONNECTING:
        return f"{letter}  ـ{letter}"
    return f"{letter}ـ  ـ{letter}ـ  ـ{letter}  {letter}"


def arabic_letter_lessons() -> list[dict]:
    rnd = random.Random(101)
    all_words = [(w, e, L[0]) for L in LETTERS for (w, e) in L[2]]
    lessons = []
    for n, (letter, name, words) in enumerate(LETTERS):
        first = words[0][0]
        wlist = "، ".join(f"{w} {e}" for w, e in words)
        harakat = f"{letter}َ  {letter}ُ  {letter}ِ"
        others = [w for w in all_words if letter not in _plain(w[0])]
        qs = []
        opts, ans = shuffled([(letter, letter), (LETTERS[(n + 1) % 18][0],) * 2, (LETTERS[(n + 5) % 18][0],) * 2], 0, rnd)
        qs.append(q(f"ما الحرفُ الأوّلُ في كَلِمَةِ «{first}»؟", f"What is the first letter of «{first}»?", opts, ans, 1,
                    f"«{first}» تبدأ بحرف {name}.", f"«{first}» starts with {name}."))
        distract = rnd.sample(others, 2)
        opts, ans = shuffled([(words[1][0],) * 2, (distract[0][0],) * 2, (distract[1][0],) * 2], 0, rnd)
        qs.append(q(f"أيُّ كَلِمَةٍ فيها حَرْفُ «{letter}»؟", f"Which word has the letter «{letter}»?", opts, ans, 1,
                    f"«{words[1][0]}» فيها حرف {name}.", f"«{words[1][0]}» contains {name}."))
        opts, ans = shuffled([(f"{letter}َ", f"{letter}َ"), (f"{letter}ُ", f"{letter}ُ"), (f"{letter}ِ", f"{letter}ِ")], 0, rnd)
        qs.append(q(f"أيُّ مَقْطَعٍ عَلَيْهِ فَتْحَةٌ؟", "Which syllable has a fatha (a)?", opts, ans, 2,
                    "الفتحة خطٌّ صغيرٌ فوقَ الحرف.", "The fatha is a small stroke above the letter."))
        opts, ans = shuffled([(f"{letter}ِ", f"{letter}ِ"), (f"{letter}َ", f"{letter}َ"), (f"{letter}ُ", f"{letter}ُ")], 0, rnd)
        qs.append(q("أيُّ مَقْطَعٍ عَلَيْهِ كَسْرَةٌ؟", "Which syllable has a kasra (i)?", opts, ans, 2,
                    "الكسرة خطٌّ صغيرٌ تحتَ الحرف.", "The kasra is a small stroke under the letter."))
        emoji_word, emoji = words[0]
        pic_pool = sorted({w for w, _, _ in others if w != emoji_word})
        p1, p2 = rnd.sample(pic_pool, 2)
        opts, ans = shuffled([(emoji_word, emoji_word), (p1, p1), (p2, p2)], 0, rnd)
        qs.append(q(f"ما اسْمُ هذه الصّورة؟ {emoji}", f"What is this picture? {emoji}", opts, ans, 1))
        lessons.append({
            "title_ar": f"الدّرس {ORDINALS[n]}: حرف {name} ({letter})",
            "title_en": f"Lesson {n + 1}: the letter {letter}",
            "summary_ar": f"نتعرّف على حرف {name}، ونقرؤه بالحركات، ونكتشفه في الكلمات.",
            "summary_en": f"Meet the letter {letter}, read it with short vowels and find it in words.",
            "skill": [f"letter_{n + 1}", f"حرف {name}", f"Letter {letter}"],
            "contents": [
                ["text", f"هذا حرف {name}: {letter}. أشكاله في الكلمة: {_forms(letter)}"
                         + (" (لا يتّصل بما بعده)" if letter in NON_CONNECTING else ""),
                 f"This is the letter {letter}. Its shapes in a word: {_forms(letter)}"],
                ["example", f"نقرأ الحرف بالحركات: {harakat}", f"Read it with the short vowels: {harakat}"],
                ["example", f"كلمات فيها حرف {name}: {wlist}", f"Words with {letter}: {wlist}"],
                ["tip", "نكتب الحرف ببطء على السّطر، ونبدأ من اليمين.", "Write slowly on the line, starting from the right."],
            ],
            "scenes": [["🔤", f"حرف {name} {letter}", f"The letter {letter}"], [emoji, words[0][0], words[0][0]]],
            "cartoon": [
                scene("classroom", "owl", f"أهلًا يا أصدقائي! اليوم سنتعرّف على حرفٍ جديد، إنّه حرف {name}.",
                      f"Hello friends! Today we meet a new letter: {letter}.", {"type": "letter", "value": letter}),
                scene("classroom", "noor", f"ما أجملَ حرفَ {letter}! كيف نقرؤه يا حكيم؟",
                      f"What a nice letter! How do we read it, Hakeem?", {"type": "letter", "value": letter}),
                scene("classroom", "owl", f"نقرؤه بالحركات: {letter}َ ، {letter}ُ ، {letter}ِ", f"With vowels: {harakat}",
                      {"type": "text", "value": harakat}),
                *[scene("garden", "sami" if k % 2 else "noor", f"وهذه كلمة {w}، فيها حرف {name}.",
                        f"This is «{w}», it has the letter {letter}.", {"type": "word", "value": w, "emoji": e})
                  for k, (w, e) in enumerate(words)],
                scene("classroom", "owl", f"أحسنتم! هيّا نكتب حرف {name} ونحلّ التّمرين.",
                      "Well done! Let's write the letter and try the quiz.", {"type": "letter", "value": letter}),
            ],
            "questions": qs,
        })
        if (n + 1) % 3 == 0:  # the book has a review after every three letters
            group = LETTERS[n - 2:n + 1]
            rq = []
            for L, nm, ws in group:
                pool = sorted({w for w, _, _ in all_words if L not in _plain(w)})  # words without this letter
                d1, d2 = rnd.sample(pool, 2)
                opts, ans = shuffled([(ws[2][0],) * 2, (d1, d1), (d2, d2)], 0, rnd)
                rq.append(q(f"أيُّ كَلِمَةٍ فيها حَرْفُ «{L}»؟", f"Which word has «{L}»?", opts, ans, 2))
            letters_txt = "، ".join(g[0] for g in group)
            lessons.append({
                "title_ar": f"مراجعة الحروف: {letters_txt}", "title_en": f"Review: {letters_txt}",
                "summary_ar": f"نراجع الحروف {letters_txt} ونقرأ كلماتها.", "summary_en": f"Review the letters {letters_txt}.",
                "skill": [f"review_{n + 1}", f"مراجعة {letters_txt}", f"Review {letters_txt}"],
                "contents": [["text", f"نراجع الحروف: {letters_txt}.", f"Review: {letters_txt}."]]
                + [["example", f"{g[1]}: " + "، ".join(w for w, _ in g[2]), ", ".join(w for w, _ in g[2])] for g in group],
                "scenes": [["🔁", f"مراجعة {letters_txt}", f"Review {letters_txt}"]],
                "cartoon": [scene("classroom", "owl", f"هيّا نراجع الحروف: {letters_txt}.", f"Let's review {letters_txt}.",
                                  {"type": "text", "value": letters_txt})]
                + [scene("garden", "noor" if k % 2 else "sami", f"حرف {g[1]}: كما في {g[2][0][0]}.", f"{g[0]} as in {g[2][0][0]}",
                         {"type": "word", "value": g[2][0][0], "emoji": g[2][0][1]}) for k, g in enumerate(group)],
                "questions": rq,
            })
    return lessons


# ======================================================================= Mathematics
EMOJI_SETS = ["🍎", "⭐", "🐟", "🌸", "🎈", "🍋", "🐤", "🚗", "🍪"]
NUM_AR = ["صِفْر", "واحِد", "اثْنان", "ثَلاثَة", "أَرْبَعَة", "خَمْسَة", "سِتَّة", "سَبْعَة", "ثَمانِيَة", "تِسْعَة", "عَشَرَة"]
DIGITS_AR = "٠١٢٣٤٥٦٧٨٩"


def ar_num(n: int) -> str:
    return "".join(DIGITS_AR[int(d)] for d in str(n))


def _num_opts(rnd, answer, lo=0, hi=20):
    s = {answer}
    while len(s) < 3:
        s.add(max(lo, min(hi, answer + rnd.choice([-2, -1, 1, 2, 3]))))
    vals = list(s)
    rnd.shuffle(vals)
    return [(ar_num(v), str(v)) for v in vals], vals.index(answer)


def math_lessons() -> list[dict]:
    rnd = random.Random(202)
    out = []

    def lesson(title_ar, title_en, summary_ar, summary_en, code, contents, cartoon, questions):
        out.append({"title_ar": title_ar, "title_en": title_en, "summary_ar": summary_ar, "summary_en": summary_en,
                    "skill": [code, title_ar, title_en], "contents": contents,
                    "scenes": [["🔢", title_ar, title_en]], "cartoon": cartoon, "questions": questions})

    # unit 1: numbers 1..9 (one lesson per number, like the book)
    for n in range(1, 10):
        e = EMOJI_SETS[n - 1]
        qs = []
        for k in range(4):
            m = rnd.randint(1, 9) if k else n
            opts, ans = _num_opts(rnd, m, 1, 9)
            qs.append(q(f"كم عددُ الصّور؟ {e * m}", f"How many? {e * m}", opts, ans, 1 + k // 2,
                        f"نعدّ: {'، '.join(NUM_AR[1:m + 1])}.", f"Count: {', '.join(str(i) for i in range(1, m + 1))}."))
        opts, ans = shuffled([(NUM_AR[n], NUM_AR[n]), (NUM_AR[n % 9 + 1],) * 2, (NUM_AR[(n + 3) % 9 + 1],) * 2], 0, rnd)
        qs.append(q(f"كيف نقرأ العدد {ar_num(n)}؟", f"How do we read {n}?", opts, ans, 1))
        lesson(f"العدد {NUM_AR[n]} ({ar_num(n)})", f"The number {n}",
               f"نعدّ إلى {ar_num(n)}، ونقرأ العدد ونكتبه.", f"Count to {n}, read and write it.", f"num_{n}",
               [["text", f"العدد {ar_num(n)} يُقرأ «{NUM_AR[n]}». {e * n}", f"{n} is read «{NUM_AR[n]}». {e * n}"],
                ["example", "نعدّ: " + "، ".join(NUM_AR[1:n + 1]), "Count: " + ", ".join(str(i) for i in range(1, n + 1))],
                ["tip", "نلمس كلّ شيءٍ مرّةً واحدةً ونحن نعدّ.", "Touch each thing once while counting."]],
               [scene("classroom", "owl", f"اليوم نتعرّف على العدد {NUM_AR[n]}.", f"Today: the number {n}.", {"type": "letter", "value": ar_num(n)}),
                scene("garden", "noor", "هيّا نعدّ معًا!", "Let's count together!", {"type": "count", "emoji": e, "n": n}),
                scene("garden", "sami", "، ".join(NUM_AR[1:n + 1]), ", ".join(str(i) for i in range(1, n + 1)), {"type": "count", "emoji": e, "n": n}),
                scene("classroom", "owl", f"أحسنتم، هذا هو العدد {ar_num(n)}.", f"Well done, this is {n}.", {"type": "letter", "value": ar_num(n)})],
               qs)

    # unit 2: comparing & ordering
    def cmp_q():
        a, b = rnd.sample(range(1, 10), 2)
        opts = [(f"{ar_num(a)} > {ar_num(b)}", f"{a} > {b}"), (f"{ar_num(a)} < {ar_num(b)}", f"{a} < {b}")]
        return q(f"أيُّ إشارةٍ صحيحة؟ {ar_num(a)} ؟ {ar_num(b)}", f"Which is right? {a} ? {b}", opts, 0 if a > b else 1, 2,
                 "الأكبر يكون عند الفتحة الواسعة للإشارة.", "The open side faces the bigger number.")
    lesson("مُقارنة عددين", "Comparing two numbers", "نقارن بين عددين بالإشارات > و <.", "Compare numbers with > and <.", "compare",
           [["text", "العدد الأكبر يدلّ على أشياء أكثر. ٥ > ٣ تعني خمسة أكبر من ثلاثة.", "5 > 3 means five is greater than three."]],
           [scene("garden", "noor", "عندي خمس تفّاحات.", "I have five apples.", {"type": "count", "emoji": "🍎", "n": 5}),
            scene("garden", "sami", "وأنا عندي ثلاث فقط!", "I have only three!", {"type": "count", "emoji": "🍎", "n": 3}),
            scene("classroom", "owl", "خمسة أكبر من ثلاثة: ٥ > ٣", "5 > 3", {"type": "equation", "value": "٥ > ٣"})],
           [cmp_q() for _ in range(5)])
    for title_ar, title_en, code, seq_fn in (
        ("التّرتيب التّصاعديّ", "Ascending order", "asc", lambda v: sorted(v)),
        ("التّرتيب التّنازليّ", "Descending order", "desc", lambda v: sorted(v, reverse=True)),
    ):
        qs = []
        for _ in range(4):
            v = rnd.sample(range(1, 10), 3)
            right = seq_fn(v)
            wrong1 = v if v != right else v[::-1]
            wrong2 = sorted(v, reverse=code == "asc")
            opts = [("، ".join(ar_num(x) for x in right), ", ".join(map(str, right))),
                    ("، ".join(ar_num(x) for x in wrong1), ", ".join(map(str, wrong1))),
                    ("، ".join(ar_num(x) for x in wrong2), ", ".join(map(str, wrong2)))]
            uniq = list(dict.fromkeys(opts))
            while len(uniq) < 3:
                s = rnd.sample(v, 3)
                uniq = list(dict.fromkeys(uniq + [("، ".join(ar_num(x) for x in s), ", ".join(map(str, s)))]))
            o, a = shuffled(uniq[:3], 0, rnd)
            qs.append(q(f"رتّب {title_ar.split()[-1]}ًا: {'، '.join(ar_num(x) for x in v)}", f"{title_en}: {', '.join(map(str, v))}", o, a, 2))
        lesson(title_ar, title_en, f"نرتّب الأعداد {title_ar}.", f"Put numbers in {title_en.lower()}.", code,
               [["text", "التّصاعديّ: من الأصغر إلى الأكبر ١، ٢، ٣. التّنازليّ: من الأكبر إلى الأصغر ٣، ٢، ١.",
                 "Ascending: small to big 1, 2, 3. Descending: big to small 3, 2, 1."]],
               [scene("classroom", "owl", f"هيّا نتعلّم {title_ar}.", f"Let's learn {title_en}.",
                      {"type": "text", "value": "١ ← ٢ ← ٣" if code == "asc" else "٣ ← ٢ ← ١"})], qs)
    for title_ar, title_en, code, delta in (("العدد التّالي", "The next number", "next", 1), ("العدد السّابق", "The previous number", "prev", -1)):
        qs = []
        for _ in range(5):
            n0 = rnd.randint(2, 8)
            opts, ans = _num_opts(rnd, n0 + delta, 1, 9)
            qs.append(q(f"ما {title_ar} للعدد {ar_num(n0)}؟", f"{title_en} after/before {n0}?", opts, ans, 1))
        lesson(title_ar, title_en, f"نجد {title_ar} على خطّ الأعداد.", f"Find {title_en.lower()} on the number line.", code,
               [["text", f"{title_ar} يأتي {'بعد' if delta > 0 else 'قبل'} العدد مباشرةً: {'٤ ← ٥' if delta > 0 else '٥ ← ٤'}.",
                 f"It comes right {'after' if delta > 0 else 'before'} the number."]],
               [scene("city", "sami", f"ما {title_ar} للعدد خمسة؟", f"{title_en} of five?", {"type": "text", "value": "٣ ٤ ٥ ٦ ٧"}),
                scene("city", "owl", "ستة!" if delta > 0 else "أربعة!", "Six!" if delta > 0 else "Four!",
                      {"type": "letter", "value": "٦" if delta > 0 else "٤"})], qs)

    # units 3-4: addition & subtraction within 9
    for op, title_ar, title_en, code in (("+", "الجمع ضمن العدد ٩", "Addition within 9", "add9"),
                                         ("-", "الطّرح ضمن العدد ٩", "Subtraction within 9", "sub9")):
        qs = []
        for k in range(5):
            a = rnd.randint(1, 8)
            b = rnd.randint(1, 9 - a) if op == "+" else rnd.randint(0, a)
            res = a + b if op == "+" else a - b
            opts, ans = _num_opts(rnd, res, 0, 9)
            sym = "+" if op == "+" else "−"
            qs.append(q(f"{ar_num(a)} {sym} {ar_num(b)} = ؟", f"{a} {sym} {b} = ?", opts, ans, 1 + k // 2,
                        f"{ar_num(a)} {sym} {ar_num(b)} = {ar_num(res)}", f"{a} {sym} {b} = {res}"))
        e = "🍊" if op == "+" else "🎈"
        lesson(title_ar, title_en,
               "الجمع يعني أن نضمّ مجموعتين معًا." if op == "+" else "الطّرح يعني أن نأخذ جزءًا من المجموعة.",
               "Adding puts groups together." if op == "+" else "Subtracting takes some away.", code,
               [["text", "٣ + ٢ = ٥: ثلاث برتقالات ومعها برتقالتان تصبح خمسًا." if op == "+" else "٥ − ٢ = ٣: كان معي خمس بالونات وطار اثنان فبقي ثلاث.",
                 "3 + 2 = 5" if op == "+" else "5 − 2 = 3"]],
               [scene("garden", "noor", "عندي ثلاث برتقالات." if op == "+" else "عندي خمس بالونات.", "I have three oranges." if op == "+" else "I have five balloons.",
                      {"type": "count", "emoji": e, "n": 3 if op == "+" else 5}),
                scene("garden", "sami", "وأنا أعطيتك اثنتين!" if op == "+" else "طار منها اثنان!", "I give you two!" if op == "+" else "Two flew away!",
                      {"type": "count", "emoji": e, "n": 5 if op == "+" else 3}),
                scene("classroom", "owl", "٣ + ٢ = ٥" if op == "+" else "٥ − ٢ = ٣", "3 + 2 = 5" if op == "+" else "5 − 2 = 3",
                      {"type": "equation", "value": "٣ + ٢ = ٥" if op == "+" else "٥ − ٢ = ٣"})], qs)

    # unit 5: numbers 10..20
    qs = []
    for _ in range(5):
        n0 = rnd.randint(10, 19)
        opts, ans = _num_opts(rnd, n0, 10, 20)
        qs.append(q(f"العدد الّذي يتكوّن من عشرة و{ar_num(n0 - 10)} آحاد هو:", f"Ten and {n0 - 10} ones make:", opts, ans, 2))
    lesson("الأعداد من ١٠ إلى ٢٠", "Numbers 10 to 20", "نتعرّف على العشرة ومكوّنات الأعداد حتّى ٢٠.", "Tens and ones up to 20.", "num_10_20",
           [["text", "العدد ١٣ = عشرة واحدة + ٣ آحاد. العدد ٢٠ = عشرتان.", "13 = one ten + 3 ones. 20 = two tens."]],
           [scene("classroom", "owl", "هذه عشرة: ١٠", "This is ten.", {"type": "count", "emoji": "🟦", "n": 10}),
            scene("classroom", "noor", "عشرة وثلاثة تصبح ثلاثة عشر!", "Ten and three make thirteen!", {"type": "equation", "value": "١٠ + ٣ = ١٣"})], qs)

    # unit 6: measurement
    lesson("قياس الطّول", "Measuring length", "نقارن الأطوال: أطول وأقصر.", "Compare lengths: longer and shorter.", "length",
           [["text", "نقيس الطّول بالشّبر أو بالمسطرة. القلم أقصر من الطّاولة.", "We measure with hand spans or a ruler."]],
           [scene("classroom", "sami", "قلمي أطول من قلمك!", "My pencil is longer!", {"type": "emoji", "value": "✏️"}),
            scene("classroom", "owl", "هيّا نقيس بالمسطرة لنعرف.", "Let's measure with a ruler.", {"type": "emoji", "value": "📏"})],
           [q("أيّهما أطول؟", "Which is longer?", [("الشّجرة 🌳", "Tree 🌳"), ("الزّهرة 🌷", "Flower 🌷")], 0, 1),
            q("أيّهما أقصر؟", "Which is shorter?", [("القلم ✏️", "Pencil ✏️"), ("الباب 🚪", "Door 🚪")], 0, 1),
            q("بماذا نقيس طول الطّاولة؟", "What do we measure a table with?", [("المسطرة 📏", "Ruler 📏"), ("الميزان ⚖️", "Scale ⚖️"), ("السّاعة ⏰", "Clock ⏰")], 0, 2)])
    lesson("قياس الزّمن", "Measuring time", "نتعرّف على السّاعة والأوقات: صباح ومساء.", "Clocks, morning and evening.", "time",
           [["text", "نستخدم السّاعة لنعرف الوقت. نذهب إلى المدرسة صباحًا وننام ليلًا.", "We go to school in the morning and sleep at night."]],
           [scene("home", "noor", "الشّمس طلعت، صباح الخير!", "The sun is up, good morning!", {"type": "emoji", "value": "🌅"}),
            scene("home", "owl", "السّاعة تخبرنا بالوقت.", "The clock tells the time.", {"type": "emoji", "value": "⏰"})],
           [q("متى نذهب إلى المدرسة؟", "When do we go to school?", [("صباحًا 🌅", "Morning 🌅"), ("ليلًا 🌙", "Night 🌙")], 0, 1),
            q("ماذا نستخدم لمعرفة الوقت؟", "What tells the time?", [("السّاعة ⏰", "Clock ⏰"), ("المسطرة 📏", "Ruler 📏"), ("الكتاب 📕", "Book 📕")], 0, 1),
            q("أيّ وقتٍ أطول: يومٌ أم ساعة؟", "Which is longer: a day or an hour?", [("اليوم", "A day"), ("السّاعة", "An hour")], 0, 2)])
    return out


# ======================================================================= English for Palestine 1A
EN_UNITS = [
    ("Hello!", "مرحبًا!", "greeting", [("hello", "👋"), ("hi", "🙋"), ("goodbye", "👋🏽"), ("good morning", "🌅"), ("good afternoon", "🌤️")],
     "What's your name? My name's Tala."),
    ("Let's eat!", "هيّا نأكل!", "food", [("nut", "🥜"), ("olive", "🫒"), ("melon", "🍈"), ("date", "🌴"), ("egg", "🥚"), ("bread", "🍞"), ("cheese", "🧀")],
     "one, two, three"),
    ("Animals", "الحيوانات", "animals", [("insect", "🐞"), ("goat", "🐐"), ("rabbit", "🐰"), ("cat", "🐱"), ("lion", "🦁"), ("zebra", "🦓"), ("dog", "🐶")],
     "four, five, six"),
    ("My body", "جسمي", "body", [("head", "🧑"), ("hand", "✋"), ("finger", "☝️"), ("leg", "🦵"), ("face", "🙂"), ("nose", "👃"), ("mouth", "👄")],
     "seven, eight, nine, ten"),
    ("My classroom", "صفّي", "classroom", [("board", "🟩"), ("teacher", "🧑‍🏫"), ("pencil", "✏️"), ("book", "📕"), ("bag", "🎒"), ("desk", "🪑")],
     "What's this? It's a pencil."),
    ("My family", "عائلتي", "family", [("Mum", "👩"), ("Dad", "👨"), ("sister", "👧"), ("brother", "👦"), ("baby", "👶")],
     "Who's this? This is my brother."),
    ("Let's drink!", "هيّا نشرب!", "drinks", [("water", "💧"), ("milk", "🥛"), ("tea", "🍵"), ("coffee", "☕"), ("apple juice", "🧃"), ("orange juice", "🍊")],
     "What's this? It's water."),
]
AR_GLOSS = {"hello": "مرحبًا", "hi": "أهلًا", "goodbye": "مع السّلامة", "good morning": "صباح الخير", "good afternoon": "مساء الخير",
            "nut": "جوزة", "olive": "زيتونة", "melon": "شمّام", "date": "تمرة", "egg": "بيضة", "bread": "خبز", "cheese": "جبنة",
            "insect": "حشرة", "goat": "ماعز", "rabbit": "أرنب", "cat": "قطّة", "lion": "أسد", "zebra": "حمار وحشيّ", "dog": "كلب",
            "head": "رأس", "hand": "يد", "finger": "إصبع", "leg": "رِجل", "face": "وجه", "nose": "أنف", "mouth": "فم",
            "board": "لوح", "teacher": "معلّم", "pencil": "قلم رصاص", "book": "كتاب", "bag": "حقيبة", "desk": "طاولة",
            "Mum": "أمّي", "Dad": "أبي", "sister": "أخت", "brother": "أخ", "baby": "طفل رضيع",
            "water": "ماء", "milk": "حليب", "tea": "شاي", "coffee": "قهوة", "apple juice": "عصير تفّاح", "orange juice": "عصير برتقال"}


def english_lessons() -> list[dict]:
    rnd = random.Random(303)
    out = []
    for n, (title, title_ar, code, words, pattern) in enumerate(EN_UNITS, start=1):
        qs = []
        for k, (w, e) in enumerate(words[:5]):
            others = [x for x, _ in words if x != w]
            opts, ans = shuffled([(w, w)] + [(o, o) for o in rnd.sample(others, 2)], 0, rnd)
            qs.append(q(f"اختر الكلمة المناسبة للصّورة: {e}", f"Choose the word: {e}", opts, ans, 1 + k // 3))
        out.append({
            "title_ar": f"الوحدة {n}: {title_ar}", "title_en": f"Unit {n}: {title}",
            "summary_ar": "كلمات الوحدة: " + "، ".join(f"{w}" for w, _ in words), "summary_en": "Words: " + ", ".join(w for w, _ in words),
            "skill": [f"en_{code}", f"مفردات {title_ar}", f"{title} words"],
            "contents": [["text", "  ".join(f"{e} {w} = {AR_GLOSS.get(w, '')}" for w, e in words), "  ".join(f"{e} {w}" for w, e in words)],
                         ["example", pattern, pattern],
                         ["tip", "Listen, point and say every word.", "Listen, point and say every word."]],
            "scenes": [["🔤", title, title]],
            "cartoon": [scene("classroom", "owl", f"Hello! Unit {n}: {title}", f"Hello! Unit {n}: {title}", {"type": "text", "value": title})]
            + [scene("garden" if k % 2 else "classroom", "noor" if k % 2 else "sami", w.capitalize() + "!", w.capitalize() + "!",
                     {"type": "word", "value": w, "emoji": e}) for k, (w, e) in enumerate(words)]
            + [scene("classroom", "owl", pattern, pattern, {"type": "text", "value": pattern})],
            "questions": qs,
        })
    return out


# ======================================================================= Islamic Education (written for PalMind)
ISLAMIC = [
    ("الوحدة الأولى: اللّه تعالى ربّي", [
        ("أبدأُ باسم اللّه", "نقول «بسم اللّه» قبل الأكل والشّرب والدّراسة وكلّ عملٍ نافع.",
         [("ماذا نقول قبل أن نأكل؟", ["بسم اللّه", "مع السّلامة", "صباح الخير"], 0),
          ("متى نقول بسم اللّه؟", ["قبل أن نبدأ عملًا نافعًا", "بعد أن ننام فقط", "لا نقولها"], 0)], "🍽️"),
        ("أقرأُ القرآن الكريم", "القرآن الكريم كلام اللّه، نقرؤه بأدبٍ ونحن طاهرون، ونستمع إليه بانتباه.",
         [("القرآن الكريم هو:", ["كلام اللّه", "قصّة قصيرة", "كتاب ألعاب"], 0),
          ("كيف نستمع إلى القرآن؟", ["بانتباهٍ وهدوء", "ونحن نلعب", "ونحن نصرخ"], 0)], "📗"),
        ("سورة الفاتحة", "سورة الفاتحة أوّل سورة في القرآن الكريم، وعدد آياتها سبع، ونقرؤها في كلّ صلاة.",
         [("ما أوّل سورة في القرآن الكريم؟", ["الفاتحة", "النّاس", "الفيل"], 0),
          ("كم عدد آيات سورة الفاتحة؟", ["سبع", "ثلاث", "عشر"], 0)], "📖"),
        ("أُحبُّ خالقي", "اللّه خلقنا وخلق كلّ شيء: الشّمس والقمر والأشجار والحيوانات، فنحبّه ونشكره.",
         [("من خلق الشّمس والقمر؟", ["اللّه تعالى", "الإنسان", "لا أحد"], 0),
          ("كيف نشكر اللّه؟", ["نقول الحمد للّه", "نغضب", "ننسى"], 0)], "🌞"),
        ("سورة الإخلاص", "سورة الإخلاص تعلّمنا أنّ اللّه واحد أحد، لم يلد ولم يولد.",
         [("سورة الإخلاص تعلّمنا أنّ اللّه:", ["واحد أحد", "اثنان", "مثل البشر"], 0)], "☝️"),
    ]),
    ("الوحدة الثّانية: رسولنا الحبيب ﷺ", [
        ("اسم الرّسول ﷺ ونسبه", "رسولنا هو محمّد بن عبد اللّه بن عبد المطّلب ﷺ، وأمّه آمنة بنت وهب.",
         [("ما اسم رسولنا ﷺ؟", ["محمّد", "إبراهيم", "يوسف"], 0),
          ("ما اسم أمّ الرّسول ﷺ؟", ["آمنة", "حليمة", "خديجة"], 0)], "🕋"),
        ("مولد الرّسول ﷺ", "وُلد الرّسول ﷺ في مكّة المكرّمة في عام الفيل.",
         [("أين وُلد الرّسول ﷺ؟", ["مكّة المكرّمة", "القدس", "دمشق"], 0),
          ("في أيّ عامٍ وُلد الرّسول ﷺ؟", ["عام الفيل", "عام الحزن", "عام الوفود"], 0)], "🌙"),
        ("سورة الفيل", "سورة الفيل تحكي كيف حمى اللّه الكعبة من أصحاب الفيل.",
         [("سورة الفيل تحكي عن حماية:", ["الكعبة", "البحر", "الجبل"], 0)], "🐘"),
    ]),
    ("الوحدة الثّالثة: ديني أخلاقي", [
        ("أُسرتي", "أُسرتي: أمّي وأبي وأختي وأخي. أحترمهم وأساعدهم وأطيعُ والديّ.",
         [("كيف أعامل والديّ؟", ["أطيعهما وأحترمهما", "أرفع صوتي عليهما", "لا أساعدهما"], 0)], "👨‍👩‍👧‍👦"),
        ("مدرستي", "أحافظ على نظافة مدرستي، وأحترم معلّمي وزملائي.",
         [("ماذا أفعل بالورقة الملقاة في الصّفّ؟", ["أضعها في سلّة المهملات", "أتركها", "أرمي غيرها"], 0)], "🏫"),
        ("أُحبُّ الرّياضة", "الرّياضة تقوّي جسمي، والإسلام يحبّ المؤمن القويّ.",
         [("الرّياضة تجعل جسمي:", ["قويًّا", "ضعيفًا", "مريضًا"], 0)], "⚽"),
    ]),
    ("الوحدة الرّابعة: ديني حياتي", [
        ("حبُّ النّاس", "المسلم يحبّ النّاس، يبتسم في وجوههم ويساعدهم.",
         [("الابتسامة في وجه أخي:", ["صدقة جميلة", "عيب", "لا فائدة منها"], 0)], "😊"),
        ("ما أجمل الكون!", "خلق اللّه كونًا جميلًا: سماءً وبحارًا وجبالًا، فنحافظ عليه.",
         [("من خلق الكون الجميل؟", ["اللّه تعالى", "الإنسان", "الحيوانات"], 0)], "🌍"),
        ("سورة النّاس", "سورة النّاس آخر سورة في القرآن الكريم، نستعيذ فيها باللّه.",
         [("ما آخر سورة في القرآن الكريم؟", ["النّاس", "الفاتحة", "الإخلاص"], 0)], "🤲"),
    ]),
]

NATIONAL = [
    ("الوحدة الأولى: أنا طفل", [
        ("الحواسّ الخمس", "لي خمس حواسّ: أرى بعينيّ، وأسمع بأذنيّ، وأشمّ بأنفي، وأتذوّق بلساني، وألمس بيديّ.",
         [("بماذا نرى؟", ["العين 👁️", "الأذن 👂", "الأنف 👃"], 0), ("بماذا نسمع؟", ["الأذن 👂", "اللّسان 👅", "اليد ✋"], 0),
          ("كم عدد الحواسّ؟", ["خمس", "ثلاث", "عشر"], 0)], "👁️"),
        ("أنا وأُسرتي", "أعيش مع أسرتي في بيتٍ واحد، نتعاون ونحبّ بعضنا.", [("أفراد الأسرة يتعاملون بـ:", ["الحبّ والتّعاون", "الشّجار", "الأنانيّة"], 0)], "👨‍👩‍👧"),
        ("زيارة إلى بيت جدّي", "نزور جدّي وجدّتي ونستمع إلى حكاياتهما ونساعدهما.", [("ماذا نفعل عند زيارة جدّي؟", ["نساعده ونحترمه", "نزعجه", "نصرخ"], 0)], "👴"),
    ]),
    ("الوحدة الثّانية: أنا مواطن", [
        ("أنا ومدرستي", "في مدرستي صفوف ومكتبة وساحة، أتعلّم وألعب مع زملائي.", [("أين نستعير الكتب؟", ["المكتبة", "السّاحة", "المقصف"], 0)], "🏫"),
        ("أنا ومجتمعي", "في مجتمعي أشخاص يخدموننا: الطّبيب والمعلّم والشّرطيّ والمزارع.", [("من يعالج المرضى؟", ["الطّبيب", "المزارع", "النّجّار"], 0)], "🧑‍⚕️"),
        ("أنا فلسطينيّ", "أنا فلسطينيّ، أحبّ وطني فلسطين، وعَلَمها ألوانه: الأسود والأبيض والأخضر والأحمر، وعاصمتها القدس.",
         [("ما عاصمة فلسطين؟", ["القدس", "غزّة", "نابلس"], 0), ("كم لونًا في العلم الفلسطينيّ؟", ["أربعة", "ثلاثة", "لونان"], 0)], "🇵🇸"),
    ]),
    ("الوحدة الثّالثة: بيئتي جميلة", [
        ("أكتشفُ بيئتي", "في بيئتي نباتات وحيوانات وماء وهواء وتربة، وأحافظ عليها.", [("كيف أحافظ على بيئتي؟", ["لا أرمي النّفايات", "أقطع الأشجار", "أهدر الماء"], 0)], "🌳"),
        ("أتنفّس هواءً نظيفًا", "نحتاج الهواء لنتنفّس، والأشجار تساعد على تنظيفه، والدّخان يلوّثه.", [("ما الّذي يلوّث الهواء؟", ["الدّخان", "الأشجار", "الأزهار"], 0)], "💨"),
        ("في بيتنا بئرُ ماء", "نجمع ماء المطر في البئر، ونستعمل الماء بحكمة ولا نهدره.", [("كيف نحافظ على الماء؟", ["نغلق الصّنبور بعد الاستعمال", "نتركه مفتوحًا", "نلعب به"], 0)], "💧"),
        ("تربة بلادي خصبة", "تربة فلسطين خصبة، نزرع فيها الزّيتون والقمح والخضار.", [("ماذا نزرع في تربة بلادي؟", ["الزّيتون والقمح", "الحجارة", "البلاستيك"], 0)], "🫒"),
    ]),
]


def _written_lessons(units, code_prefix, bg, rnd) -> list[dict]:
    out = []
    n = 0
    for unit, lessons in units:
        for title, text, questions, emoji in lessons:
            n += 1
            qs = []
            for prompt, opts, ans in questions:
                o, a = shuffled([(x, x) for x in opts], ans, rnd)
                qs.append(q(prompt, prompt, o, a, 1))
            out.append({
                "title_ar": title, "title_en": title, "summary_ar": f"{unit} - {text}", "summary_en": unit,
                "skill": [f"{code_prefix}_{n}", title, title],
                "contents": [["text", text, text], ["tip", f"من {unit}", unit]],
                "scenes": [[emoji, title, title]],
                "cartoon": [scene(bg, "owl", f"درسنا اليوم: {title}.", title, {"type": "emoji", "value": emoji}),
                            scene(bg, "noor", text, text, {"type": "emoji", "value": emoji}),
                            scene(bg, "sami", "فهمت! هيّا نجيب عن الأسئلة.", "Got it! Let's answer the questions.", {"type": "text", "value": title})],
                "questions": qs,
            })
    return out


def islamic_lessons() -> list[dict]:
    return _written_lessons(ISLAMIC, "isl", "mosque", random.Random(404))


def national_lessons() -> list[dict]:
    return _written_lessons(NATIONAL, "nat", "city", random.Random(505))


def lessons_for(code: str) -> list[dict]:
    return {"arabic": arabic_letter_lessons, "math": math_lessons, "english": english_lessons,
            "islamic": islamic_lessons, "national": national_lessons}[code]()


# ======================================================================= memorisation texts (تسميع)
# kind "quran": never read aloud by a synthetic voice; teachers upload a recorded recitation.
RECITATIONS = [
    {"subject": "islamic", "lesson": "سورة الفاتحة", "kind": "quran", "title": "سورة الفاتحة", "source": "القرآن الكريم",
     "lines": ["بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ", "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", "الرَّحْمَنِ الرَّحِيمِ",
               "مَالِكِ يَوْمِ الدِّينِ", "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ", "اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ",
               "صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ"]},
    {"subject": "islamic", "lesson": "سورة الإخلاص", "kind": "quran", "title": "سورة الإخلاص", "source": "القرآن الكريم",
     "lines": ["قُلْ هُوَ اللَّهُ أَحَدٌ", "اللَّهُ الصَّمَدُ", "لَمْ يَلِدْ وَلَمْ يُولَدْ", "وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ"]},
    {"subject": "islamic", "lesson": "سورة الفيل", "kind": "quran", "title": "سورة الفيل", "source": "القرآن الكريم",
     "lines": ["أَلَمْ تَرَ كَيْفَ فَعَلَ رَبُّكَ بِأَصْحَابِ الْفِيلِ", "أَلَمْ يَجْعَلْ كَيْدَهُمْ فِي تَضْلِيلٍ",
               "وَأَرْسَلَ عَلَيْهِمْ طَيْرًا أَبَابِيلَ", "تَرْمِيهِمْ بِحِجَارَةٍ مِنْ سِجِّيلٍ", "فَجَعَلَهُمْ كَعَصْفٍ مَأْكُولٍ"]},
    {"subject": "islamic", "lesson": "سورة النّاس", "kind": "quran", "title": "سورة النّاس", "source": "القرآن الكريم",
     "lines": ["قُلْ أَعُوذُ بِرَبِّ النَّاسِ", "مَلِكِ النَّاسِ", "إِلَهِ النَّاسِ", "مِنْ شَرِّ الْوَسْوَاسِ الْخَنَّاسِ",
               "الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ", "مِنَ الْجِنَّةِ وَالنَّاسِ"]},
    {"subject": "arabic", "lesson": None, "kind": "poem", "title": "نشيد مدرستي", "source": "سليمان العيسى",
     "lines": ["نَشيدُ النّورِ في شَفَتي ... تَعيشُ تَعيشُ مَدْرَسَتي", "أُحِبُّ مُعَلِّمي الغالي ... أُحِبُّكِ يا مُعَلِّمَتي",
               "أَرى عَلَمي أَرى وَطَني ... أَرى الدُّنيا بِمَدْرَسَتي", "وَيَكْبُرُ يَكْبُرُ العُصْفورُ ... مِنْ سَنَةٍ إِلى سَنَةِ",
               "وَيَهْتِفُ بِاسْمِ أُمَّتِنا ... كَلامُ اللّهِ في لُغَتي", "نَشيدُ النّورِ في شَفَتي ... تَعيشُ تَعيشُ مَدْرَسَتي"]},
    {"subject": "arabic", "lesson": None, "kind": "poem", "title": "الفلّاح", "source": "أسعد الدّيري",
     "lines": ["صَباحُ الْخَيْرِ يا فَلّاحْ ... صَباحُ الْحَقْلِ وَالْأَفْراحْ", "صَباحُ سَنابِلِ الْقَمْحِ الَّتي ... تَغْفو عَلى الْبَيْدَرْ",
               "صَباحُ الزَّهْرِ إِذْ يَنْمو ... وَيُعْطي غَلَّةً أَكْبَرْ", "صَباحُ الْخَيْرِ يا رَمْزاً ... لِمَجْدِ الْأُمَّةِ الْعالي",
               "صَباحٌ مُشْرِقٌ أَبَداً ... يُعانِقُ رَمْلَنا الْغالي"]},
    {"subject": "arabic", "lesson": None, "kind": "poem", "title": "أفديك يا وطني", "source": "لغتنا الجميلة",
     "lines": ["أَفْديكَ يا وَطَني ... يا دُرَّةَ الْأُمَمِ", "فَالْأَرْضُ نَزْرَعُها ... حُبّاً مِنَ القِدَمِ",
               "وَالْقُدْسُ نَحْرُسُها ... بِالْعَيْنِ وَالْهِمَمِ", "وَبِلادُنا تَحْيا ... مَرْفوعَةَ الْعَلَمِ"]},
    {"subject": "arabic", "lesson": None, "kind": "poem", "title": "أُمّي وَأَبي", "source": "لغتنا الجميلة",
     "lines": ["أُمّي وَأَبي ... أَغْلى النَّسَبِ", "وَهُما عَوْني ... عِنْدَ الطَّلَبِ", "أُمّي وَأَبي ... أَغْلى النّاسِ",
               "وَهُما تاجٌ ... فَوْقَ الرّاسِ", "أُمّي وَأَبي ... أُمّي وَأَبي"]},
    {"subject": "math", "lesson": None, "kind": "text", "title": "أعدّ من واحد إلى عشرة", "source": "الرياضيات",
     "lines": ["واحِد، اثْنان، ثَلاثَة", "أَرْبَعَة، خَمْسَة، سِتَّة", "سَبْعَة، ثَمانِيَة، تِسْعَة، عَشَرَة"]},
    {"subject": "english", "lesson": None, "kind": "text", "title": "Numbers 1-10", "source": "English for Palestine",
     "lines": ["one, two, three", "four, five, six", "seven, eight, nine, ten"]},
    {"subject": "english", "lesson": None, "kind": "text", "title": "My family", "source": "English for Palestine",
     "lines": ["Mum, Dad", "sister, brother", "baby and me"]},
    {"subject": "national", "lesson": "الحواسّ الخمس", "kind": "text", "title": "حواسّي الخمس", "source": "التنشئة الوطنية",
     "lines": ["أَرى بِعَيْنَيَّ", "أَسْمَعُ بِأُذُنَيَّ", "أَشُمُّ بِأَنْفي", "أَتَذَوَّقُ بِلِساني", "أَلْمِسُ بِيَدَيَّ"]},
]
