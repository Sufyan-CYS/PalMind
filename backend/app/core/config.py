"""Application settings.

Everything is configurable via environment variables (prefix ``PALMIND_``) so the
same code runs on a single laptop, on a school LAN server, or in tests.
No setting requires an internet / cloud service.
"""
from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

# PalMind/ (repository root) -> backend/app/core/config.py is 3 levels below it
# (the portable server sets PALMIND_ROOT to the folder next to PalMind.exe)
ROOT_DIR = Path(os.getenv("PALMIND_ROOT") or Path(__file__).resolve().parents[3])


def _load_dotenv(path: Path) -> None:
    """Read KEY=VALUE lines from the git-ignored .env file (real environment variables win)."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


if not os.getenv("PALMIND_NO_DOTENV"):
    _load_dotenv(ROOT_DIR / ".env")
DATA_DIR = ROOT_DIR / "data"
DB_DIR = DATA_DIR / "database"
CONTENT_DIR = DATA_DIR / "content"
MEDIA_DIR = Path(os.getenv("PALMIND_MEDIA_DIR", str(CONTENT_DIR / "media")))
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"
MODELS_DIR = DATA_DIR / "models"
CACHE_DIR = DATA_DIR / "cache"

# Local AI services (all optional - PalMind falls back to rule-based behaviour without them)
OLLAMA_URL = os.getenv("PALMIND_OLLAMA_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("PALMIND_OLLAMA_MODEL", "qwen2.5:7b")  # use qwen2.5:3b on weaker servers
OLLAMA_VISION_MODEL = os.environ.get("PALMIND_OLLAMA_VISION_MODEL", "gemma3:4b")
OLLAMA_TIMEOUT = int(os.getenv("PALMIND_OLLAMA_TIMEOUT", "90"))

# Optional online narrator voice (ElevenLabs). Without a key PalMind uses the offline Piper voice.
ELEVENLABS_API_KEY = os.getenv("PALMIND_ELEVENLABS_API_KEY", "")
ELEVENLABS_VOICE_ID = os.getenv("PALMIND_ELEVENLABS_VOICE_ID", "")
ELEVENLABS_MODEL = os.getenv("PALMIND_ELEVENLABS_MODEL", "eleven_v4")
# Free alternative: a local Levantine narrator (tools/leva_server.py, Leva-TTS) on this machine.
LOCAL_NARRATOR_URL = os.getenv("PALMIND_LOCAL_NARRATOR_URL", "").rstrip("/")
LOCAL_NARRATOR_VOICE = os.getenv("PALMIND_LOCAL_NARRATOR_VOICE", "leva")
# replay a narrator's stored lines (data/content/voice) without running its server, e.g. "Saad" in the desktop app
STORED_VOICE = os.getenv("PALMIND_STORED_VOICE", "")

# PalMind covers grades 1-6 (one city building per grade; six more buildings are game halls).
MAX_GRADE = 6
GAME_HALLS = 6


def _load_secret_key() -> str:
    """Return the JWT signing key.

    Priority: env var -> key file on disk -> generate a new random key and persist it
    (file is git-ignored). The key is never hard-coded in source.
    """
    env_key = os.getenv("PALMIND_SECRET_KEY")
    if env_key:
        return env_key
    key_file = DB_DIR / ".secret_key"
    if key_file.exists():
        return key_file.read_text(encoding="utf-8").strip()
    DB_DIR.mkdir(parents=True, exist_ok=True)
    key = secrets.token_urlsafe(48)
    key_file.write_text(key, encoding="utf-8")
    return key


@dataclass
class Settings:
    app_name: str = "PalMind API"
    database_url: str = field(
        default_factory=lambda: os.getenv(
            "PALMIND_DATABASE_URL", f"sqlite:///{(DB_DIR / 'palmind.db').as_posix()}"
        )
    )
    secret_key: str = field(default_factory=_load_secret_key)
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = int(os.getenv("PALMIND_TOKEN_MINUTES", "480"))
    cookie_name: str = "palmind_session"
    cookie_secure: bool = os.getenv("PALMIND_COOKIE_SECURE", "0") == "1"
    cors_origins: list[str] = field(
        default_factory=lambda: os.getenv(
            "PALMIND_CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173",
        ).split(",")
    )
    max_failed_logins: int = 5
    lockout_minutes: int = 5
    max_upload_mb: int = 200


settings = Settings()
