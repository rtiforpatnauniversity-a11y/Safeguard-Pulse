"""Rescue Link admin login: wrong email, lockout after 5 wrong passwords, reset unlocks."""
import requests

from .conftest import api_url

EMAIL, PW = "khangulamrasul12@gmail.com", "Rehankhan786@"


def test_admin_lock_and_reset():
    print("pre must_change", requests.post(api_url("/admin/login"), json={"email": EMAIL, "password": PW}, timeout=60).json().get("must_change"))
    assert requests.post(api_url("/admin/login"), json={"email": "other@x.com", "password": PW}, timeout=60).status_code == 403
    codes = [requests.post(api_url("/admin/login"), json={"email": EMAIL, "password": "wrong!"}, timeout=60) for _ in range(5)]
    assert all(c.status_code == 401 for c in codes) and "5/5" in codes[-1].json()["detail"]
    assert requests.post(api_url("/admin/login"), json={"email": EMAIL, "password": PW}, timeout=60).status_code == 423
    assert requests.post(api_url("/admin/reset-password"), json={"email": "x@y.com", "password": ""}, timeout=60).status_code == 403
    assert requests.post(api_url("/admin/reset-password"), json={"email": EMAIL, "password": ""}, timeout=60).status_code == 200
    ok = requests.post(api_url("/admin/login"), json={"email": EMAIL, "password": PW}, timeout=60)
    assert ok.status_code == 200 and ok.json()["token"]
    print("post must_change", ok.json().get("must_change"))
