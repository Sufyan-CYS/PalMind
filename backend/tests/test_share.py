"""«شارك مع الصف»: the desktop app opens itself to the class on request, and closes again."""
import json
import socket
import urllib.request

from app.services import lan_share


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def test_not_offered_outside_the_desktop_app(client, admin_headers, monkeypatch):
    monkeypatch.delenv("PALMIND_DESKTOP", raising=False)
    assert client.get("/api/admin/share", headers=admin_headers).json()["available"] is False
    r = client.post("/api/admin/share", headers=admin_headers, json={"on": True})
    assert r.status_code == 422


def test_students_cannot_switch_sharing(client, student_headers):
    assert client.post("/api/admin/share", headers=student_headers, json={"on": True}).status_code == 403


def test_share_on_serves_the_class_and_off_stops_it(client, admin_headers, monkeypatch):
    port = _free_port()
    monkeypatch.setenv("PALMIND_DESKTOP", "1")
    monkeypatch.setattr(lan_share, "LAN_PORT", port)
    monkeypatch.setattr(lan_share, "LAN_HOST", "127.0.0.1")  # the real app uses every interface
    monkeypatch.setattr(lan_share, "lan_ips", lambda: ["192.168.1.20"])
    try:
        on = client.post("/api/admin/share", headers=admin_headers, json={"on": True}).json()
        assert on["sharing"] is True and on["urls"] == [f"http://192.168.1.20:{port}"]
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=5) as r:
            assert json.loads(r.read())["app"] == "PalMind"
        assert client.get("/api/admin/share", headers=admin_headers).json()["sharing"] is True
    finally:
        off = client.post("/api/admin/share", headers=admin_headers, json={"on": False}).json()
    assert off["sharing"] is False and off["urls"] == []
    with socket.socket() as s:
        assert s.connect_ex(("127.0.0.1", port)) != 0  # nobody can reach it any more


def test_no_network_gives_a_clear_message(client, admin_headers, monkeypatch):
    monkeypatch.setenv("PALMIND_DESKTOP", "1")
    monkeypatch.setattr(lan_share, "lan_ips", lambda: [])
    r = client.post("/api/admin/share", headers=admin_headers, json={"on": True})
    assert r.status_code == 422 and "Wi-Fi" in r.json()["detail"]
