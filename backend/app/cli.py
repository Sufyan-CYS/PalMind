"""Command-line tools.

    python -m app.cli seed                 # load the curriculum seed data (idempotent)
    python -m app.cli create-admin         # create an admin; asks for the password securely
    python -m app.cli reset-admin-password # new password for an admin who forgot it (asked securely)
    python -m app.cli create-demo-student  # optional demo student (seed data, clearly labelled)
    python -m app.cli download-voice-model # one-time download of the offline speech-to-text model
    python -m app.cli download-tts-voices  # one-time download of the Arabic/English Piper voices
    python -m app.cli voice-list           # ElevenLabs voices in your account (online narrator)
    python -m app.cli voice-sample ID ...  # the same sentences in several voices, to choose one
    python -m app.cli voice-bake           # store the narrator audio of all fixed lines for offline use
"""
from __future__ import annotations

import argparse
import getpass
import os
import sys

from sqlalchemy import select

from app.core.security import hash_secret
from app.database.seed import seed_all, seed_demo_student
from app.database.session import SessionLocal
from app.models import User


def create_admin(username: str, display_name: str, password: str | None) -> None:
    password = password or os.getenv("PALMIND_ADMIN_PASSWORD")
    if not password:
        password = getpass.getpass("Admin password (min 10 chars): ")
        if password != getpass.getpass("Repeat password: "):
            sys.exit("Passwords do not match")
    if len(password) < 10:
        sys.exit("Password must be at least 10 characters")
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.username == username.lower())):
            sys.exit(f"User '{username}' already exists")
        db.add(User(username=username.lower(), display_name=display_name, role="admin",
                    password_hash=hash_secret(password)))
        db.commit()
    print(f"Admin '{username}' created.")


def reset_admin_password(username: str | None = None, password: str | None = None) -> str:
    """Set a new password for an admin who forgot it. Asks for it twice without showing it.

    Needs access to this computer (the database file), so it is as safe as the computer itself.
    Also clears a lock-out after too many wrong attempts. Returns the username.
    """
    from app.models import AdminActivityLog

    with SessionLocal() as db:
        admins = db.scalars(select(User).where(User.role == "admin").order_by(User.id)).all()
        if not admins:
            sys.exit("There is no admin yet: open PalMind (the setup page) or run create-admin.")
        if username:
            user = next((a for a in admins if a.username == username.lower()), None)
            if user is None:
                sys.exit(f"No admin called '{username}'. Admins: {', '.join(a.username for a in admins)}")
        elif len(admins) == 1:
            user = admins[0]
        else:
            print("Admins: " + ", ".join(a.username for a in admins))
            chosen = input("Username to reset: ").strip().lower()
            user = next((a for a in admins if a.username == chosen), None)
            if user is None:
                sys.exit("Unknown username")
        if password is None:
            print(f"New password for '{user.username}' ({user.display_name}) - at least 10 characters, not shown while typing.")
            password = getpass.getpass("New password: ")
            if password != getpass.getpass("Repeat it: "):
                sys.exit("The passwords do not match - nothing changed.")
        if len(password) < 10:
            sys.exit("The password must be at least 10 characters - nothing changed.")
        user.password_hash = hash_secret(password)
        user.failed_login_attempts = 0
        user.locked_until = None
        db.add(AdminActivityLog(admin_user_id=user.id, action="password_reset", entity_type="users",
                                entity_id=user.id, details={"via": "command line"}))
        db.commit()
        print(f"Done: '{user.username}' can log in with the new password.")
        return user.username


def download_tts_voices() -> None:
    """Fetch the Piper voices (~63 MB each) from the official rhasspy/piper-voices repository."""
    import urllib.request
    from app.services.voice_service import PIPER_DIR
    files = {"ar_JO-kareem-medium": "ar/ar_JO/kareem/medium", "en_US-lessac-medium": "en/en_US/lessac/medium"}
    PIPER_DIR.mkdir(parents=True, exist_ok=True)
    for name, folder in files.items():
        for ext in ("onnx", "onnx.json"):
            target = PIPER_DIR / f"{name}.{ext}"
            if target.exists():
                continue
            url = f"https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/{folder}/{name}.{ext}"
            print("downloading", url)
            urllib.request.urlretrieve(url, target)  # noqa: S310 - fixed official URL
    print(f"Voices ready in {PIPER_DIR}")


