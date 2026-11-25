"""Command-line tools.

    python -m app.cli seed                 # load the curriculum seed data (idempotent)
    python -m app.cli create-admin         # create an admin; asks for the password securely
    python -m app.cli create-demo-student  # optional demo student (seed data, clearly labelled)
    python -m app.cli download-voice-model # one-time download of the offline speech-to-text model
    python -m app.cli download-tts-voices  # one-time download of the Arabic/English Piper voices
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
    elif args.cmd == "create-demo-student":
        with SessionLocal() as db:
            print(seed_demo_student(db))


if __name__ == "__main__":
    main()
