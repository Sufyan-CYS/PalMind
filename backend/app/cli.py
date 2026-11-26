"""Command-line tools.

    python -m app.cli seed                 # load the curriculum seed data (idempotent)
    python -m app.cli create-admin         # create an admin; asks for the password securely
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
    seen, out = set(), []
    for t in lines:
        if t not in seen:
            seen.add(t)
            out.append(t)
    return out


def voice_bake() -> None:
    from app.services import cloud_voice, voice_service
    if not cloud_voice.configured():
        sys.exit("Set PALMIND_ELEVENLABS_API_KEY and PALMIND_ELEVENLABS_VOICE_ID in .env first.")
    lines = fixed_lines()
    done = 0
    for i, line in enumerate(lines, 1):
        spoken = voice_service.prepare_speech_text(line, "ar")
        if cloud_voice.stored(spoken, "ar"):
            continue
        try:
            cloud_voice.speak(spoken, "ar")
            done += 1
        except cloud_voice.CloudVoiceError as e:
            sys.exit(f"Stopped at line {i}/{len(lines)}: {e}")
        if i % 20 == 0:
            print(f"{i}/{len(lines)}")
    print(f"{done} new lines stored ({len(lines)} fixed lines in total) in {cloud_voice.STORE_DIR}")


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