SAMPLE_LINES = [
    "يا هلا ومرحبا فيك بمدينة بال مايند! اشتقنالك، منيح إنك رجعت.",
    "ولا يهمّك يا بطل، الغلط جزء من التعلّم. يلّا نجرّب كمان مرّة على مهل.",
    "خُد نفس عميق من أنفك… وهلّق انفخ الشمعة بشويش. إنت قوي.",
]


def voice_list() -> None:
    from app.services import cloud_voice
    from app.core.config import ELEVENLABS_API_KEY
    if not ELEVENLABS_API_KEY:
        sys.exit("Put PALMIND_ELEVENLABS_API_KEY in the .env file first (see .env.example).")
    for v in cloud_voice.list_voices():
        labels = ", ".join(f"{k}={x}" for k, x in v["labels"].items())
        print(f"{v['voice_id']}  {v['name']}  [{v['category']}]  {labels}")


def voice_samples(voice_ids: list[str]) -> None:
    from app.core.config import CACHE_DIR
    from app.services import cloud_voice
    out = CACHE_DIR / "voice-samples"
    out.mkdir(parents=True, exist_ok=True)
    for vid in voice_ids:
        for i, line in enumerate(SAMPLE_LINES, 1):
            path = out / f"{vid}_{i}.mp3"
            path.write_bytes(cloud_voice.sample(vid, line))
            print("saved", path)
    print("Listen to the samples, then set PALMIND_ELEVENLABS_VOICE_ID in .env to the best one.")


def fixed_lines() -> list[str]:
    """Lines that never change: guide/support lines, mood replies and lesson cartoon narration.
    Islamic-education lessons are skipped on purpose (Quranic text is never voiced synthetically)."""
    import re
    from app.core.config import ROOT_DIR
    from app.models import EducationalVideo, Lesson, Subject
    lines: list[str] = []
    for rel in ("frontend/src/components/guide/voiceLines.ts", "frontend/src/features/student/support/Wellbeing.tsx",
                "frontend/src/features/student/support/safeCornerContent.ts"):
        src = (ROOT_DIR / rel)
        if src.exists():
            lines += [m for m in re.findall(r"'([^'\n]*[\u0600-\u06FF][^'\n]*)'", src.read_text(encoding="utf-8"))]
    with SessionLocal() as db:
        rows = db.execute(select(EducationalVideo, Subject.code).join(Lesson, Lesson.id == EducationalVideo.lesson_id)
                          .join(Subject, Subject.id == Lesson.subject_id)).all()
        for video, code in rows:
            if code == "islamic":
                continue
            for sc in video.scenes or []:
                t = sc.get("say_ar") or sc.get("text_ar")
                if t:
                    lines.append(t)
    lines += _more_fixed_lines(ROOT_DIR)
    seen, out = set(), []
    for t in lines:
        t = t.strip()
        if t and t not in seen and "${" not in t and len(t) <= 400:
            seen.add(t)
            out.append(t)
    return out


def _more_fixed_lines(root) -> list[str]:
    """Everything else a child can hear: the interface text (spoken when a button is pressed), stories
    (sentences and single words), game words and syllables, lesson titles, questions and their options.
    Islamic education is skipped on purpose (Quranic text is never voiced synthetically)."""
    import re
    from app.models import EducationalGame, Grade, InteractiveActivity, Lesson, Question, Subject
    from app.models.literacy import Story

    arabic = re.compile(r"[؀-ۿ]")
    out: list[str] = []
    src = root / "frontend" / "src"
    if src.exists():
        msgs = src / "i18n" / "messages.ts"
        if msgs.exists():
            ar_part = msgs.read_text(encoding="utf-8").split("export const en", 1)[0]
            out += [m for m in re.findall(r"'([^'\n]+)'", ar_part) if arabic.search(m)]
        for folder in ("components", "features/student", "pages"):
            for f in (src / folder).rglob("*.ts*"):
                text = f.read_text(encoding="utf-8")
                out += [m for m in re.findall(r"'([^'\n]{2,300})'|\"([^\"\n]{2,300})\"", text) for m in m if m and arabic.search(m)]
    with SessionLocal() as db:
        for s in db.scalars(select(Story)):
            sentences = [p.strip() for p in re.split(r"(?<=[.!؟?])\s+", s.text) if p.strip()]
            out += [s.title, *sentences]
            out += [re.sub(r"[.،,!؟?:«»]", "", w) for w in s.text.split()]
        for g in db.scalars(select(EducationalGame).where(EducationalGame.game_type == "phonics")):
            out += [w for w, _, _ in g.config.get("first_letter", [])]
            for w, _, parts in g.config.get("syllables", []):
                out += [w, *parts]
        out += [g.name_ar for g in db.scalars(select(Grade))]
        rows = db.execute(select(Lesson, Subject).join(Subject, Subject.id == Lesson.subject_id)).all()
        out += list({s.name_ar for _, s in rows})
        for lesson, subject in rows:
            if subject.code != "islamic":
                out.append(lesson.title_ar)
        q_rows = db.execute(select(Question, Subject.code)
                            .join(InteractiveActivity, InteractiveActivity.id == Question.activity_id)
                            .join(Lesson, Lesson.id == InteractiveActivity.lesson_id)
                            .join(Subject, Subject.id == Lesson.subject_id)).all()
        for q, code in q_rows:
            if code == "islamic":
                continue
            out.append(q.prompt_ar or "")
            out += [str(o["ar"]) for o in (q.options or []) if isinstance(o, dict) and o.get("ar")]
    return [t for t in out if t and arabic.search(t)]


