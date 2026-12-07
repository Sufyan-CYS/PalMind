"""PalMind desktop app (Windows).

Double-click PalMind.exe:
  1. prepares the database and starter content next to the app (like the portable server),
  2. starts the local server quietly (no console window), on this computer only,
  3. opens PalMind in its own app window (Microsoft Edge app mode, built into Windows),
  4. closing the window shuts PalMind down.

A first run opens the setup page to create the teacher/admin account. If PalMind is already
running, double-clicking again just opens another window.

Options: --port 8710 (default; its own port so it never mixes with a PalMind server on 8000;
another free port is used if it is busy)
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

APP_URL_TIMEOUT = 90  # seconds to wait for the server on a slow school computer


def _base_dir() -> Path:
    if os.getenv("PALMIND_ROOT"):
        return Path(os.environ["PALMIND_ROOT"]).resolve()
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


def _log_to_file(base: Path) -> None:
    """A windowed app has no console: keep a small log next to the data for troubleshooting."""
    logs = base / "data" / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    path = logs / "desktop.log"
    if path.exists() and path.stat().st_size > 2_000_000:
        path.replace(logs / "desktop.old.log")
    stream = open(path, "a", encoding="utf-8", buffering=1)  # noqa: SIM115 - lives as long as the app
    sys.stdout = sys.stderr = stream
    import faulthandler
    faulthandler.enable(file=stream)  # a crash inside a native library still leaves a trace in the log
    print(f"\n=== PalMind desktop started {time.strftime('%Y-%m-%d %H:%M:%S')} ===")


def _get_json(url: str, timeout: float = 1.5) -> dict | None:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:  # noqa: S310 - our own local server
            return json.loads(r.read())
    except Exception:  # noqa: BLE001
        return None


def _palmind_running(port: int) -> bool:
    h = _get_json(f"http://127.0.0.1:{port}/api/health")
    return bool(h and h.get("app") == "PalMind")


def _port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _start_ollama() -> None:
    """Start the local language model service if it is installed but not running (mentor, lesson plans)."""
    if _get_json("http://127.0.0.1:11434/api/version"):
        return
    exe = shutil.which("ollama") or str(Path(os.getenv("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama.exe")
    if not Path(exe).exists():
        print("  Ollama is not installed: the mentor uses its built-in answers")
        return
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    subprocess.Popen([exe, "serve"], creationflags=flags, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)  # noqa: S603
    print("  started Ollama")


_narrator: dict = {"proc": None}


def _start_narrator(base: Path) -> None:
    """Saad's voice for every sentence: start the local Leva-TTS server if this computer has it.

    Configured in data/narrator.json, e.g. {"python": "...\\tts-venv\\Scripts\\python.exe",
    "script": "...\\leva_server.py", "speaker": "Saad", "port": 8020}. Without it (most school
    computers) PalMind plays Saad's stored lines and uses Piper for anything new.
    Must run before the app is imported: its settings read the narrator address.
    """
    if os.getenv("PALMIND_LOCAL_NARRATOR_URL"):
        return
    cfg_file = base / "data" / "narrator.json"
    if not cfg_file.exists():
        return
    try:
        cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
    except ValueError:
        print("  narrator.json is not valid JSON - skipped")
        return
    port = int(cfg.get("port", 8020))
    speaker = str(cfg.get("speaker") or "Saad")
    url = f"http://127.0.0.1:{port}"
    os.environ["PALMIND_LOCAL_NARRATOR_URL"] = url
    os.environ["PALMIND_LOCAL_NARRATOR_VOICE"] = speaker
    if _get_json(f"{url}/health"):
        print(f"  narrator: {speaker} already running")
        return
    py, script = Path(cfg.get("python", "")), Path(cfg.get("script", ""))
    if not (py.exists() and script.exists()):
        print("  narrator: python or script in narrator.json not found - stored lines + Piper only")
        os.environ.pop("PALMIND_LOCAL_NARRATOR_URL")
        return
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    log = open(base / "data" / "logs" / "narrator.log", "a", encoding="utf-8")  # noqa: SIM115
    _narrator["proc"] = subprocess.Popen([str(py), str(script), "--speaker", speaker, "--port", str(port)],  # noqa: S603
                                         cwd=str(script.parent), creationflags=flags, stdout=log, stderr=log)
    print(f"  narrator: starting {speaker} (ready in about half a minute)")


def _stop_narrator() -> None:
    proc = _narrator.get("proc")
    if proc and proc.poll() is None:
        proc.terminate()


# the mentor uses the biggest Qwen2.5 the computer has: 7B (best answers) or 3B (weaker computers)
MENTOR_MODELS = ("qwen2.5:7b", "qwen2.5:3b")


def _choose_mentor_model() -> None:
    """Start Ollama and point the mentor at an installed model (must run before the app is imported)."""
    if os.getenv("PALMIND_OLLAMA_MODEL"):
        return
    _start_ollama()
    tags = None
    for _ in range(20):  # Ollama needs a few seconds after a cold start
        tags = _get_json("http://127.0.0.1:11434/api/tags")
        if tags is not None:
            break
        time.sleep(0.5)
    names = {m.get("name") for m in (tags or {}).get("models", [])}
    chosen = next((m for m in MENTOR_MODELS if m in names), None)
    if chosen:
        os.environ["PALMIND_OLLAMA_MODEL"] = chosen
        print(f"  mentor model: {chosen}")
    elif tags is not None:
        print("  mentor model: none installed (run the mentor setup) - built-in answers only")


VOICE_MODULES = ("faster_whisper", "piper")


def _selftest(module: str) -> None:
    """Child process: import one native library and report (a crash here cannot take the app down)."""
    try:
        for m in (VOICE_MODULES if module == "both" else (module,)):
            __import__(m)
        print(f"  voice: {module} ok")
    except Exception as e:  # noqa: BLE001
        import traceback
        print(f"  voice: {module} unavailable -> {type(e).__name__}: {e}")
        print("".join(traceback.format_exception(e)[-6:]))
        sys.exit(2)


def _check_voice() -> None:
    """Load each offline voice library once in a separate process; switch off any that fails or crashes."""
    cmd = [sys.executable] if getattr(sys, "frozen", False) else [sys.executable, str(Path(__file__).resolve())]
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    def passes(name: str) -> bool:
        try:
            return subprocess.run([*cmd, "--selftest", name], timeout=120, creationflags=flags).returncode == 0  # noqa: S603
        except subprocess.TimeoutExpired:
            return False

    off = [m for m in VOICE_MODULES if not passes(m)]
    if not off and not passes("both"):
        off = ["piper"]  # they clash in one process: keep speech recognition, fall back to stored/browser voice
    for m in off:
        print(f"  voice: {m} switched off for this run (see the lines above)")
    if off:
        os.environ["PALMIND_DISABLE_MODULES"] = ",".join(off)


def _browser() -> str | None:
    roots = [os.getenv("ProgramFiles(x86)"), os.getenv("ProgramFiles"), os.getenv("LOCALAPPDATA")]
    names = [("Microsoft", "Edge", "Application", "msedge.exe"), ("Google", "Chrome", "Application", "chrome.exe")]
    for parts in names:
        for root in roots:
            if root and (p := Path(root, *parts)).exists():
                return str(p)
    return shutil.which("msedge") or shutil.which("chrome")


def open_window(url: str, base: Path) -> subprocess.Popen | None:
    """Open PalMind as an app window with its own profile (so closing it can stop the server)."""
    exe = _browser()
    if not exe:
        webbrowser.open(url)
        return None
    profile = base / "data" / "window"
    profile.mkdir(parents=True, exist_ok=True)
    args = [exe, f"--app={url}", f"--user-data-dir={profile}", "--no-first-run", "--no-default-browser-check",
            "--window-size=1280,860", "--disable-features=Translate", "--lang=ar"]
    return subprocess.Popen(args)  # noqa: S603


def _wait_closed(proc: subprocess.Popen | None, profile: Path) -> None:
    """Wait until the app window is gone (Edge may hand the window to a child process)."""
    if proc is None:
        # no app browser: keep serving until the computer logs off
        threading.Event().wait()
    proc.wait()
    lock = profile / "lockfile"
    # Edge keeps the profile locked while any window of this profile is open
    while lock.exists():
        try:
            lock.unlink()
            break
        except OSError:
            time.sleep(1.5)


def _reset_password() -> None:
    """Start-menu «إعادة تعيين كلمة سر المعلّم»: a small console asks for the new password (not shown)."""
    if sys.platform == "win32" and getattr(sys, "frozen", False):
        import ctypes
        ctypes.windll.kernel32.AllocConsole()  # the app itself is windowed: open a console just for this
        sys.stdout = sys.stderr = open("CONOUT$", "w", encoding="utf-8", errors="replace", buffering=1)  # noqa: SIM115
        sys.stdin = open("CONIN$", encoding="utf-8")  # noqa: SIM115
    import palmind_server
    palmind_server.prepare_database()  # same database the app uses (also upgrades an older one)
    from app import cli
    print("PalMind - reset the teacher / admin password\n")
    try:
        cli.reset_admin_password()
    except SystemExit as e:
        if e.code not in (None, 0):
            print(e.code)
    input("\nPress Enter to close...")


def _message(text: str) -> None:
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, text, "PalMind", 0x40)
    except Exception:  # noqa: BLE001
        print(text)


def main() -> None:
    parser = argparse.ArgumentParser(description="PalMind desktop app")
    parser.add_argument("--port", type=int, default=int(os.getenv("PALMIND_DESKTOP_PORT", "8710")))
    parser.add_argument("--console", action="store_true", help="log to the console instead of a file")
    parser.add_argument("--selftest", choices=(*VOICE_MODULES, "both"), help=argparse.SUPPRESS)
    parser.add_argument("--reset-admin-password", action="store_true", help="set a new admin password (asks in a console)")
    args = parser.parse_args()

    base = _base_dir()
    os.environ.setdefault("PALMIND_ROOT", str(base))
    if args.reset_admin_password:
        _reset_password()
        return
    if getattr(sys, "frozen", False):
        os.environ.setdefault("PALMIND_AI_WARMUP", "1")
        os.environ.setdefault("PALMIND_STORED_VOICE", "Saad")  # replay Saad's stored lines offline
        if not args.console:
            _log_to_file(base)
    os.environ["PALMIND_DESKTOP"] = "1"  # enables «شارك مع الصف» (LAN sharing on request)
    if args.selftest:
        _selftest(args.selftest)
        return

    # already running (second double-click): just open another window
    if _palmind_running(args.port):
        open_window(f"http://localhost:{args.port}/", base)
        return

    port = args.port if _port_free(args.port) else _free_port()
    (base / "data" / "database").mkdir(parents=True, exist_ok=True)

    (base / "data" / "logs").mkdir(parents=True, exist_ok=True)
    _start_narrator(base)  # before importing the app: its settings read the narrator address
    _choose_mentor_model()  # before importing the app: its settings read the model name

    import palmind_server  # reuse the portable server's database preparation

    try:
        palmind_server.prepare_database()
    except Exception as e:  # noqa: BLE001
        _message(f"PalMind could not prepare its database:\n{e}\n\nSee data\\logs\\desktop.log")
        raise
    _check_voice()

    import uvicorn

    from app.main import app

    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    threading.Thread(target=server.run, daemon=True).start()
    deadline = time.time() + APP_URL_TIMEOUT
    while not _palmind_running(port):
        if time.time() > deadline:
            _message("PalMind did not start in time. See data\\logs\\desktop.log")
            sys.exit(1)
        time.sleep(0.3)

    status = _get_json(f"http://127.0.0.1:{port}/api/setup/status") or {}
    start = "/setup" if status.get("needs_admin") else "/"
    print(f"  serving on http://localhost:{port}{start}")
    win = open_window(f"http://localhost:{port}{start}", base)
    _wait_closed(win, base / "data" / "window")
    print("  window closed - stopping")
    server.should_exit = True
    _stop_narrator()
    time.sleep(1.5)


if __name__ == "__main__":
    main()
