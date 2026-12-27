"""Rescue Link watchdog: radius widening when nobody accepts, stale ambulance location alert (slow)."""
import time
import uuid

import requests

from .conftest import api_url

ADMIN = {"email": "khangulamrasul12@gmail.com", "password": "Rehankhan786@"}
T = 60


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def test_widen_and_stale():
    admin = requests.post(api_url("/admin/login"), json=ADMIN, timeout=T).json()["token"]
    d = f"TEST_dev_{uuid.uuid4().hex[:10]}"
    inc = requests.post(api_url("/incidents"), json={"device_id": d, "lat": 28.6139, "lng": 77.209}, timeout=T).json()
    em = f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(api_url("/accounts/register"), json={"kind": "ambulance", "email": em, "password": "Test@123", "name": "TEST_Stale", "phone": "9999966666", "vehicle_no": "DL1", "licence_no": "L1", "agree_terms": True}, timeout=T).json()
    tok, aid = r["token"], r["account"]["id"]
    try:
        requests.patch(api_url(f"/admin/accounts/{aid}"), json={"approval": "approved"}, headers=H(admin), timeout=T)
        # far away so it is not dispatched to real incidents
        assert requests.post(api_url("/amb/location"), json={"lat": 19.07, "lng": 72.87}, headers=H(tok), timeout=T).status_code == 200
        time.sleep(42)
        tr = requests.get(api_url(f"/incidents/{inc['id']}/track"), params={"device_id": d}, timeout=T).json()
        print("timeline", [t["text"] for t in tr["timeline"]], "warnings", tr["warnings"])
        assert "no_ambulance_yet" in tr["warnings"]
        assert any("20" in t["text"] and "Alerted" in t["text"] for t in tr["timeline"])
        dash = requests.get(api_url("/admin/dashboard"), headers=H(admin), timeout=T).json()
        assert dash["unanswered"] >= 1
        assert any(a["kind"] == "unanswered" and a.get("ref") == inc["id"] for a in dash["alerts"])
        time.sleep(30)
        dash = requests.get(api_url("/admin/dashboard"), headers=H(admin), timeout=T).json()
        assert any(a["kind"] == "stale_location" and a.get("ref") == aid for a in dash["alerts"]), [a["kind"] for a in dash["alerts"]]
        live = requests.get(api_url("/admin/live"), headers=H(admin), timeout=T).json()
        me = [a for a in live["ambulances"] if a["id"] == aid][0]
        assert me["reachable"] is False
    finally:
        requests.post(api_url(f"/admin/incidents/{inc['id']}/action"), json={"action": "close", "note": "TEST cleanup"}, headers=H(admin), timeout=T)
        requests.delete(api_url(f"/admin/accounts/{aid}"), headers=H(admin), timeout=T)