def voice_bake() -> None:
    from app.services import cloud_voice, voice_service
    import time as _time
    if not cloud_voice.configured():
        sys.exit("Start the local narrator (PALMIND_LOCAL_NARRATOR_URL) or set the ElevenLabs keys in .env first.")
    lines = fixed_lines()
    done, failed = 0, []
    for i, line in enumerate(lines, 1):
        spoken = voice_service.prepare_speech_text(line, "ar")
        if not spoken or cloud_voice.stored(spoken, "ar"):
            continue
        for attempt in range(3):
            try:
                cloud_voice._state["down_until"] = 0.0  # a slow line must not pause the whole run
                cloud_voice.speak(spoken, "ar")
                done += 1
                break
            except cloud_voice.CloudVoiceError as e:
                if attempt == 2:
                    failed.append((line, str(e)))
                _time.sleep(2)
        if i % 25 == 0:
            print(f"{i}/{len(lines)} - {done} new, {len(failed)} failed", flush=True)
    print(f"{done} new lines stored, {len(failed)} failed ({len(lines)} fixed lines in total) in {cloud_voice.STORE_DIR}")
    for line, err in failed[:20]:
        print(f"  failed: {line[:60]} -> {err[:80]}")


def main() -> None:
    # Windows consoles default to cp1252; make Arabic text and emoji printable.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(prog="palmind")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("seed")
    a = sub.add_parser("create-admin")
    a.add_argument("--username", default="admin")
    a.add_argument("--name", default="PalMind Admin")
    a.add_argument("--password", default=None, help="Prefer the interactive prompt or PALMIND_ADMIN_PASSWORD")
    r = sub.add_parser("reset-admin-password", help="set a new password for an admin who forgot it")
    r.add_argument("--username", default=None, help="which admin (asked when there are several)")
    sub.add_parser("create-demo-student")
    v = sub.add_parser("download-voice-model", help="one-time download of the offline speech model")
    v.add_argument("--size", default="small", choices=["tiny", "base", "small"])
    sub.add_parser("download-tts-voices", help="one-time download of the Arabic + English Piper voices")
    sub.add_parser("voice-list", help="list the ElevenLabs voices in your account")
    vs = sub.add_parser("voice-sample", help="speak test sentences with one or more ElevenLabs voices")
    vs.add_argument("voice_ids", nargs="+")
    sub.add_parser("voice-bake", help="store the narrator audio of all fixed lines (works offline afterwards)")
    args = parser.parse_args()

    if args.cmd == "seed":
        with SessionLocal() as db:
            print(seed_all(db))
    elif args.cmd == "create-admin":
        create_admin(args.username, args.name, args.password)
    elif args.cmd == "reset-admin-password":
        reset_admin_password(args.username)
    elif args.cmd == "download-voice-model":
        from app.services.voice_service import download_model
        print(f"Voice model ready in {download_model(args.size)}")
    elif args.cmd == "download-tts-voices":
        download_tts_voices()
    elif args.cmd == "voice-list":
        voice_list()
    elif args.cmd == "voice-sample":
        voice_samples(args.voice_ids)
    elif args.cmd == "voice-bake":
        voice_bake()
    elif args.cmd == "create-demo-student":
        with SessionLocal() as db:
            print(seed_demo_student(db))


if __name__ == "__main__":
    main()
