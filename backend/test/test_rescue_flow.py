"""Rescue Link core flows: public incident, dispatch concurrency, hospital, progress, partner approval, admin."""
import threading
import uuid

import pytest
import requests

from .conftest import api_url

ADMIN = {"email": "khangulamrasul12@gmail.com", "password": "Rehankhan786@"}
T = 60


def dev():
    return f"TEST_dev_{uuid.uuid4().hex[:10]}"


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def admin():
    r = requests.post(api_url("/admin/login"), json=ADMIN, timeout=T)
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def parts():
    toks = {}
    for e in [f"amb{i}@demo.test" for i in range(1, 6)] + [f"hospital{i}@demo.test" for i in range(1, 4)]:
        r = requests.post(api_url("/accounts/login"), json={"email": e, "password": "Demo@123"}, timeout=T)
        assert r.status_code == 200, f"{e}: {r.text}"
        toks[e] = (r.json()["token"], r.json()["account"]["id"])
    return toks


@pytest.fixture(scope="module")
def created(admin):
    ids = []
    yield ids
    for i in ids:  # teardown: close incidents we created so demo fleet is free
        requests.post(api_url(f"/admin/incidents/{i}/action"), json={"action": "close", "note": "TEST cleanup"}, headers=H(admin), timeout=T)


def new_incident(created, device=None):
    device = device or dev()
    r = requests.post(api_url("/incidents"), json={"device_id": device, "lat": 28.6139, "lng": 77.209, "landmark": "TEST_landmark"}, timeout=T)
    assert r.status_code == 200, r.text
    created.append(r.json()["id"])
    return r.json(), device


# public
def test_health_config():
    assert requests.get(api_url("/health"), timeout=T).json() == {"status": "ok"}
    c = requests.get(api_url("/public/config"), timeout=T).json()
    assert c["test_mode"] is True and "numbers" in c and isinstance(c["ads"], list)


def test_incident_create_track_details_call112(admin, created):
    inc, d = new_incident(created)
    assert inc["status"] == "searching" and inc["alerted_ambulances"] >= 1
    det = requests.get(api_url(f"/admin/incidents/{inc['id']}"), headers=H(admin), timeout=T).json()
    assert len(det["alerted_hospitals"]) == 2
    tr = requests.get(api_url(f"/incidents/{inc['id']}/track"), params={"device_id": d}, timeout=T)
    assert tr.status_code == 200 and tr.json()["id"] == inc["id"]
    assert requests.get(api_url(f"/incidents/{inc['id']}/track"), params={"device_id": "wrongdevice"}, timeout=T).status_code in (403, 404)
    p = requests.patch(api_url(f"/incidents/{inc['id']}/details"), json={"device_id": d, "phone": "9876543210", "injured": 2, "conscious": True, "bleeding": False}, timeout=T).json()
    assert p["injured"] == 2 and p["has_phone"] is True and p["conscious"] is True
    c = requests.post(api_url(f"/incidents/{inc['id']}/call112"), json={"device_id": d, "answered": False}, timeout=T).json()
    assert c["call112"] == "no"
    # dedupe: same device within 10 min returns same incident
    again = requests.post(api_url("/incidents"), json={"device_id": d, "lat": 28.6139, "lng": 77.209}, timeout=T).json()
    assert again["id"] == inc["id"]
    # block reporter -> 403
    b = requests.post(api_url(f"/admin/incidents/{inc['id']}/action"), json={"action": "block_reporter", "note": "TEST"}, headers=H(admin), timeout=T)
    assert b.status_code == 200
    r = requests.post(api_url("/incidents"), json={"device_id": d, "lat": 28.6, "lng": 77.2}, timeout=T)
    assert r.status_code == 403


