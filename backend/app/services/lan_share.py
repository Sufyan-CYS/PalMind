"""«شارك مع الصف»: open the desktop app to phones and tablets on the same Wi-Fi.

The desktop app serves this computer only (127.0.0.1). A teacher can switch on sharing: a second,
LAN-facing server (0.0.0.0, port 8711) then serves the same app for the class, and is switched off
again with one click or when the app closes. Nothing goes to the internet.
"""
from __future__ import annotations

import os
import socket
import threading
import time

LAN_PORT = int(os.getenv("PALMIND_LAN_PORT", "8711"))
LAN_HOST = "0.0.0.0"  # noqa: S104 - every interface, but only after the teacher switches sharing on
_lock = threading.Lock()
_state: dict = {"server": None, "thread": None}


class ShareError(RuntimeError):
    pass


def available() -> bool:
    """Only the desktop app needs this; the classroom server already listens on the network."""
    return os.getenv("PALMIND_DESKTOP") == "1"


def lan_ips() -> list[str]:
    ips: set[str] = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # no packet is sent; picks the Wi-Fi/LAN interface
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127.") and not ip.startswith("169.254."))


def sharing() -> bool:
    srv = _state["server"]
    return bool(srv and srv.started and not srv.should_exit)


def status() -> dict:
    on = sharing()
    return {"available": available(), "sharing": on, "port": LAN_PORT,
            "urls": [f"http://{ip}:{LAN_PORT}" for ip in lan_ips()] if on else []}


def start() -> dict:
    if not available():
        raise ShareError("Sharing is part of the desktop app; this server is already on the network.")
    with _lock:
        if sharing():
            return status()
        if not lan_ips():
            raise ShareError("This computer is not connected to a Wi-Fi or local network.")
        import uvicorn

        from app.main import app
        server = uvicorn.Server(uvicorn.Config(app, host=LAN_HOST, port=LAN_PORT, log_level="warning"))
        thread = threading.Thread(target=server.run, daemon=True, name="palmind-lan-share")
        thread.start()
        deadline = time.time() + 8
        while not server.started and thread.is_alive() and time.time() < deadline:
            time.sleep(0.1)
        if not server.started:
            server.should_exit = True
            raise ShareError(f"Port {LAN_PORT} is busy or blocked; close the other program and try again.")
        _state.update(server=server, thread=thread)
    return status()


def stop() -> dict:
    with _lock:
        srv, th = _state["server"], _state["thread"]
        if srv:
            srv.should_exit = True
            if th:
                th.join(timeout=5)
        _state.update(server=None, thread=None)
    return status()
