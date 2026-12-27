"""Rescue Link uploads: incident photo (object storage) -> admin can download; wrong device / no auth refused; >10MB 413."""
import base64
import uuid

import requests

from .conftest import api_url

ADMIN = {"email": "khangulamrasul12@gmail.com", "password": "Rehankhan786@"}
T = 90
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")


def test_incident_photo_upload_and_admin_download():
    admin = requests.post(api_url("/admin/login"), json=ADMIN, timeout=T).json()["token"]
    h = {"Authorization": f"Bearer {admin}"}
    d = f"TEST_dev_{uuid.uuid4().hex[:10]}"
    inc = requests.post(api_url("/incidents"), json={"device_id": d, "lat": 28.6139, "lng": 77.209}, timeout=T).json()
    try:
        r = requests.post(api_url(f"/incidents/{inc['id']}/photo"), data={"device_id": d}, files={"file": ("a.png", PNG, "image/png")}, timeout=T)
        assert r.status_code == 200, r.text
        assert "key" not in r.text.lower()
        bad = requests.post(api_url(f"/incidents/{inc['id']}/photo"), data={"device_id": "other"}, files={"file": ("a.png", PNG, "image/png")}, timeout=T)
        assert bad.status_code in (403, 404)
        big = requests.post(api_url(f"/incidents/{inc['id']}/photo"), data={"device_id": d}, files={"file": ("b.png", b"0" * (10 * 1024 * 1024 + 10), "image/png")}, timeout=T)
        assert big.status_code == 413, big.status_code
        det = requests.get(api_url(f"/admin/incidents/{inc['id']}"), headers=h, timeout=T).json()
        assert len(det["photos"]) == 1
        p = det["photos"][0]
        path = p.get("storage_path") or p.get("path")
        print("photo record", p)
        assert path and not path.startswith("/")
        dl = requests.get(api_url(f"/admin/files/{path}"), params={"token": admin}, timeout=T)
        assert dl.status_code == 200 and dl.content == PNG and dl.headers["content-type"].startswith("image/png")
        assert requests.get(api_url(f"/admin/files/{path}"), params={"token": "bad"}, timeout=T).status_code in (401, 403)
        assert requests.get(api_url(f"/admin/files/{path}"), timeout=T).status_code in (401, 403, 422)  # 422 when token missing
    finally:
        requests.post(api_url(f"/admin/incidents/{inc['id']}/action"), json={"action": "close", "note": "TEST cleanup"}, headers=h, timeout=T)
