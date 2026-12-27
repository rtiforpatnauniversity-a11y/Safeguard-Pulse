"""Rescue Link: stale/no-location ambulance excluded from alerts; Test Mode off removes demo fleet, on re-seeds (run serially, LAST)."""
import time
import uuid

import requests

from .conftest import api_url

ADMIN = {"email": "khangulamrasul12@gmail.com", "password": "Rehankhan786@"}
T = 60


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def _admin():
    return requests.post(api_url("/admin/login"), json=ADMIN, timeout=T).json()["token"]


def _incident(admin, lat=28.6139, lng=77.209):
    d = f"TEST_dev_{uuid.uuid4().hex[:10]}"
    inc = requests.post(api_url("/incidents"), json={"device_id": d, "lat": lat, "lng": lng}, timeout=T).json()
    det = requests.get(api_url(f"/admin/incidents/{inc['id']}"), headers=H(admin), timeout=T).json()
    return inc, [a["id"] for a in det["alerted_ambulance_list"]]


def _close(admin, iid):
    requests.post(api_url(f"/admin/incidents/{iid}/action"), json={"action": "close", "note": "TEST cleanup"}, headers=H(admin), timeout=T)


# Stale location: approved real ambulance without recent location must not be alerted
def test_stale_ambulance_excluded():
    admin = _admin()
    em = f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(api_url("/accounts/register"), json={"kind": "ambulance", "email": em, "password": "Test@123", "name": "TEST_NoLoc", "phone": "9999955555", "vehicle_no": "DL2", "licence_no": "L2", "agree_terms": True}, timeout=T).json()
    tok, aid = r["token"], r["account"]["id"]
    made = []
    try:
        assert requests.patch(api_url(f"/admin/accounts/{aid}"), json={"approval": "approved"}, headers=H(admin), timeout=T).json()["approval"] == "approved"
        inc, alerted = _incident(admin)
        made.append(inc["id"])
        assert aid not in alerted, "no-location ambulance was alerted"
        # fresh location near pilot -> included
        assert requests.post(api_url("/amb/location"), json={"lat": 28.614, "lng": 77.21}, headers=H(tok), timeout=T).status_code == 200
        inc2, alerted2 = _incident(admin, 28.615, 77.211)
        made.append(inc2["id"])
        assert aid in alerted2, "fresh near ambulance not alerted"
        _close(admin, inc2["id"])
        time.sleep(66)
        inc3, alerted3 = _incident(admin, 28.616, 77.212)
        made.append(inc3["id"])
        assert aid not in alerted3, "stale (>60s) ambulance was alerted"
    finally:
        for i in made:
            _close(admin, i)
        requests.delete(api_url(f"/admin/accounts/{aid}"), headers=H(admin), timeout=T)


# Test Mode false removes demo fleet; true re-seeds (always restore to true)
def test_test_mode_toggle():
    admin = _admin()
    try:
        s = requests.patch(api_url("/admin/settings"), json={"test_mode": False}, headers=H(admin), timeout=T).json()
        assert s["test_mode"] is False
        assert requests.post(api_url("/accounts/login"), json={"email": "amb1@demo.test", "password": "Demo@123"}, timeout=T).status_code in (401, 403, 404)
        live = requests.get(api_url("/admin/live"), headers=H(admin), timeout=T).json()
        assert not any("demo" in (a.get("email") or "") or a.get("demo") for a in live["ambulances"])
        assert requests.get(api_url("/public/config"), timeout=T).json()["test_mode"] is False
    finally:
        s = requests.patch(api_url("/admin/settings"), json={"test_mode": True}, headers=H(admin), timeout=T).json()
    assert s["test_mode"] is True
    for e in ["amb1@demo.test", "amb5@demo.test", "hospital3@demo.test"]:
        assert requests.post(api_url("/accounts/login"), json={"email": e, "password": "Demo@123"}, timeout=T).status_code == 200, e
    live = requests.get(api_url("/admin/live"), headers=H(admin), timeout=T).json()
    assert len(live["ambulances"]) >= 5 and len(live["hospitals"]) >= 3
