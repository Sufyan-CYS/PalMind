"""Power-save support: devices report battery, the teacher sees low batteries first."""
from datetime import datetime, timedelta, timezone

from app.database.session import SessionLocal
from app.models.devices import DeviceStatus


def test_student_reports_and_teacher_sees_low_battery_first(client, admin_headers, student_headers):
    r = client.post("/api/me/device", headers=student_headers,
                    json={"battery": 14, "charging": False, "power_save": True, "device": "Android"})
    assert r.status_code == 204
    data = client.get("/api/admin/class/5/devices", headers=admin_headers).json()
    me = data["devices"][0]  # low battery comes first
    assert me["name"] == "Test.Student" and me["low"] is True and me["online"] is True
    assert me["power_save"] is True and me["battery"] == 14 and me["device"] == "Android"
    assert data["summary"]["low"] >= 1 and data["summary"]["power_save"] >= 1
    # charging again: no longer "low"; a second report updates the same row
    client.post("/api/me/device", headers=student_headers, json={"battery": 15, "charging": True, "power_save": False})
    me = next(d for d in client.get("/api/admin/class/5/devices", headers=admin_headers).json()["devices"] if d["name"] == "Test.Student")
    assert me["low"] is False and me["charging"] is True
    with SessionLocal() as db:
        assert db.query(DeviceStatus).count() == 1


def test_old_reports_show_offline_and_values_are_checked(client, admin_headers, student_headers):
    with SessionLocal() as db:
        row = db.query(DeviceStatus).first()
        if row is None:
            client.post("/api/me/device", headers=student_headers, json={"battery": 50})
            row = db.query(DeviceStatus).first()
        row.updated_at = datetime.now(timezone.utc) - timedelta(hours=1)
        db.commit()
    me = next(d for d in client.get("/api/admin/class/5/devices", headers=admin_headers).json()["devices"] if d["name"] == "Test.Student")
    assert me["online"] is False and me["minutes_ago"] >= 59
    assert client.post("/api/me/device", headers=student_headers, json={"battery": 140}).status_code == 422
    assert client.post("/api/me/device", headers=admin_headers, json={"battery": 50}).status_code == 403
    assert client.get("/api/admin/class/5/devices", headers=student_headers).status_code == 403
