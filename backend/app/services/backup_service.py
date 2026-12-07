"""Backups of the school's database (students, progress, everything).

* automatic: at start-up and then once a day while PalMind runs (keeps the newest 14),
* manual: "copy now", download, or straight onto a USB stick,
* restore: from a backup file; the current data is backed up first, so nothing is lost by mistake.

Copies are made with SQLite's online backup API, so they are consistent even while PalMind is in use.
Passwords are salted hashes that do not depend on the secret key, so a database copy alone restores
every account.
"""
from __future__ import annotations

import os
import re
import shutil
import sqlite3
import string
import sys
import threading
import time
from contextlib import closing
from datetime import datetime
from pathlib import Path

from app.core.config import DATA_DIR, settings

BACKUP_DIR = Path(os.getenv("PALMIND_BACKUP_DIR") or DATA_DIR / "backups")
KEEP_PER_KIND = 14
AUTO_EVERY_S = 24 * 3600
NAME_RE = re.compile(r"^palmind-\d{8}-\d{6}-(auto|manual|before-restore)\.db$")
USB_FOLDER = "PalMind-Backups"
_lock = threading.Lock()


class BackupError(ValueError):
    pass


def db_path() -> Path:
    url = settings.database_url
    if not url.startswith("sqlite:///") or ":memory:" in url:
        raise BackupError("Backups work with the built-in SQLite database only.")
    return Path(url.replace("sqlite:///", ""))


def _info(p: Path) -> dict:
    st = p.stat()
    return {"name": p.name, "kind": NAME_RE.match(p.name).group(1), "bytes": st.st_size,
            "created_at": datetime.fromtimestamp(st.st_mtime).isoformat(timespec="seconds")}


def list_backups() -> list[dict]:
    if not BACKUP_DIR.exists():
        return []
    files = [p for p in BACKUP_DIR.iterdir() if NAME_RE.match(p.name)]
    return [_info(p) for p in sorted(files, key=lambda p: p.name, reverse=True)]


def _copy_db(src: Path, dst: Path) -> None:
    """Consistent copy of a live SQLite database (works with WAL and open connections)."""
    tmp = dst.with_suffix(".part")
    tmp.unlink(missing_ok=True)
    _sqlite_copy(src, tmp)
    tmp.replace(dst)


def _sqlite_copy(src: Path, dst: Path) -> None:
    # sqlite3's "with" only commits; the connections must be closed or Windows keeps the files locked
    with closing(sqlite3.connect(src)) as s, closing(sqlite3.connect(dst)) as d:
        s.backup(d)


def _prune(kind: str) -> None:
    old = [p for p in BACKUP_DIR.iterdir() if NAME_RE.match(p.name) and p.name.endswith(f"-{kind}.db")]
    for p in sorted(old, key=lambda p: p.name, reverse=True)[KEEP_PER_KIND:]:
        p.unlink(missing_ok=True)


def create_backup(kind: str = "manual") -> dict:
    with _lock:
        BACKUP_DIR.mkdir(parents=True, exist_ok=True)
        while True:
            dst = BACKUP_DIR / f"palmind-{datetime.now():%Y%m%d-%H%M%S}-{kind}.db"
            if not dst.exists():
                break
            time.sleep(1)  # two backups in the same second
        _copy_db(db_path(), dst)
        _prune(kind)
        return _info(dst)


def backup_file(name: str) -> Path:
    if not NAME_RE.match(name):
        raise BackupError("Unknown backup")
    p = (BACKUP_DIR / name).resolve()
    if p.parent != BACKUP_DIR.resolve() or not p.exists():
        raise BackupError("Unknown backup")
    return p


def last_auto() -> dict | None:
    return next((b for b in list_backups() if b["kind"] == "auto"), None)


def _schema_version(conn: sqlite3.Connection) -> str | None:
    try:
        row = conn.execute("SELECT version_num FROM alembic_version").fetchone()
    except sqlite3.DatabaseError:
        return None
    return row[0] if row else None


def check_file(path: Path) -> dict:
    """Make sure a file is a healthy PalMind database of the same version before restoring it."""
    try:
        with open(path, "rb") as fh:
            if fh.read(16) != b"SQLite format 3\x00":
                raise BackupError("This is not a PalMind backup file.")
        conn = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
        try:
            if conn.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise BackupError("The backup file is damaged.")
            tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if not {"users", "alembic_version", "student_profiles"} <= tables:
                raise BackupError("This is not a PalMind backup file.")
            version = _schema_version(conn)
            students = conn.execute("SELECT COUNT(*) FROM users WHERE role='student'").fetchone()[0]
        finally:
            conn.close()
    except sqlite3.DatabaseError as e:
        raise BackupError("This is not a PalMind backup file.") from e
    with closing(sqlite3.connect(db_path())) as live:
        current = _schema_version(live)
    if version != current:
        raise BackupError(f"This backup was made by a different PalMind version ({version}); this one is {current}.")
    return {"students": students, "version": version}


class PasswordNeeded(BackupError):
    pass


