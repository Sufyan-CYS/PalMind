"""Security headers: nothing may be framed by other sites, but PalMind's own lab page may frame the offline books."""


def test_api_and_pages_cannot_be_framed(client):
    r = client.get("/api/health")
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["x-content-type-options"] == "nosniff"


def test_offline_books_can_be_framed_by_palmind_itself(client):
    # The pop-up science book opens inside the lab page (an iframe on the same origin).
    r = client.get("/books/science-popup/index.html")
    assert r.headers["x-frame-options"] == "SAMEORIGIN"
