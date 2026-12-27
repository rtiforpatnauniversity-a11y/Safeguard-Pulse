import logging
import os
from html import escape

import httpx

from email_guard import _assert_safe_email

logger = logging.getLogger(__name__)
EMAIL_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
EMAIL_FROM_NAME = "Rescue Link"
EMAIL_REPLY_TO = None


def enabled() -> bool:
    return bool(os.environ.get("EMERGENT_EMAIL_KEY"))


def alert_html(title: str, message: str) -> str:
    """Server-side template; every value is escaped."""
    return (
        '<table role="presentation" width="100%" style="background:#F5FAF9"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#0B1F1D">'
        f'<p style="font-size:12px;font-weight:bold;color:#DC2626;letter-spacing:1px">{escape(EMAIL_FROM_NAME).upper()} ALERT</p>'
        f'<h2 style="margin:0 0 12px">{escape(title)}</h2>'
        f'<p style="font-size:16px;line-height:24px">{escape(message)}</p>'
        '<p style="font-size:14px">Open the Rescue Link app to respond.</p>'
        f'<p style="font-size:12px;color:#6B8480">Sent by {escape(EMAIL_FROM_NAME)}. We never ask for your password or card details by email.</p>'
        '</td></tr></table>'
    )


async def send_email(*, to: list[str], subject: str, html: str, idempotency_key: str | None = None) -> str:
    """Send one email; raises RuntimeError with a short reason on failure."""
    _assert_safe_email(subject, html)
    key = os.environ.get("EMERGENT_EMAIL_KEY")
    if not key:
        raise RuntimeError("Email is not configured yet")
    payload = {"to": to, "subject": subject, "html": html, "from_name": EMAIL_FROM_NAME}
    if idempotency_key:
        payload["idempotency_key"] = idempotency_key
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(f"{EMAIL_BASE.rstrip('/')}/api/v1/email/send", headers={"X-Email-Key": key}, json=payload)
    if resp.status_code == 202:
        return resp.json().get("id", "")
    try:
        err = resp.json()
    except ValueError:
        err = {}
    logger.warning("Email send failed %s: %s", resp.status_code, err.get("code") or err.get("error") or resp.text[:200])
    raise RuntimeError(err.get("code") or f"email failed ({resp.status_code})")
