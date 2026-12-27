"""Shared database, settings, crypto, geo and notification helpers."""
import hashlib
import logging
import math
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from cryptography.fernet import Fernet, InvalidToken
from dotenv import load_dotenv
from fastapi import Header, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
logger = logging.getLogger("rescue")
fernet = Fernet(os.environ["DATA_ENCRYPTION_KEY"].encode())

DEFAULT_SETTINGS: dict[str, Any] = {
    "radii_km": [10, 20, 30],
    "ambulance_wait_s": 30,
    "hospital_wait_s": 60,
    "hospitals_initial": 2,
    "stale_location_s": 60,
    "busy_reminder_min": 10,
    "photo_retention_days": 30,
    "numbers": {"police": "112", "ambulance": "108"},
    "pilot_area": {"name": "New Delhi", "lat": 28.6139, "lng": 77.2090},
    "test_mode": True,
    "drill_mode": False,
    "api_keys": {"exotel": "", "twilio": "", "sms_gateway": "", "email": "", "push": ""},
    "dlt_ids": {"entity_id": "", "alert_template_id": "", "otp_template_id": ""},
}


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: Optional[datetime] = None) -> str:
    return (dt or now()).isoformat()


def parse(ts: Optional[str]) -> Optional[datetime]:
    return datetime.fromisoformat(ts) if ts else None


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def enc(value: Optional[str]) -> str:
    return fernet.encrypt(value.encode()).decode() if value else ""


def dec(value: Optional[str]) -> str:
    if not value:
        return ""
    try:
        return fernet.decrypt(value.encode()).decode()
    except InvalidToken:
        return ""


def sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def km_between(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(math.sqrt(a)), 2)


def eta_min(km: float) -> int:
    """Rough urban ambulance speed of 35 km/h, minimum 1 minute."""
    return max(1, round(km / 35 * 60))


async def get_settings() -> dict[str, Any]:
    doc = await db.settings.find_one({"id": "global"}, {"_id": 0})
    if not doc:
        doc = {"id": "global", **DEFAULT_SETTINGS}
        await db.settings.insert_one(doc.copy())
    return {**DEFAULT_SETTINGS, **doc}


async def notify(channel: str, to: str, message: str, ref: str = "", phone: str = "", accept: Optional[dict[str, str]] = None) -> None:
    """Push / email stay SIMULATED. SMS and calls go out for real through Twilio when its secrets are set and a phone is known."""
    import emailer
    import twilio_service

    record: dict[str, Any] = {"id": new_id("ntf"), "channel": channel, "to": to, "message": message, "ref": ref, "status": "SIMULATED", "at": iso()}
    number = twilio_service.e164(phone) if phone else None
    if channel in ("sms", "call") and number and twilio_service.enabled():
        try:
            if channel == "sms":
                record["sid"] = await twilio_service.send_sms(number, f"Rescue Link: {message}")
            else:
                token = None
                if accept:
                    token = new_id("ct") + new_id("x")
                    await db.call_tokens.insert_one({"token": token, **accept, "used": False, "at": iso()})
                record["sid"] = await twilio_service.place_call(number, message, token)
            record["status"] = "SENT"
        except Exception as exc:  # provider errors must never break dispatch
            record.update({"status": "FAILED", "error": str(exc)[:300]})
            logger.warning("twilio %s failed: %s", channel, exc)
    if channel == "email" and "@" in to and emailer.enabled():
        try:
            record["sid"] = await emailer.send_email(to=[to], subject=f"Rescue Link: {message[:70]}", html=emailer.alert_html("Rescue Link alert", message), idempotency_key=f"{ref}-{to}-{abs(hash(message))}"[:200])
            record["status"] = "SENT"
        except Exception as exc:  # email trouble must never break dispatch
            record.update({"status": "FAILED", "error": str(exc)[:300]})
    await db.notifications.insert_one(record)


async def log_action(actor: str, action: str, detail: str = "") -> None:
    await db.action_log.insert_one({"id": new_id("log"), "actor": actor, "action": action, "detail": detail, "at": iso()})


async def admin_alert(kind: str, message: str, ref: str = "") -> None:
    existing = await db.admin_alerts.find_one({"kind": kind, "ref": ref, "resolved": False}, {"_id": 1})
    if existing:
        return
    await db.admin_alerts.insert_one({"id": new_id("alert"), "kind": kind, "message": message, "ref": ref, "resolved": False, "at": iso()})
    await notify("push", "admin", message, ref)
    if kind in ("approval", "unanswered", "hospital_unanswered", "call112_failed", "new_accident"):
        await notify("email", os.environ["ADMIN_EMAIL"], message, f"{kind}-{ref}")


async def session_subject(token: Optional[str], kinds: set[str]) -> dict[str, Any]:
    if not token:
        raise HTTPException(status_code=401, detail="Sign in required")
    session = await db.sessions.find_one({"token": token}, {"_id": 0})
    if not session or session["kind"] not in kinds:
        raise HTTPException(status_code=401, detail="Invalid session")
    if session["kind"] == "admin":
        admin = await db.admins.find_one({"id": session["subject_id"]}, {"_id": 0})
        if not admin:
            raise HTTPException(status_code=401, detail="Invalid session")
        return {**admin, "kind": "admin"}
    account = await db.accounts.find_one({"id": session["subject_id"]}, {"_id": 0})
    if not account:
        raise HTTPException(status_code=401, detail="Account not found")
    if account.get("suspended"):
        raise HTTPException(status_code=403, detail="This account is suspended. Contact the admin.")
    return account


def bearer(authorization: Optional[str]) -> Optional[str]:
    return authorization.removeprefix("Bearer ").strip() if authorization else None


async def current_account(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
    return await session_subject(bearer(authorization), {"ambulance", "hospital"})


async def current_admin(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
    return await session_subject(bearer(authorization), {"admin"})
