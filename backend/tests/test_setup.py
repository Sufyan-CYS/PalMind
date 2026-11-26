"""First-run setup: only on the PalMind computer itself, only while there is no admin."""
from starlette.requests import Request

from app.api.routes import setup as setup_route

BODY = {"username": "teacher", "display_name": "Teacher", "password": "long-enough-pass"}


def fake_request(client="127.0.0.1", host="localhost:8000", **headers) -> Request:
    raw = [(b"host", host.encode())] + [(k.replace("_", "-").encode(), v.encode()) for k, v in headers.items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw, "client": (client, 50000)})


def test_only_direct_local_requests_count_as_local():
    assert setup_route.is_local_request(fake_request())
    assert setup_route.is_local_request(fake_request(client="::1", host="[::1]:8000"))
    assert not setup_route.is_local_request(fake_request(client="192.168.1.20"))
    assert not setup_route.is_local_request(fake_request(host="abc.trycloudflare.com"))
    assert not setup_route.is_local_request(fake_request(cf_connecting_ip="8.8.8.8"))
    assert not setup_route.is_local_request(fake_request(x_forwarded_for="8.8.8.8"))


def test_remote_requests_are_refused(client):
    s = client.get("/api/setup/status").json()
    assert s["allowed_here"] is False
    assert client.post("/api/setup/admin", json=BODY).status_code == 403


def test_local_setup_closes_once_an_admin_exists(client, admin_headers, monkeypatch):
    monkeypatch.setattr(setup_route, "is_local_request", lambda request: True)
    assert client.get("/api/setup/status").json() == {"needs_admin": False, "allowed_here": True}
    assert client.post("/api/setup/admin", json=BODY).status_code == 409
    assert client.post("/api/setup/admin", json={**BODY, "password": "short"}).status_code == 422
