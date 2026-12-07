"""PalMind one-click server.

Double-click (PalMind.exe on Windows, ``python3 palmind_server.py`` on a Raspberry Pi):
  1. creates / upgrades the database (Alembic migrations) and the starter content,
  2. serves the app + API to every device on the local network (no internet needed),
  3. opens the browser on this machine and prints the address for tablets and phones.

Options: --port 8000, --no-browser, --host 0.0.0.0
"""
from __future__ import annotations

import argparse
import os
import socket
import sys
import threading
import time
import webbrowser
from pathlib import Path


def _base_dir() -> Path:
    if getattr(sys, "frozen", False):  # PyInstaller: data lives next to PalMind.exe
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


def _bundle_dir() -> Path:
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))


def lan_addresses() -> list[str]:
    ips: set[str] = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # no packet is sent; picks the LAN interface
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


def prepare_database() -> None:
    from alembic import command
    from alembic.config import Config

    bundle = _bundle_dir()
    cfg = Config(str(bundle / "alembic.ini"))
    cfg.set_main_option("script_location", str(bundle / "migrations"))
    command.upgrade(cfg, "head")
    from app.database.seed import seed_all
    from app.database.session import SessionLocal

    with SessionLocal() as db:
        print("  " + seed_all(db))


def main() -> None:
    parser = argparse.ArgumentParser(description="PalMind offline school server")
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=int(os.getenv("PALMIND_PORT", "8000")))
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    base = _base_dir()
    os.environ.setdefault("PALMIND_ROOT", str(base))
    (base / "data" / "database").mkdir(parents=True, exist_ok=True)
    if str(_bundle_dir()) not in sys.path:
        sys.path.insert(0, str(_bundle_dir()))

    print("PalMind - العقل الفلسطيني")
    print("  preparing the database ...")
    prepare_database()

    from app.core.config import FRONTEND_DIST

    if not (FRONTEND_DIST / "index.html").exists():
        print(f"  ! the app files are missing ({FRONTEND_DIST}); only the API will work")
    urls = [f"http://{ip}:{args.port}" for ip in lan_addresses()]
    print("\n  Open PalMind on this computer:  http://localhost:%d" % args.port)
    for u in urls:
        print(f"  On tablets/phones in this network:  {u}")
    print("  (an admin can show these addresses as a QR code: Admin > Server)\n  Press Ctrl+C to stop.\n")

    if not args.no_browser:
        threading.Thread(target=lambda: (time.sleep(2), webbrowser.open(f"http://localhost:{args.port}")),
                         daemon=True).start()
    import uvicorn

    from app.main import app

    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