def test_concurrent_accept_hospital_and_progress(admin, parts, created):
    inc, d = new_incident(created)
    a1, a2 = parts["amb1@demo.test"], parts["amb2@demo.test"]
    res = {}

    def acc(k, tok):
        res[k] = requests.post(api_url(f"/amb/incidents/{inc['id']}/accept"), headers=H(tok), timeout=T)

    th = [threading.Thread(target=acc, args=(k, t[0])) for k, t in (("a1", a1), ("a2", a2))]
    [t.start() for t in th]
    [t.join() for t in th]
    codes = sorted([res["a1"].status_code, res["a2"].status_code])
    assert codes == [200, 409], {k: (v.status_code, v.text) for k, v in res.items()}
    loser_key = "a1" if res["a1"].status_code == 409 else "a2"
    assert "Taken" in res[loser_key].json()["detail"]
    winner, loser = (a2, a1) if loser_key == "a1" else (a1, a2)
    feed = requests.get(api_url("/amb/feed"), headers=H(loser[0]), timeout=T).json()
    item = [a for a in feed["alerts"] if a["id"] == inc["id"]]
    assert item and item[0]["taken"] is True

    # hospitals: the 2 alerted ones; first declines, second accepts
    det = requests.get(api_url(f"/admin/incidents/{inc['id']}"), headers=H(admin), timeout=T).json()
    alerted = [h["id"] for h in det["alerted_hospitals"]]
    htok = {v[1]: v[0] for k, v in parts.items() if k.startswith("hospital")}
    assert requests.post(api_url(f"/hosp/incidents/{inc['id']}/decline"), headers=H(htok[alerted[0]]), timeout=T).status_code == 200
    r = requests.post(api_url(f"/hosp/incidents/{inc['id']}/accept"), headers=H(htok[alerted[1]]), timeout=T)
    assert r.status_code == 200 and r.json()["assigned_to_me"] is True
    tr = requests.get(api_url(f"/incidents/{inc['id']}/track"), params={"device_id": d}, timeout=T).json()
    assert tr["hospital"]["id"] == alerted[1] and tr["hospital"]["confirmed"] is True
    assert tr["ambulance"] is not None and tr["ambulance"].get("distance_km") is not None

    # driver changes hospital -> NOT CONFIRMED until it accepts
    other = [h for h in htok if h != alerted[1]][0]
    ch = requests.post(api_url(f"/amb/incidents/{inc['id']}/change-hospital"), json={"hospital_id": other, "reason": "TEST needs neuro"}, headers=H(winner[0]), timeout=T)
    assert ch.status_code == 200, ch.text
    tr = requests.get(api_url(f"/incidents/{inc['id']}/track"), params={"device_id": d}, timeout=T).json()
    assert tr["hospital"]["id"] == other and tr["hospital"]["confirmed"] is False
    assert requests.post(api_url(f"/hosp/incidents/{inc['id']}/accept"), headers=H(htok[other]), timeout=T).status_code == 200
    tr = requests.get(api_url(f"/incidents/{inc['id']}/track"), params={"device_id": d}, timeout=T).json()
    assert tr["hospital"]["id"] == other and tr["hospital"]["confirmed"] is True

    for stage in ("arrived", "picked_up", "reached"):
        p = requests.post(api_url(f"/amb/incidents/{inc['id']}/progress"), json={"stage": stage}, headers=H(winner[0]), timeout=T)
        assert p.status_code == 200 and p.json()["status"] == stage


def test_cancel_reoffers(parts, created, admin):
    inc, d = new_incident(created)
    free = [v[0] for k, v in parts.items() if k.startswith("amb") and not requests.get(api_url("/amb/feed"), headers=H(v[0]), timeout=T).json()["active"]]
    assert free, "no free demo ambulance"
    tok = free[-1]
    assert requests.post(api_url(f"/amb/incidents/{inc['id']}/accept"), headers=H(tok), timeout=T).status_code == 200
    assert requests.post(api_url(f"/amb/incidents/{inc['id']}/cancel"), headers=H(tok), timeout=T).status_code == 200
    tr = requests.get(api_url(f"/incidents/{inc['id']}/track"), params={"device_id": d}, timeout=T).json()
    assert tr["status"] == "searching" and tr["ambulance"] is None and tr["alerted_ambulances"] >= 1


def test_admin_incident_actions(admin, parts, created):
    a, _ = new_incident(created)
    b, _ = new_incident(created)
    c, _ = new_incident(created)
    amb5 = parts["amb5@demo.test"][1]
    hosp = parts["hospital3@demo.test"][1]
    act = lambda i, body: requests.post(api_url(f"/admin/incidents/{i}/action"), json=body, headers=H(admin), timeout=T)
    r = act(a["id"], {"action": "assign_ambulance", "target_id": amb5})
    assert r.status_code == 200 and r.json()["status"] == "assigned"
    r = act(a["id"], {"action": "assign_hospital", "target_id": hosp})
    assert r.json()["hospital"]["confirmed"] is True
    assert act(b["id"], {"action": "merge", "target_id": a["id"]}).json()["status"] == "merged"
    assert act(c["id"], {"action": "mark_false", "note": "TEST"}).json()["status"] == "false"
    assert act(a["id"], {"action": "close"}).json()["status"] == "closed"
    assert act(a["id"], {"action": "assign_ambulance", "target_id": "nope"}).status_code == 400


