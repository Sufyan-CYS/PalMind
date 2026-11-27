"""Backups of the school's database: make, list, download, USB copy, restore (with a safety copy)."""
import sqlite3
from contextlib import closing

from app.database.session import SessionLocal
from app.models import User
from app.services import backup_service as bs


def test_only_admins_can_use_backups(client, student_headers):
    assert client.get("/api/admin/backups").status_code in (401, 403)
    assert client.get("/api/admin/backups", headers=student_headers).status_code == 403
    assert client.post("/api/admin/backups", headers=student_headers).status_code == 403


def test_backup_now_list_and_download(client, admin_headers):
    r = client.post("/api/admin/backups", headers=admin_headers)
    assert r.status_code == 201, r.text
    name = r.json()["name"]
    assert name.endswith("-manual.db") and r.json()["bytes"] > 10_000
    listed = client.get("/api/admin/backups", headers=admin_headers).json()
    assert listed["backups"][0]["name"] == name and listed["every_hours"] == 24
    d = client.get(f"/api/admin/backups/{name}", headers=admin_headers)
    assert d.status_code == 200 and d.content[:16] == b"SQLite format 3\x00"
    # a copy is a complete, healthy database with the accounts in it
    with closing(sqlite3.connect(bs.BACKUP_DIR / name)) as c:
        assert c.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        assert c.execute("SELECT COUNT(*) FROM users WHERE role='admin'").fetchone()[0] >= 1


def test_unknown_or_sneaky_names_are_refused(client, admin_headers):
    for name in ("palmind-x.db", "..%2F..%2Fpalmind.db", "palmind-20260101-000000-auto.db"):
        assert client.get(f"/api/admin/backups/{name}", headers=admin_headers).status_code == 404


def test_restore_brings_back_the_data_and_keeps_a_safety_copy(client, admin_headers):
    name = client.post("/api/admin/backups", headers=admin_headers).json()["name"]
    with SessionLocal() as db:
        db.add(User(username="added.after.backup", display_name="x", role="student"))
        db.commit()
    data = (bs.BACKUP_DIR / name).read_bytes()
    r = client.post("/api/admin/backups/restore", headers=admin_headers, files={"file": ("b.db", data)})
    assert r.status_code == 200, r.text
    assert r.json()["safety_backup"].endswith("-before-restore.db")
    with SessionLocal() as db:
        assert db.query(User).filter_by(username="added.after.backup").first() is None
    with closing(sqlite3.connect(bs.BACKUP_DIR / r.json()["safety_backup"])) as c:  # nothing lost: it is in the safety copy
        assert c.execute("SELECT COUNT(*) FROM users WHERE username='added.after.backup'").fetchone()[0] == 1


def test_restore_refuses_files_that_are_not_palmind_backups(client, admin_headers, tmp_path):
    r = client.post("/api/admin/backups/restore", headers=admin_headers, files={"file": ("x.db", b"hello world" * 10)})
    assert r.status_code == 422
    other = tmp_path / "other.db"
    with closing(sqlite3.connect(other)) as c:
        c.execute("CREATE TABLE notes (t TEXT)")
    r = client.post("/api/admin/backups/restore", headers=admin_headers, files={"file": ("o.db", other.read_bytes())})
    assert r.status_code == 422 and "not a PalMind backup" in r.json()["detail"]


def test_old_backups_are_pruned(admin_headers):
    bs.BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    for day in range(1, 20):
        (bs.BACKUP_DIR / f"palmind-202601{day:02d}-000000-auto.db").write_bytes(b"x")
    bs.create_backup("auto")
    autos = [b for b in bs.list_backups() if b["kind"] == "auto"]
    assert len(autos) == bs.KEEP_PER_KIND
    assert bs.last_auto()["name"] == autos[0]["name"] and not autos[0]["name"].startswith("palmind-202601")
    assert not bs._auto_due()


def test_copy_to_usb_stick(client, admin_headers, monkeypatch, tmp_path):
    stick = tmp_path / "stick"
    stick.mkdir()
    monkeypatch.setattr(bs, "usb_drives", lambda: [{"path": str(stick), "label": "E:", "free_bytes": 10**9}])
    assert client.get("/api/admin/backups/usb", headers=admin_headers).json()[0]["label"] == "E:"
    name = client.post("/api/admin/backups", headers=admin_headers).json()["name"]
    r = client.post("/api/admin/backups/usb", headers=admin_headers, json={"name": name, "drive": str(stick)})
    assert r.status_code == 200, r.text
    assert (stick / bs.USB_FOLDER / name).stat().st_size == (bs.BACKUP_DIR / name).stat().st_size
    r = client.post("/api/admin/backups/usb", headers=admin_headers, json={"name": name, "drive": "Z:\\"})
    assert r.status_code == 422


def test_encrypted_copy_needs_the_right_password(client, admin_headers, monkeypatch, tmp_path):
    stick = tmp_path / "stick2"
    stick.mkdir()
    monkeypatch.setattr(bs, "usb_drives", lambda: [{"path": str(stick), "label": "F:", "free_bytes": 10**9}])
    name = client.post("/api/admin/backups", headers=admin_headers).json()["name"]
    assert client.post("/api/admin/backups/usb", headers=admin_headers,
                       json={"name": name, "drive": str(stick), "password": "short"}).status_code == 422
    r = client.post("/api/admin/backups/usb", headers=admin_headers,
                    json={"name": name, "drive": str(stick), "password": "School-Backup-2026"})
    assert r.status_code == 200 and r.json()["encrypted"] is True
    enc = stick / bs.USB_FOLDER / f"{name}.enc"
    blob = enc.read_bytes()
    assert blob.startswith(bs.ENC_MAGIC) and b"SQLite format 3" not in blob  # unreadable without the password
    files = {"file": ("b.db.enc", blob)}
    assert client.post("/api/admin/backups/restore", headers=admin_headers, files=files).status_code == 428
    bad = client.post("/api/admin/backups/restore", headers=admin_headers, files=files, data={"password": "Wrong-Password-1"})
    assert bad.status_code == 422 and "Wrong password" in bad.json()["detail"]
    ok = client.post("/api/admin/backups/restore", headers=admin_headers, files=files, data={"password": "School-Backup-2026"})
    assert ok.status_code == 200, ok.text


def test_tampered_encrypted_file_is_refused():
    blob = bytearray(bs.encrypt_bytes(b"SQLite format 3\x00 data", "School-Backup-2026"))
    blob[-1] ^= 1
    import pytest
    with pytest.raises(bs.BackupError):
        bs.decrypt_bytes(bytes(blob), "School-Backup-2026")
    assert bs.decrypt_bytes(bs.encrypt_bytes(b"abc", "School-Backup-2026"), "School-Backup-2026") == b"abc"