def restore(path: Path, password: str | None = None) -> dict:
    """Replace all data with a backup file (decrypted first if it is an encrypted .enc copy).
    The current data is saved first as a 'before-restore' backup."""
    if is_encrypted(path):
        if not password:
            raise PasswordNeeded("This backup is encrypted: enter its password.")
        plain = path.with_name(path.name + ".plain")
        plain.write_bytes(decrypt_bytes(path.read_bytes(), password))
        try:
            return restore(plain)
        finally:
            plain.unlink(missing_ok=True)
    facts = check_file(path)
    safety = create_backup("before-restore")
    with _lock:
        _sqlite_copy(path, db_path())
        from app.database.session import engine
        engine.dispose()  # pooled connections must not keep pages of the old data
    return {**facts, "safety_backup": safety["name"]}


# ------------------------------------------------------------------ USB sticks
def usb_drives() -> list[dict]:
    """Removable drives plugged into this computer (Windows drive letters, /media on Linux)."""
    found: list[dict] = []
    if sys.platform == "win32":
        import ctypes
        k32 = ctypes.windll.kernel32
        mask = k32.GetLogicalDrives()
        for i, letter in enumerate(string.ascii_uppercase):
            root = f"{letter}:\\"
            if mask >> i & 1 and k32.GetDriveTypeW(root) == 2:  # DRIVE_REMOVABLE
                try:
                    free = shutil.disk_usage(root).free
                except OSError:
                    continue  # card reader without a card
                found.append({"path": root, "label": f"{letter}:", "free_bytes": free})
    else:
        for base in (Path("/media"), Path("/run/media")):
            if base.exists():
                for mount in base.glob("*/*"):
                    if mount.is_dir() and os.path.ismount(mount):
                        found.append({"path": str(mount), "label": mount.name, "free_bytes": shutil.disk_usage(mount).free})
    return found


# ------------------------------------------------------------------ password-encrypted copies
# A USB stick can be lost, and a backup holds every child's data, so copies on a stick are encrypted:
# AES-256-GCM with a key from the password (scrypt). Wrong password or a changed file -> refused.
ENC_MAGIC = b"PALMIND-ENC1\n"
MIN_PASSWORD = 8


def _key(password: str, salt: bytes) -> bytes:
    from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
    return Scrypt(salt=salt, length=32, n=2**15, r=8, p=1).derive(password.encode("utf-8"))


def encrypt_bytes(data: bytes, password: str) -> bytes:
    import os as _os

    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    if len(password) < MIN_PASSWORD:
        raise BackupError(f"The backup password must be at least {MIN_PASSWORD} characters.")
    salt, nonce = _os.urandom(16), _os.urandom(12)
    return ENC_MAGIC + salt + nonce + AESGCM(_key(password, salt)).encrypt(nonce, data, ENC_MAGIC)


def is_encrypted(path: Path) -> bool:
    with open(path, "rb") as fh:
        return fh.read(len(ENC_MAGIC)) == ENC_MAGIC


def decrypt_bytes(blob: bytes, password: str) -> bytes:
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    if not blob.startswith(ENC_MAGIC):
        raise BackupError("This backup is not encrypted.")
    body = blob[len(ENC_MAGIC):]
    salt, nonce, ct = body[:16], body[16:28], body[28:]
    try:
        return AESGCM(_key(password, salt)).decrypt(nonce, ct, ENC_MAGIC)
    except InvalidTag as e:
        raise BackupError("Wrong password, or the file was changed.") from e


def copy_to_usb(name: str, drive: str, password: str | None = None) -> dict:
    """Copy a backup onto a USB stick; with a password (recommended) the copy is encrypted (.db.enc)."""
    src = backup_file(name)
    if drive not in {d["path"] for d in usb_drives()}:
        raise BackupError("That USB stick is not plugged in any more.")
    folder = Path(drive) / USB_FOLDER
    folder.mkdir(exist_ok=True)
    if password:
        dst = folder / f"{src.name}.enc"
        blob = encrypt_bytes(src.read_bytes(), password)
        dst.write_bytes(blob)
        if dst.read_bytes() != blob:
            raise BackupError("The copy on the USB stick is incomplete.")
        return {"path": str(dst), "bytes": dst.stat().st_size, "encrypted": True}
    dst = folder / src.name
    shutil.copy2(src, dst)
    if dst.stat().st_size != src.stat().st_size:
        raise BackupError("The copy on the USB stick is incomplete.")
    return {"path": str(dst), "bytes": dst.stat().st_size, "encrypted": False}


# ------------------------------------------------------------------ automatic backups
def _auto_due() -> bool:
    last = last_auto()
    if not last:
        return True
    return time.time() - datetime.fromisoformat(last["created_at"]).timestamp() >= AUTO_EVERY_S


def _auto_loop() -> None:
    time.sleep(30)  # let start-up (migrations, seed) finish first
    while True:
        try:
            if _auto_due():
                create_backup("auto")
        except Exception as e:  # noqa: BLE001 - a failed backup must never stop PalMind
            print(f"  backup: automatic backup failed -> {e}")
        time.sleep(3600)


def start_auto_backups() -> None:
    if os.getenv("PALMIND_AUTO_BACKUP", "1") != "1":
        return
    try:
        db_path()
    except BackupError:
        return
    threading.Thread(target=_auto_loop, daemon=True, name="palmind-backup").start()