def test_partner_register_approval(admin):
    em = f"test_{uuid.uuid4().hex[:8]}@example.com"
    base = {"kind": "ambulance", "email": em, "password": "Test@123", "name": "TEST_Amb", "phone": "9999988888", "vehicle_no": "dl01ab1234", "licence_no": "LIC1"}
    assert requests.post(api_url("/accounts/register"), json={**base, "agree_terms": False}, timeout=T).status_code == 400
    r = requests.post(api_url("/accounts/register"), json={**base, "agree_terms": True}, timeout=T)
    assert r.status_code == 200, r.text
    tok, aid = r.json()["token"], r.json()["account"]["id"]
    assert requests.post(api_url("/accounts/register"), json={**base, "agree_terms": True}, timeout=T).status_code == 409
    assert requests.get(api_url("/amb/feed"), headers=H(tok), timeout=T).status_code == 403
    up = lambda body: requests.patch(api_url(f"/admin/accounts/{aid}"), json=body, headers=H(admin), timeout=T)
    assert up({"approval": "rejected"}).status_code == 400
    assert up({"approval": "rejected", "reject_reason": "TEST blurry licence"}).json()["approval"] == "rejected"
    rs = requests.patch(api_url("/accounts/me"), json={"resubmit": True}, headers=H(tok), timeout=T)
    assert rs.json()["approval"] == "pending"
    assert up({"approval": "approved"}).json()["approval"] == "approved"
    assert requests.get(api_url("/amb/feed"), headers=H(tok), timeout=T).status_code == 200
    # search / suspend / reactivate / soft delete
    found = requests.get(api_url("/admin/accounts"), params={"q": em}, headers=H(admin), timeout=T).json()
    assert len(found) == 1 and found[0]["id"] == aid
    assert up({"suspended": True}).json()["suspended"] is True
    assert requests.post(api_url("/accounts/login"), json={"email": em, "password": "Test@123"}, timeout=T).status_code == 403
    assert up({"suspended": False}).json()["suspended"] is False
    assert requests.delete(api_url(f"/admin/accounts/{aid}"), headers=H(admin), timeout=T).status_code == 200
    assert requests.get(api_url("/admin/accounts"), params={"q": em}, headers=H(admin), timeout=T).json() == []
    # hospital requires address + pin
    hb = {"kind": "hospital", "email": "h" + em, "password": "Test@123", "name": "TEST_Hosp", "phone": "9999977777", "agree_terms": True}
    assert requests.post(api_url("/accounts/register"), json=hb, timeout=T).status_code == 400
    r = requests.post(api_url("/accounts/register"), json={**hb, "address": "TEST addr", "lat": 28.5, "lng": 77.1}, timeout=T)
    assert r.status_code == 200 and r.json()["account"]["approval"] == "pending"
    assert requests.get(api_url("/hosp/feed"), headers=H(r.json()["token"]), timeout=T).status_code == 403
    requests.delete(api_url(f"/admin/accounts/{r.json()['account']['id']}"), headers=H(admin), timeout=T)


def test_admin_misc(admin):
    h = H(admin)
    d = requests.get(api_url("/admin/dashboard"), headers=h, timeout=T).json()
    for k in ("today_accidents", "active_ambulances", "unanswered", "pending_approvals", "alerts"):
        assert k in d
    assert d["active_ambulances"] >= 1
    live = requests.get(api_url("/admin/live"), headers=h, timeout=T).json()
    assert len(live["ambulances"]) >= 5 and len(live["hospitals"]) >= 3
    assert requests.get(api_url("/admin/dashboard"), timeout=T).status_code in (401, 403)
    # ads
    assert requests.post(api_url("/admin/ads"), json={"title": "TEST Instant loan"}, headers=h, timeout=T).status_code == 400
    made = []
    try:
        for i in range(6):
            r = requests.post(api_url("/admin/ads"), json={"title": f"TEST ad {i}", "active": True, "order": i + 1}, headers=h, timeout=T)
            if r.status_code != 200:
                break
            made.append(r.json()["id"])
        assert r.status_code == 400 and "5" in r.json()["detail"]
    finally:
        for i in made:
            requests.delete(api_url(f"/admin/ads/{i}"), headers=h, timeout=T)
    # terms: new public version with identical text
    cur = requests.get(api_url("/terms/public"), timeout=T).json()
    nv = requests.post(api_url("/admin/terms/public"), json={"text": cur["text"]}, headers=h, timeout=T).json()
    assert nv["version"] == cur["version"] + 1
    at = requests.get(api_url("/admin/terms"), headers=h, timeout=T).json()
    assert len(at["ambulance"]["accepted"]) >= 5
    # settings drill toggle
    s = requests.patch(api_url("/admin/settings"), json={"drill_mode": True}, headers=h, timeout=T).json()
    assert s["drill_mode"] is True
    s = requests.patch(api_url("/admin/settings"), json={"drill_mode": False}, headers=h, timeout=T).json()
    assert s["drill_mode"] is False and s["test_mode"] is True
    # volunteers
    assert requests.post(api_url("/volunteers"), json={"name": "TEST_Vol", "phone": "9000000001", "skills": "first aid"}, timeout=T).json()["ok"]
    vols = requests.get(api_url("/admin/volunteers"), headers=h, timeout=T).json()
    v = [x for x in vols if x["name"] == "TEST_Vol"][0]
    assert requests.patch(api_url(f"/admin/volunteers/{v['id']}"), params={"approved": True}, headers=h, timeout=T).status_code == 200
    # first aid PUT with same content
    fa = requests.get(api_url("/first-aid"), timeout=T).json()[0]
    body = {k: fa[k] for k in ("title_en", "title_hi", "steps_en", "steps_hi", "icon")}
    assert requests.put(api_url(f"/admin/first-aid/{fa['id']}"), json=body, headers=h, timeout=T).status_code == 200
    logs = requests.get(api_url("/admin/logs"), headers=h, timeout=T).json()
    assert logs["actions"] and logs["notifications"]
    csv = requests.get(api_url("/admin/export.csv"), params={"token": admin}, timeout=T)
    assert csv.status_code == 200 and csv.text.startswith("id,created_at")
    assert requests.get(api_url("/admin/export.csv"), params={"token": "bad"}, timeout=T).status_code in (401, 403)

