"""Critical live checks for health, public feed, auth denial, and validation."""

import requests

from .conftest import api_url


def test_health_and_public_feed(client, base_url):
    health = client.get(api_url("/health"), timeout=60)
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}
    feed = client.get(api_url("/reports/public"), timeout=60)
    assert feed.status_code == 200
    assert isinstance(feed.json(), list)


def test_auth_endpoints_reject_missing_and_invalid_sessions(client):
    assert client.get(api_url("/auth/me"), timeout=60).status_code == 401
    assert client.get(api_url("/auth/me"), headers={"Authorization": "Bearer invalid-test-token"}, timeout=60).status_code == 401
    exchange = client.post(api_url("/auth/session"), json={"session_id": "invalid-test-session"}, timeout=60)
    assert exchange.status_code == 401


def test_protected_report_routes_reject_anonymous(client):
    mine = client.get(api_url("/reports/mine"), timeout=60)
    create = client.post(api_url("/reports"), json={"description": "TEST_report", "severity": "high", "latitude": 1, "longitude": 1}, timeout=60)
    assert mine.status_code == 401
    assert create.status_code == 401
