"""End-to-end integration check against RUNNING servers (Frontend <-> Backend <-> SQLite).

It talks to the *frontend* URL, so every request goes browser-style through the Vite
proxy (or the single-server FastAPI deployment) using the httpOnly cookie session:

    python scripts/integration_check.py                       # http://127.0.0.1:5173
    python scripts/integration_check.py --base http://127.0.0.1:8000

Needs the demo student (python -m app.cli create-demo-student) and, for the admin
journey, PALMIND_ADMIN_USER / PALMIND_ADMIN_PASSWORD environment variables.
Only the Python standard library is used.
"""
from __future__ import annotations

import argparse
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.request
import uuid

RESULTS: list[tuple[str, bool, str]] = []


class Client:
    def __init__(self, base: str):
        self.base = base.rstrip("/")
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def call(self, method: str, path: str, body: dict | None = None) -> tuple[int, object]:
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header("Accept", "application/json" if path.startswith("/api") else "text/html")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if method != "GET":
            req.add_header("X-PalMind-Client", "web")
        try:
            with self.opener.open(req, timeout=15) as r:
                raw = r.read().decode("utf-8")
                ctype = r.headers.get("Content-Type", "")
                return r.status, (json.loads(raw) if raw and "json" in ctype else raw)
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8")
            try:
                return e.code, json.loads(raw)
            except json.JSONDecodeError:
                return e.code, raw


def check(name: str, ok: bool, info: str = "") -> bool:
    RESULTS.append((name, ok, info))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}{' - ' + info if info else ''}")
    return ok


def student_journey(c: Client) -> None:
    s, opts = c.call("GET", "/api/auth/login-options")
    owl = next(a["id"] for a in opts["avatars"] if a["code"] == "owl")
    s, body = c.call("POST", "/api/auth/student-login",
                     {"username": "demo.student", "avatar_id": owl, "symbols": ["sun", "olive", "book"]})
    if not check("student avatar login (cookie session)", s == 200, f"status {s}"):
        return
    check("httpOnly session cookie stored", any(ck.name == "palmind_session" for ck in c.jar))
    s, before = c.call("GET", "/api/passport")
    check("passport loads", s == 200)
    s, subjects = c.call("GET", "/api/subjects")
    check("subjects of my grade", s == 200 and len(subjects) >= 4, f"{len(subjects)} subjects")
    science = next(x for x in subjects if x["code"] == "science")
    s, lessons = c.call("GET", f"/api/subjects/{science['id']}/lessons")
    lesson = lessons[0]
    s, detail = c.call("GET", f"/api/lessons/{lesson['id']}")
    check("lesson content + video", s == 200 and detail["contents"] and detail["videos"])
    s, acts = c.call("GET", f"/api/lessons/{lesson['id']}/activities")
    act = acts[0]
    check("answers hidden from client", "correct_index" not in json.dumps(acts))
    ref = uuid.uuid4().hex
    answers = [{"question_id": q["id"], "selected_index": 0, "time_ms": 900} for q in act["questions"]]
    s, res = c.call("POST", "/api/assessments/submit", {"activity_id": act["id"], "answers": answers, "client_ref": ref})
    check("quiz graded on server & saved", s == 200 and "percent" in res, f"{res.get('percent')}%")
    s, again = c.call("POST", "/api/assessments/submit", {"activity_id": act["id"], "answers": answers, "client_ref": ref})
    check("offline replay is idempotent", s == 200 and again["result_id"] == res["result_id"])
    s, after = c.call("GET", "/api/passport")
    check("progress persisted in passport", after["points"] >= before["points"] + res["points_earned"],
          f"{before['points']} -> {after['points']} pts")
    s, path = c.call("GET", "/api/adaptive-learning/path")
    check("adaptive path generated", s == 200 and len(path["steps"]) > 0, path.get("focus_en", ""))
    s, reply = c.call("POST", "/api/mentor/ask", {"message": "what should I study now?", "language": "en"})
    check("smart mentor replies", s == 200 and reply["reply"]["meta"]["intent"] == "next")
    s, _ = c.call("GET", "/api/admin/dashboard")
    check("student blocked from admin API (RBAC)", s == 403, f"status {s}")
    s, _ = c.call("POST", "/api/auth/logout")
    s2, _ = c.call("GET", "/api/students/me")
    check("logout ends the session", s == 204 and s2 == 401)


def admin_journey(c: Client) -> None:
    user, pw = os.getenv("PALMIND_ADMIN_USER", "admin"), os.getenv("PALMIND_ADMIN_PASSWORD")
    if not pw:
        print("[SKIP] admin journey (set PALMIND_ADMIN_PASSWORD)")
        return
    s, _ = c.call("POST", "/api/auth/admin-login", {"username": user, "password": pw})
    if not check("admin login", s == 200, f"status {s}"):
        return
    s, dash = c.call("GET", "/api/admin/dashboard")
    check("admin dashboard", s == 200, f"{dash['totals']['students']} students")
    s, grades = c.call("GET", "/api/grades")
    s, subj = c.call("POST", "/api/admin/content/subjects",
                     {"grade_id": grades[0]["id"], "code": f"it-{uuid.uuid4().hex[:6]}", "name_ar": "تجربة", "name_en": "Check"})
    check("admin creates content", s == 201)
    s, lesson = c.call("POST", "/api/admin/content/lessons", {"subject_id": subj["id"], "title_ar": "د", "title_en": "L"})
    s, upd = c.call("PUT", f"/api/admin/content/lessons/{lesson['id']}", {"title_en": "Updated"})
    check("admin updates content", s == 200 and upd["title_en"] == "Updated")
    s, _ = c.call("DELETE", f"/api/admin/content/subjects/{subj['id']}")
    check("admin deletes content (cascade)", s == 204)
    s, logs = c.call("GET", "/api/admin/logs")
    check("actions are audited", s == 200 and logs[0]["entity_type"] == "subjects")
    c.call("POST", "/api/auth/logout")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:5173")
    args = ap.parse_args()
    c = Client(args.base)
    s, page = c.call("GET", "/")
    check("frontend served", s == 200 and 'id="root"' in str(page))
    s, health = c.call("GET", "/api/health")
    check("frontend -> backend connection", s == 200 and health.get("status") == "ok")
    student_journey(Client(args.base))
    admin_journey(Client(args.base))
    failed = [r for r in RESULTS if not r[1]]
    print(f"\n{len(RESULTS) - len(failed)}/{len(RESULTS)} checks passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
