import asyncio
import csv
import io
import os
from contextlib import suppress
from datetime import timedelta
from typing import Any, Optional

import bcrypt
from fastapi import APIRouter, Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel, ReturnDocument
from starlette.concurrency import run_in_threadpool

from core import admin_alert, bearer, client, current_account, current_admin, db, dec, enc, eta_min, get_settings, iso, km_between, log_action, logger, new_id, notify, now, parse, session_subject, sha
from dispatch import ACTIVE_STATUSES, alert_hospitals, assign_best_hospital, injury_summary, ring_ambulances, start_dispatch, timeline, watchdog_loop
from seed import remove_demo_fleet, seed_admin, seed_content, seed_demo_fleet
from storage import get_object, put_object

app = FastAPI(title="Rescue Link API")
api = APIRouter(prefix="/api")
IMAGE_TYPES = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "pdf": "application/pdf"}
MAX_UPLOAD = 10 * 1024 * 1024
EMAIL_RE = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


# ---------- models ----------
class IncidentCreate(BaseModel):
    device_id: str = Field(min_length=6, max_length=80)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    landmark: str = Field(default="", max_length=300)
    gps_ok: bool = True


class IncidentDetails(BaseModel):
    device_id: str
    phone: Optional[str] = Field(default=None, max_length=20)
    injured: Optional[int] = Field(default=None, ge=0, le=200)
    conscious: Optional[bool] = None
    breathing: Optional[bool] = None
    bleeding: Optional[bool] = None
    landmark: Optional[str] = Field(default=None, max_length=300)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)


class Call112(BaseModel):
    device_id: str
    answered: bool


class RegisterInput(BaseModel):
    kind: str = Field(pattern="^(ambulance|hospital)$")
    email: str = Field(pattern=EMAIL_RE, max_length=200)
    password: str = Field(min_length=6, max_length=128)
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=6, max_length=20)
    agree_terms: bool
    vehicle_no: str = Field(default="", max_length=30)
    licence_no: str = Field(default="", max_length=60)
    amb_type: str = Field(default="government", pattern="^(government|free|charity|private)$")
    equipment: list[str] = Field(default_factory=list, max_length=20)
    address: str = Field(default="", max_length=300)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    facilities: list[str] = Field(default_factory=list, max_length=30)


class LoginInput(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=128)


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)
    vehicle_no: Optional[str] = Field(default=None, max_length=30)
    licence_no: Optional[str] = Field(default=None, max_length=60)
    amb_type: Optional[str] = Field(default=None, pattern="^(government|free|charity|private)$")
    equipment: Optional[list[str]] = None
    address: Optional[str] = Field(default=None, max_length=300)
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    facilities: Optional[list[str]] = None
    resubmit: bool = False


class LocationInput(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class DutyInput(BaseModel):
    duty: str = Field(pattern="^(available|busy|breakdown)$")


class ProgressInput(BaseModel):
    stage: str = Field(pattern="^(arrived|picked_up|reached)$")


class ChangeHospital(BaseModel):
    hospital_id: str
    reason: str = Field(min_length=3, max_length=300)


class Availability(BaseModel):
    doctor: bool
    surgeon: bool
    icu_beds: int = Field(ge=0, le=999)
    blood: dict[str, bool] = Field(default_factory=dict)


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class AccountAdminUpdate(BaseModel):
    approval: Optional[str] = Field(default=None, pattern="^(pending|approved|rejected)$")
    reject_reason: Optional[str] = Field(default=None, max_length=300)
    suspended: Optional[bool] = None
    name: Optional[str] = Field(default=None, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)


class IncidentAction(BaseModel):
    action: str = Field(pattern="^(assign_ambulance|assign_hospital|merge|mark_false|close|block_reporter)$")
    target_id: Optional[str] = None
    note: str = Field(default="", max_length=300)


class AdInput(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    link: str = Field(default="", max_length=500)
    order: int = Field(default=1, ge=1, le=99)
    start: Optional[str] = None
    end: Optional[str] = None
    active: bool = True
    category: str = Field(default="general", max_length=40)


class TermsInput(BaseModel):
    text: str = Field(min_length=10, max_length=20000)


class FirstAidInput(BaseModel):
    title_en: str
    title_hi: str
    steps_en: list[str]
    steps_hi: list[str]
    icon: str = "medkit"


class VolunteerInput(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    phone: str = Field(min_length=6, max_length=20)
    skills: str = Field(default="", max_length=300)


BLOCKED_AD_WORDS = ("loan", "gambl", "betting", "casino", "lottery", "cure", "miracle")


# ---------- helpers ----------
def account_public(doc: dict[str, Any]) -> dict[str, Any]:
    keep = ("id", "kind", "email", "name", "vehicle_no", "amb_type", "equipment", "address", "lat", "lng", "facilities", "availability", "approval", "reject_reason", "suspended", "documents", "duty", "busy_since", "location_at", "terms_version", "terms_accepted_at", "is_demo", "created_at", "stale_warned", "busy_reminded")
    out = {k: doc.get(k) for k in keep if k in doc}
    out["phone"] = dec(doc.get("phone_enc"))
    out["licence_no"] = dec(doc.get("licence_enc"))
    return out


async def make_session(kind: str, subject_id: str) -> str:
    token = new_id("tok") + new_id("x")
    await db.sessions.insert_one({"token": token, "kind": kind, "subject_id": subject_id, "created_at": now(), "expires_at": now() + timedelta(days=30)})
    return token


async def get_incident(incident_id: str) -> dict[str, Any]:
    doc = await db.incidents.find_one({"id": incident_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Incident not found")
    return doc


async def reporter_incident(incident_id: str, device_id: str) -> dict[str, Any]:
    doc = await get_incident(incident_id)
    if doc["device_id"] != device_id:
        raise HTTPException(status_code=403, detail="This report belongs to another device")
    return doc


async def store_upload(file: UploadFile, folder: str) -> dict[str, Any]:
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(status_code=413, detail="File too large (max 10 MB)")
    ext = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else "jpg"
    content_type = IMAGE_TYPES.get(ext, file.content_type or "application/octet-stream")
    path = f"rescue-link/{folder}/{new_id('f')}.{ext}"
    try:
        result = await run_in_threadpool(put_object, path, data, content_type)
    except Exception as exc:
        logger.warning("upload failed: %s", exc)
        raise HTTPException(status_code=503, detail="Upload failed, please retry") from exc
    record = {"id": new_id("file"), "path": result.get("path", path), "name": file.filename or "file", "content_type": content_type, "at": iso()}
    await db.files.insert_one({**record, "folder": folder})
    return record


async def track_view(incident: dict[str, Any]) -> dict[str, Any]:
    out = {k: incident.get(k) for k in ("id", "status", "lat", "lng", "landmark", "created_at", "warnings", "call112", "injured", "conscious", "breathing", "bleeding", "drill", "merged_into")}
    out["timeline"] = incident.get("timeline", [])[-12:]
    out["photo_count"] = len(incident.get("photos", []))
    out["has_phone"] = bool(incident.get("phone_enc"))
    out["alerted_ambulances"] = len(incident.get("alerted_amb", []))
    out["ambulance"] = None
    out["hospital"] = None
    if incident.get("ambulance_id"):
        amb = await db.accounts.find_one({"id": incident["ambulance_id"]}, {"_id": 0})
        if amb:
            dist = km_between(incident["lat"], incident["lng"], amb["lat"], amb["lng"]) if amb.get("lat") is not None else None
            out["ambulance"] = {"name": amb["name"], "phone": dec(amb.get("phone_enc")), "vehicle_no": amb.get("vehicle_no", ""), "lat": amb.get("lat"), "lng": amb.get("lng"), "distance_km": dist, "eta_min": eta_min(dist) if dist is not None else None, "location_at": amb.get("location_at")}
    if incident.get("hospital_id"):
        hosp = await db.accounts.find_one({"id": incident["hospital_id"]}, {"_id": 0})
        if hosp:
            dist = km_between(incident["lat"], incident["lng"], hosp["lat"], hosp["lng"])
            amb_leg = (out["ambulance"] or {}).get("distance_km") or 0
            out["hospital"] = {"id": hosp["id"], "name": hosp["name"], "phone": dec(hosp.get("phone_enc")), "address": hosp.get("address", ""), "lat": hosp["lat"], "lng": hosp["lng"], "confirmed": bool(incident.get("hospital_confirmed")), "distance_km": dist, "eta_min": eta_min(dist + (0 if incident["status"] == "picked_up" else amb_leg))}
    return out


# ---------- public ----------
@api.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@api.get("/public/config")
async def public_config() -> dict[str, Any]:
    settings = await get_settings()
    today = iso()
    ads = []
    async for ad in db.ads.find({"active": True, "deleted": {"$ne": True}}, {"_id": 0}).sort("order", ASCENDING):
        if (ad.get("start") and ad["start"] > today) or (ad.get("end") and ad["end"] < today) or not ad.get("image_path"):
            continue
        ads.append({"id": ad["id"], "title": ad["title"], "link": ad.get("link", "")})
        if len(ads) == 5:
            break
    return {"numbers": settings["numbers"], "test_mode": settings["test_mode"], "drill_mode": settings["drill_mode"], "pilot_area": settings["pilot_area"], "ads": ads}


@api.get("/public/ads/{ad_id}/image")
async def ad_image(ad_id: str) -> Response:
    ad = await db.ads.find_one({"id": ad_id, "deleted": {"$ne": True}}, {"_id": 0})
    if not ad or not ad.get("image_path"):
        raise HTTPException(status_code=404, detail="Ad not found")
    data, content_type = await run_in_threadpool(get_object, ad["image_path"])
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "public, max-age=3600"})


@api.post("/public/ads/{ad_id}/{event}")
async def ad_event(ad_id: str, event: str) -> dict[str, bool]:
    if event not in ("view", "tap"):
        raise HTTPException(status_code=400, detail="Unknown event")
    await db.ads.update_one({"id": ad_id}, {"$inc": {"views" if event == "view" else "taps": 1}})
    return {"ok": True}


@api.post("/incidents")
async def create_incident(payload: IncidentCreate) -> dict[str, Any]:
    if await db.blocked_devices.find_one({"device_id": payload.device_id}, {"_id": 1}):
        raise HTTPException(status_code=403, detail="Reporting is blocked from this device. Please call 112.")
    if payload.lat is None or payload.lng is None:
        raise HTTPException(status_code=400, detail="Move the map pin to the accident spot first")
    recent = await db.incidents.find_one({"device_id": payload.device_id, "status": {"$in": ACTIVE_STATUSES}, "created_at": {"$gte": iso(now() - timedelta(minutes=10))}}, {"_id": 0})
    if recent:
        return await track_view(recent)
    settings = await get_settings()
    doc = {"id": new_id("inc"), "device_id": payload.device_id, "lat": payload.lat, "lng": payload.lng, "landmark": payload.landmark, "gps_ok": payload.gps_ok, "drill": settings["drill_mode"], "status": "searching", "radius_idx": 0, "round_at": iso(), "hosp_round_at": iso(), "alerted_amb": [], "declined_amb": [], "ambulance_id": None, "hosp_alerted": [], "hosp_declined": [], "hosp_accepts": [], "hospital_id": None, "hospital_confirmed": False, "warnings": [], "photos": [], "call112": None, "timeline": [timeline("Accident reported" + (" (DRILL)" if settings["drill_mode"] else ""))], "created_at": iso()}
    await db.incidents.insert_one(doc.copy())
    await start_dispatch(doc)
    return await track_view(await get_incident(doc["id"]))


@api.get("/incidents/{incident_id}/track")
async def track(incident_id: str, device_id: str = Query(...)) -> dict[str, Any]:
    return await track_view(await reporter_incident(incident_id, device_id))


@api.patch("/incidents/{incident_id}/details")
async def incident_details(incident_id: str, payload: IncidentDetails) -> dict[str, Any]:
    incident = await reporter_incident(incident_id, payload.device_id)
    changes: dict[str, Any] = {k: v for k, v in payload.model_dump(exclude={"device_id", "phone"}).items() if v is not None}
    if payload.phone:
        changes["phone_enc"] = enc(payload.phone)
    if changes:
        await db.incidents.update_one({"id": incident["id"]}, {"$set": changes, "$push": {"timeline": timeline("Reporter added details")}})
    return await track_view(await get_incident(incident_id))


@api.post("/incidents/{incident_id}/call112")
async def call_112(incident_id: str, payload: Call112) -> dict[str, Any]:
    incident = await reporter_incident(incident_id, payload.device_id)
    await db.incidents.update_one({"id": incident["id"]}, {"$set": {"call112": "yes" if payload.answered else "no"}, "$push": {"timeline": timeline("112 answered" if payload.answered else "112 could not connect")}})
    if not payload.answered:
        await admin_alert("call112_failed", f"Reporter could not reach 112 for incident {incident_id[-6:]}", incident_id)
    return await track_view(await get_incident(incident_id))


@api.post("/incidents/{incident_id}/photo")
async def incident_photo(incident_id: str, device_id: str = Form(...), file: UploadFile = File(...)) -> dict[str, Any]:
    incident = await reporter_incident(incident_id, device_id)
    if len(incident.get("photos", [])) >= 6:
        raise HTTPException(status_code=400, detail="Maximum 6 photos")
    record = await store_upload(file, f"incidents/{incident_id}")
    await db.incidents.update_one({"id": incident_id}, {"$push": {"photos": record, "timeline": timeline("Photo added")}})
    return {"ok": True, "photo_count": len(incident.get("photos", [])) + 1}


@api.get("/first-aid")
async def first_aid() -> list[dict[str, Any]]:
    return await db.first_aid.find({}, {"_id": 0}).to_list(50)


@api.get("/terms/{kind}")
async def terms(kind: str) -> dict[str, Any]:
    doc = await db.terms.find_one({"kind": kind}, {"_id": 0}, sort=[("version", DESCENDING)])
    if not doc:
        raise HTTPException(status_code=404, detail="Terms not found")
    return doc


@api.post("/volunteers")
async def volunteer(payload: VolunteerInput) -> dict[str, bool]:
    await db.volunteers.insert_one({"id": new_id("vol"), "name": payload.name, "phone_enc": enc(payload.phone), "skills": payload.skills, "approved": False, "at": iso()})
    return {"ok": True}


# ---------- partner accounts ----------
@api.post("/accounts/register")
async def register(payload: RegisterInput) -> dict[str, Any]:
    if not payload.agree_terms:
        raise HTTPException(status_code=400, detail="Please tick I agree to the terms")
    email = payload.email.strip().lower()
    if await db.accounts.find_one({"email": email, "deleted": {"$ne": True}}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="This email is already registered")
    if payload.kind == "ambulance" and (not payload.vehicle_no or not payload.licence_no):
        raise HTTPException(status_code=400, detail="Vehicle number and licence are required")
    if payload.kind == "hospital" and (payload.lat is None or not payload.address):
        raise HTTPException(status_code=400, detail="Address and map pin are required")
    terms_doc = await terms(payload.kind)
    password_hash = await run_in_threadpool(lambda: bcrypt.hashpw(payload.password.encode(), bcrypt.gensalt()).decode())
    doc: dict[str, Any] = {"id": new_id("amb" if payload.kind == "ambulance" else "hosp"), "kind": payload.kind, "email": email, "password_hash": password_hash, "name": payload.name.strip(), "phone_enc": enc(payload.phone), "phone_hash": sha(payload.phone), "approval": "pending", "suspended": False, "documents": [], "terms_version": terms_doc["version"], "terms_accepted_at": iso(), "email_verified": False, "created_at": iso()}
    if payload.kind == "ambulance":
        doc.update({"vehicle_no": payload.vehicle_no.upper(), "licence_enc": enc(payload.licence_no), "amb_type": payload.amb_type, "equipment": payload.equipment, "duty": "available", "lat": None, "lng": None, "location_at": None})
    else:
        doc.update({"address": payload.address, "lat": payload.lat, "lng": payload.lng, "facilities": payload.facilities, "availability": {"doctor": True, "surgeon": False, "icu_beds": 0, "blood": {}}})
    await db.accounts.insert_one(doc.copy())
    await notify("email", email, "Registration received. Waiting for admin approval.", doc["id"])
    await admin_alert("approval", f"New {payload.kind} registration: {doc['name']}", doc["id"])
    return {"token": await make_session(payload.kind, doc["id"]), "account": account_public(doc)}


@api.post("/accounts/login")
async def account_login(payload: LoginInput) -> dict[str, Any]:
    doc = await db.accounts.find_one({"email": payload.email.strip().lower(), "deleted": {"$ne": True}}, {"_id": 0})
    ok = bool(doc) and await run_in_threadpool(lambda: bcrypt.checkpw(payload.password.encode(), doc["password_hash"].encode()))
    if not ok:
        raise HTTPException(status_code=401, detail="Incorrect email or password")
    if doc.get("suspended"):
        raise HTTPException(status_code=403, detail="This account is suspended. Contact the admin.")
    return {"token": await make_session(doc["kind"], doc["id"]), "account": account_public(doc)}


@api.get("/accounts/me")
async def account_me(account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    latest = await terms(account["kind"])
    return {**account_public(account), "terms_latest": latest["version"]}


@api.patch("/accounts/me")
async def account_update(payload: ProfileUpdate, account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    changes = {k: v for k, v in payload.model_dump(exclude={"phone", "licence_no", "resubmit"}).items() if v is not None}
    if payload.phone:
        changes.update({"phone_enc": enc(payload.phone), "phone_hash": sha(payload.phone)})
    if payload.licence_no:
        changes["licence_enc"] = enc(payload.licence_no)
    if payload.resubmit and account.get("approval") == "rejected":
        changes.update({"approval": "pending", "reject_reason": ""})
        await admin_alert("approval", f"{account['name']} re-submitted documents", account["id"])
    await db.accounts.update_one({"id": account["id"]}, {"$set": changes})
    return account_public({**account, **changes})


@api.post("/accounts/documents")
async def account_document(file: UploadFile = File(...), account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    record = await store_upload(file, f"documents/{account['id']}")
    await db.accounts.update_one({"id": account["id"]}, {"$push": {"documents": record}})
    return record


@api.post("/accounts/terms/accept")
async def accept_terms(account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    latest = await terms(account["kind"])
    await db.accounts.update_one({"id": account["id"]}, {"$set": {"terms_version": latest["version"], "terms_accepted_at": iso()}})
    return {"ok": True, "version": latest["version"]}


@api.post("/accounts/logout")
async def account_logout(authorization: Optional[str] = Header(default=None)) -> dict[str, bool]:
    await db.sessions.delete_one({"token": bearer(authorization)})
    return {"ok": True}


def require_approved(account: dict[str, Any], kind: str) -> None:
    if account["kind"] != kind:
        raise HTTPException(status_code=403, detail=f"Only {kind} accounts can do this")
    if account.get("approval") != "approved":
        raise HTTPException(status_code=403, detail="Waiting for admin approval")


# ---------- ambulance ----------
@api.post("/amb/location")
async def amb_location(payload: LocationInput, account: dict[str, Any] = Depends(current_account)) -> dict[str, bool]:
    if account["kind"] != "ambulance":
        raise HTTPException(status_code=403, detail="Ambulance only")
    await db.accounts.update_one({"id": account["id"]}, {"$set": {"lat": payload.lat, "lng": payload.lng, "location_at": iso(), "stale_warned": False}})
    if account.get("stale_warned"):
        await db.admin_alerts.update_many({"kind": "stale_location", "ref": account["id"], "resolved": False}, {"$set": {"resolved": True}})
    return {"ok": True}


@api.post("/amb/duty")
async def amb_duty(payload: DutyInput, account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    require_approved(account, "ambulance")
    changes = {"duty": payload.duty, "busy_since": iso() if payload.duty != "available" else None, "busy_reminded": False}
    await db.accounts.update_one({"id": account["id"]}, {"$set": changes})
    return account_public({**account, **changes})


async def amb_incident_view(incident: dict[str, Any], amb: dict[str, Any]) -> dict[str, Any]:
    view = await track_view(incident)
    view["phone"] = dec(incident.get("phone_enc"))
    view["taken"] = bool(incident.get("ambulance_id")) and incident.get("ambulance_id") != amb["id"]
    view["mine"] = incident.get("ambulance_id") == amb["id"]
    view["declined"] = amb["id"] in incident.get("declined_amb", [])
    view["injury_summary"] = injury_summary(incident)
    if amb.get("lat") is not None:
        view["distance_km"] = km_between(amb["lat"], amb["lng"], incident["lat"], incident["lng"])
        view["eta_min"] = eta_min(view["distance_km"])
    return view


@api.get("/amb/feed")
async def amb_feed(account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    require_approved(account, "ambulance")
    active = await db.incidents.find_one({"ambulance_id": account["id"], "status": {"$in": ["assigned", "arrived", "picked_up"]}}, {"_id": 0})
    alerts = []
    since = iso(now() - timedelta(hours=2))
    async for incident in db.incidents.find({"alerted_amb": account["id"], "status": {"$in": ACTIVE_STATUSES}, "created_at": {"$gte": since}}, {"_id": 0}).sort("created_at", DESCENDING).limit(20):
        if active and incident["id"] == active["id"]:
            continue
        alerts.append(await amb_incident_view(incident, account))
    return {"account": account_public(account), "active": await amb_incident_view(active, account) if active else None, "alerts": alerts}


@api.post("/amb/incidents/{incident_id}/accept")
async def amb_accept(incident_id: str, account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    require_approved(account, "ambulance")
    if await db.incidents.find_one({"ambulance_id": account["id"], "status": {"$in": ["assigned", "arrived", "picked_up"]}}, {"_id": 1}):
        raise HTTPException(status_code=409, detail="Finish your current trip first")
    # Atomic first-accept-wins: only one driver can flip ambulance_id from null.
    won = await db.incidents.find_one_and_update(
        {"id": incident_id, "status": "searching", "ambulance_id": None, "alerted_amb": account["id"]},
        {"$set": {"ambulance_id": account["id"], "status": "assigned", "accepted_at": iso()}, "$pull": {"warnings": "no_ambulance_yet"}, "$push": {"timeline": timeline(f"Ambulance accepted: {account['name']} ({account.get('vehicle_no', '')})")}},
        return_document=ReturnDocument.AFTER, projection={"_id": 0},
    )
    if not won:
        raise HTTPException(status_code=409, detail="Taken - another ambulance accepted first")
    await db.admin_alerts.update_many({"ref": incident_id, "kind": "unanswered", "resolved": False}, {"$set": {"resolved": True}})
    await notify("sms", "reporter", f"Ambulance {account.get('vehicle_no', '')} accepted and is on the way. Driver {dec(account.get('phone_enc'))}", incident_id, phone=dec(won.get("phone_enc")))
    if won.get("hospital_id"):
        hosp = await db.accounts.find_one({"id": won["hospital_id"]}, {"_id": 0, "name": 1})
        await notify("push", (hosp or {}).get("name", "hospital"), f"Ambulance {account['name']} assigned to your incoming patient.", incident_id)
    return await amb_incident_view(won, account)


@api.post("/amb/incidents/{incident_id}/decline")
async def amb_decline(incident_id: str, account: dict[str, Any] = Depends(current_account)) -> dict[str, bool]:
    require_approved(account, "ambulance")
    await db.incidents.update_one({"id": incident_id}, {"$addToSet": {"declined_amb": account["id"]}})
    return {"ok": True}


@api.post("/amb/incidents/{incident_id}/cancel")
async def amb_cancel(incident_id: str, account: dict[str, Any] = Depends(current_account)) -> dict[str, bool]:
    require_approved(account, "ambulance")
    incident = await db.incidents.find_one_and_update(
        {"id": incident_id, "ambulance_id": account["id"], "status": {"$in": ["assigned", "arrived"]}},
        {"$set": {"ambulance_id": None, "status": "searching", "radius_idx": 0, "round_at": iso(), "alerted_amb": []}, "$addToSet": {"declined_amb": account["id"]}, "$push": {"timeline": timeline(f"{account['name']} cancelled - offering again")}},
        return_document=ReturnDocument.AFTER, projection={"_id": 0},
    )
    if not incident:
        raise HTTPException(status_code=400, detail="Cannot cancel this trip now")
    await admin_alert("driver_cancelled", f"{account['name']} cancelled incident {incident_id[-6:]}", incident_id)
    await ring_ambulances(incident, await get_settings())
    return {"ok": True}


@api.post("/amb/incidents/{incident_id}/progress")
async def amb_progress(incident_id: str, payload: ProgressInput, account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    require_approved(account, "ambulance")
    incident = await get_incident(incident_id)
    if incident.get("ambulance_id") != account["id"]:
        raise HTTPException(status_code=403, detail="Not your trip")
    labels = {"arrived": "Ambulance arrived at scene", "picked_up": "Patient picked up", "reached": "Reached hospital"}
    changes: dict[str, Any] = {"status": payload.stage, f"{payload.stage}_at": iso()}
    if payload.stage == "picked_up":
        changes["hospital_locked"] = True
    await db.incidents.update_one({"id": incident_id}, {"$set": changes, "$push": {"timeline": timeline(labels[payload.stage])}})
    await notify("sms", "reporter", labels[payload.stage], incident_id, phone=dec(incident.get("phone_enc")))
    return await amb_incident_view(await get_incident(incident_id), account)


@api.get("/amb/hospitals")
async def amb_hospitals(account: dict[str, Any] = Depends(current_account)) -> list[dict[str, Any]]:
    require_approved(account, "ambulance")
    items = []
    async for hosp in db.accounts.find({"kind": "hospital", "approval": "approved", "suspended": {"$ne": True}, "deleted": {"$ne": True}}, {"_id": 0}):
        dist = km_between(account["lat"], account["lng"], hosp["lat"], hosp["lng"]) if account.get("lat") is not None else None
        items.append({"id": hosp["id"], "name": hosp["name"], "address": hosp.get("address", ""), "distance_km": dist, "availability": hosp.get("availability", {})})
    return sorted(items, key=lambda h: h["distance_km"] if h["distance_km"] is not None else 9999)


@api.post("/amb/incidents/{incident_id}/change-hospital")
async def amb_change_hospital(incident_id: str, payload: ChangeHospital, account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    require_approved(account, "ambulance")
    incident = await get_incident(incident_id)
    hosp = await db.accounts.find_one({"id": payload.hospital_id, "kind": "hospital", "approval": "approved"}, {"_id": 0})
    if incident.get("ambulance_id") != account["id"] or not hosp:
        raise HTTPException(status_code=400, detail="Cannot change hospital")
    await db.incidents.update_one({"id": incident_id}, {"$set": {"hospital_id": hosp["id"], "hospital_confirmed": False, "hospital_locked": True, "hosp_accepts": [], "hosp_round_at": iso()}, "$addToSet": {"hosp_alerted": hosp["id"]}, "$push": {"timeline": timeline(f"Driver changed hospital to {hosp['name']}: {payload.reason}")}})
    await notify("call", hosp["name"], f"Ambulance diverting an accident patient to you. Medical reason: {payload.reason}.", incident_id, phone=dec(hosp.get("phone_enc")), accept={"kind": "hospital", "account_id": hosp["id"], "incident_id": incident_id})
    return await amb_incident_view(await get_incident(incident_id), account)


# ---------- hospital ----------
@api.patch("/hosp/availability")
async def hosp_availability(payload: Availability, account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    if account["kind"] != "hospital":
        raise HTTPException(status_code=403, detail="Hospital only")
    await db.accounts.update_one({"id": account["id"]}, {"$set": {"availability": payload.model_dump(), "availability_at": iso()}})
    return {"ok": True, "availability": payload.model_dump()}


@api.get("/hosp/feed")
async def hosp_feed(account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    require_approved(account, "hospital")
    alerts, incoming = [], []
    since = iso(now() - timedelta(hours=6))
    async for incident in db.incidents.find({"hosp_alerted": account["id"], "status": {"$in": ACTIVE_STATUSES + ["reached"]}, "created_at": {"$gte": since}}, {"_id": 0}).sort("created_at", DESCENDING).limit(30):
        view = await track_view(incident)
        view["injury_summary"] = injury_summary(incident)
        view["accepted_by_me"] = account["id"] in incident.get("hosp_accepts", [])
        view["declined_by_me"] = account["id"] in incident.get("hosp_declined", [])
        view["assigned_to_me"] = incident.get("hospital_id") == account["id"]
        view["distance_km"] = km_between(account["lat"], account["lng"], incident["lat"], incident["lng"])
        amb_leg = (view["ambulance"] or {}).get("distance_km") or 0
        view["eta_min"] = (view["hospital"] or {}).get("eta_min") if view["assigned_to_me"] and view["hospital"] else eta_min(view["distance_km"] + (0 if incident["status"] == "picked_up" else amb_leg))
        (incoming if view["assigned_to_me"] and view["hospital"] and view["hospital"]["confirmed"] else alerts).append(view)
    return {"account": account_public(account), "alerts": alerts, "incoming": incoming}


@api.post("/hosp/incidents/{incident_id}/{decision}")
async def hosp_decide(incident_id: str, decision: str, account: dict[str, Any] = Depends(current_account)) -> dict[str, Any]:
    require_approved(account, "hospital")
    if decision not in ("accept", "decline"):
        raise HTTPException(status_code=400, detail="Unknown decision")
    incident = await get_incident(incident_id)
    if account["id"] not in incident.get("hosp_alerted", []):
        raise HTTPException(status_code=403, detail="Not alerted for this incident")
    if decision == "decline":
        await db.incidents.update_one({"id": incident_id}, {"$addToSet": {"hosp_declined": account["id"]}, "$pull": {"hosp_accepts": account["id"]}, "$push": {"timeline": timeline(f"{account['name']} declined")}})
        if incident.get("hospital_id") == account["id"]:
            await db.incidents.update_one({"id": incident_id}, {"$set": {"hospital_id": None, "hospital_confirmed": False, "hospital_locked": False}})
            await alert_hospitals(await get_incident(incident_id), 2)
        return {"ok": True}
    await db.incidents.update_one({"id": incident_id}, {"$addToSet": {"hosp_accepts": account["id"]}, "$pull": {"hosp_declined": account["id"]}, "$push": {"timeline": timeline(f"{account['name']} accepted")}})
    if incident.get("hospital_locked") and incident.get("hospital_id") == account["id"]:
        await db.incidents.update_one({"id": incident_id}, {"$set": {"hospital_confirmed": True}, "$push": {"timeline": timeline(f"Hospital confirmed: {account['name']}")}})
    else:
        await assign_best_hospital(incident_id)
    fresh = await get_incident(incident_id)
    amb_phone = ""
    if fresh.get("ambulance_id") and fresh.get("hospital_id") == account["id"]:
        amb = await db.accounts.find_one({"id": fresh["ambulance_id"]}, {"_id": 0})
        amb_phone = dec((amb or {}).get("phone_enc"))
    return {"ok": True, "assigned_to_me": fresh.get("hospital_id") == account["id"] and fresh.get("hospital_confirmed"), "ambulance_phone": amb_phone}


# ---------- Twilio press-1 webhook ----------
@api.post("/twilio/decision")
async def twilio_decision(request: Request, t: str = Query(...)) -> Response:
    import twilio_service

    form = dict(await request.form())
    url = f"{twilio_service.public_base()}/api/twilio/decision?t={t}"
    if not twilio_service.enabled() or not twilio_service.valid_signature(url, form, request.headers.get("X-Twilio-Signature", "")):
        raise HTTPException(status_code=403, detail="Invalid signature")
    def say(text: str) -> Response:
        return Response(content=f'<Response><Say voice="Polly.Aditi" language="en-IN">{text}</Say></Response>', media_type="application/xml")
    if form.get("Digits") != "1":
        return say("Not accepted. Please open the app if you can help.")
    ticket = await db.call_tokens.find_one_and_update({"token": t, "used": False}, {"$set": {"used": True, "used_at": iso()}}, projection={"_id": 0})
    if not ticket:
        return say("This alert was already answered.")
    account = await db.accounts.find_one({"id": ticket["account_id"]}, {"_id": 0})
    if not account:
        return say("Account not found.")
    try:
        if ticket["kind"] == "ambulance":
            await amb_accept(ticket["incident_id"], account)
            return say("Accepted. The accident location is in your app now. Drive safely.")
        result = await hosp_decide(ticket["incident_id"], "accept", account)
        return say("Accepted. The patient is assigned to your hospital." if result.get("assigned_to_me") else "Accepted. A faster hospital may be assigned. Watch the app.")
    except HTTPException as exc:
        return say("Sorry, another ambulance accepted first." if exc.status_code == 409 else "Could not accept. Please open the app.")


# ---------- admin ----------
@api.post("/admin/login")
async def admin_login(payload: LoginInput) -> dict[str, Any]:
    email = payload.email.strip().lower()
    if email != os.environ["ADMIN_EMAIL"].lower():
        await log_action(email or "unknown", "admin_login_denied", "wrong admin email")
        raise HTTPException(status_code=403, detail="This email is not allowed to enter the admin panel")
    admin = await db.admins.find_one({"email": email}, {"_id": 0})
    locked_until = parse(admin.get("locked_until")) if admin else None
    if locked_until and locked_until > now():
        raise HTTPException(status_code=423, detail="Too many wrong tries. Locked for 15 minutes, or use Reset password.")
    ok = await run_in_threadpool(lambda: bcrypt.checkpw(payload.password.encode(), admin["password_hash"].encode()))
    if not ok:
        failed = admin.get("failed", 0) + 1
        changes: dict[str, Any] = {"failed": failed}
        if failed >= 5:
            changes.update({"locked_until": iso(now() + timedelta(minutes=15)), "failed": 0})
            await notify("email", email, "Admin panel locked after 5 wrong passwords.", admin["id"])
        await db.admins.update_one({"id": admin["id"]}, {"$set": changes})
        await log_action(email, "admin_login_failed", f"attempt {failed}")
        raise HTTPException(status_code=401, detail=f"Wrong password ({min(failed, 5)}/5 tries)")
    await db.admins.update_one({"id": admin["id"]}, {"$set": {"failed": 0, "locked_until": None, "last_login": iso()}})
    await log_action(email, "admin_login", "")
    return {"token": await make_session("admin", admin["id"]), "must_change": admin.get("must_change", False), "email": email}


@api.post("/admin/reset-password")
async def admin_reset(payload: LoginInput) -> dict[str, Any]:
    """Without OTP for now: restores the initial password from the ADMIN_INITIAL_PASSWORD secret and unlocks."""
    if payload.email.strip().lower() != os.environ["ADMIN_EMAIL"].lower():
        raise HTTPException(status_code=403, detail="This email is not allowed")
    password_hash = bcrypt.hashpw(os.environ["ADMIN_INITIAL_PASSWORD"].encode(), bcrypt.gensalt()).decode()
    await db.admins.update_one({"email": payload.email.strip().lower()}, {"$set": {"password_hash": password_hash, "must_change": True, "failed": 0, "locked_until": None}})
    await notify("email", payload.email, "Admin password was reset to the initial password.", "admin")
    await log_action(payload.email, "admin_reset_password", "")
    return {"ok": True}


@api.post("/admin/change-password")
async def admin_change_password(payload: PasswordChange, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, bool]:
    if not bcrypt.checkpw(payload.current_password.encode(), admin["password_hash"].encode()):
        raise HTTPException(status_code=401, detail="Current password is wrong")
    await db.admins.update_one({"id": admin["id"]}, {"$set": {"password_hash": bcrypt.hashpw(payload.new_password.encode(), bcrypt.gensalt()).decode(), "must_change": False}})
    await log_action(admin["email"], "admin_change_password", "")
    return {"ok": True}


@api.get("/admin/dashboard")
async def admin_dashboard(admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    settings = await get_settings()
    start = now().replace(hour=0, minute=0, second=0, microsecond=0)
    today = await db.incidents.find({"created_at": {"$gte": iso(start)}}, {"_id": 0, "created_at": 1, "accepted_at": 1}).to_list(5000)
    responses = [(parse(i["accepted_at"]) - parse(i["created_at"])).total_seconds() for i in today if i.get("accepted_at")]
    fresh_after = iso(now() - timedelta(seconds=settings["stale_location_s"]))
    alerts = await db.admin_alerts.find({"resolved": False}, {"_id": 0}).sort("at", DESCENDING).limit(30).to_list(30)
    return {
        "today_accidents": len(today),
        "active_ambulances": await db.accounts.count_documents({"kind": "ambulance", "approval": "approved", "duty": "available", "suspended": {"$ne": True}, "location_at": {"$gte": fresh_after}}),
        "unanswered": await db.incidents.count_documents({"status": "searching", "created_at": {"$lte": iso(now() - timedelta(seconds=settings["ambulance_wait_s"]))}}),
        "avg_response_s": round(sum(responses) / len(responses)) if responses else None,
        "pending_approvals": await db.accounts.count_documents({"approval": "pending", "deleted": {"$ne": True}}),
        "active_incidents": await db.incidents.count_documents({"status": {"$in": ACTIVE_STATUSES}}),
        "alerts": alerts,
        "must_change": admin.get("must_change", False),
        "test_mode": settings["test_mode"],
        "drill_mode": settings["drill_mode"],
    }


@api.post("/admin/alerts/{alert_id}/resolve")
async def resolve_alert(alert_id: str, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, bool]:
    await db.admin_alerts.update_one({"id": alert_id}, {"$set": {"resolved": True}})
    return {"ok": True}


@api.get("/admin/accounts")
async def admin_accounts(kind: Optional[str] = None, approval: Optional[str] = None, q: str = "", admin: dict[str, Any] = Depends(current_admin)) -> list[dict[str, Any]]:
    query: dict[str, Any] = {"deleted": {"$ne": True}}
    if kind:
        query["kind"] = kind
    if approval:
        query["approval"] = approval
    if q:
        query["$or"] = [{"name": {"$regex": q, "$options": "i"}}, {"email": {"$regex": q, "$options": "i"}}, {"vehicle_no": {"$regex": q, "$options": "i"}}]
    docs = await db.accounts.find(query, {"_id": 0}).sort("created_at", DESCENDING).limit(200).to_list(200)
    return [account_public(doc) for doc in docs]


@api.patch("/admin/accounts/{account_id}")
async def admin_update_account(account_id: str, payload: AccountAdminUpdate, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    doc = await db.accounts.find_one({"id": account_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Account not found")
    changes = {k: v for k, v in payload.model_dump(exclude={"phone"}).items() if v is not None}
    if payload.phone:
        changes.update({"phone_enc": enc(payload.phone), "phone_hash": sha(payload.phone)})
    if payload.approval == "rejected" and not payload.reject_reason:
        raise HTTPException(status_code=400, detail="Give a reason for rejection")
    await db.accounts.update_one({"id": account_id}, {"$set": changes})
    if payload.approval:
        await notify("email", doc["email"], f"Your account was {payload.approval}." + (f" Reason: {payload.reject_reason}" if payload.reject_reason else ""), account_id)
        await notify("sms", doc["name"], f"Your account was {payload.approval}.", account_id, phone=dec(doc.get("phone_enc")))
        await db.admin_alerts.update_many({"kind": "approval", "ref": account_id}, {"$set": {"resolved": True}})
    await log_action(admin["email"], "account_update", f"{doc['name']}: {changes if 'phone_enc' not in changes else 'phone changed'}")
    return account_public({**doc, **changes})


@api.delete("/admin/accounts/{account_id}")
async def admin_delete_account(account_id: str, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, bool]:
    await db.accounts.update_one({"id": account_id}, {"$set": {"deleted": True, "suspended": True, "approval": "rejected", "deleted_at": iso()}})
    await db.sessions.delete_many({"subject_id": account_id})
    await log_action(admin["email"], "account_delete", account_id)
    return {"ok": True}


@api.get("/admin/live")
async def admin_live(admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    settings = await get_settings()
    fresh_after = iso(now() - timedelta(seconds=settings["stale_location_s"]))
    ambulances = [{**account_public(d), "reachable": (d.get("location_at") or "") >= fresh_after} for d in await db.accounts.find({"kind": "ambulance", "approval": "approved", "deleted": {"$ne": True}, "lat": {"$ne": None}}, {"_id": 0}).to_list(500)]
    hospitals = [account_public(d) for d in await db.accounts.find({"kind": "hospital", "approval": "approved", "deleted": {"$ne": True}}, {"_id": 0}).to_list(500)]
    incidents = await db.incidents.find({"status": {"$in": ACTIVE_STATUSES}}, {"_id": 0, "id": 1, "lat": 1, "lng": 1, "status": 1, "landmark": 1, "created_at": 1}).to_list(500)
    return {"ambulances": ambulances, "hospitals": hospitals, "incidents": incidents, "center": settings["pilot_area"]}


@api.get("/admin/incidents")
async def admin_incidents(status: Optional[str] = None, admin: dict[str, Any] = Depends(current_admin)) -> list[dict[str, Any]]:
    query = {"status": status} if status else {}
    docs = await db.incidents.find(query, {"_id": 0}).sort("created_at", DESCENDING).limit(100).to_list(100)
    return [{**(await track_view(d)), "phone": dec(d.get("phone_enc")), "device_id": d["device_id"]} for d in docs]


@api.get("/admin/incidents/{incident_id}")
async def admin_incident(incident_id: str, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    incident = await get_incident(incident_id)
    view = await track_view(incident)
    view["timeline"] = incident.get("timeline", [])
    view["phone"] = dec(incident.get("phone_enc"))
    view["device_id"] = incident["device_id"]
    view["photos"] = incident.get("photos", [])
    view["injury_summary"] = injury_summary(incident)
    view["alerted_hospitals"] = [{"id": h["id"], "name": h["name"], "phone": dec(h.get("phone_enc")), "accepted": h["id"] in incident.get("hosp_accepts", [])} for h in await db.accounts.find({"id": {"$in": incident.get("hosp_alerted", [])}}, {"_id": 0}).to_list(50)]
    view["alerted_ambulance_list"] = [{"id": a["id"], "name": a["name"], "phone": dec(a.get("phone_enc")), "declined": a["id"] in incident.get("declined_amb", [])} for a in await db.accounts.find({"id": {"$in": incident.get("alerted_amb", [])}}, {"_id": 0}).to_list(100)]
    return view


@api.post("/admin/incidents/{incident_id}/action")
async def admin_incident_action(incident_id: str, payload: IncidentAction, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    incident = await get_incident(incident_id)
    note = f" - {payload.note}" if payload.note else ""
    if payload.action == "assign_ambulance":
        amb = await db.accounts.find_one({"id": payload.target_id, "kind": "ambulance", "approval": "approved"}, {"_id": 0})
        if not amb:
            raise HTTPException(status_code=400, detail="Choose an approved ambulance")
        await db.incidents.update_one({"id": incident_id}, {"$set": {"ambulance_id": amb["id"], "status": "assigned", "accepted_at": incident.get("accepted_at") or iso()}, "$addToSet": {"alerted_amb": amb["id"]}, "$push": {"timeline": timeline(f"Admin assigned ambulance {amb['name']}{note}")}})
        await notify("call", amb["name"], "Admin assigned you an accident. Open the app now.", incident_id, phone=dec(amb.get("phone_enc")))
    elif payload.action == "assign_hospital":
        hosp = await db.accounts.find_one({"id": payload.target_id, "kind": "hospital", "approval": "approved"}, {"_id": 0})
        if not hosp:
            raise HTTPException(status_code=400, detail="Choose an approved hospital")
        await db.incidents.update_one({"id": incident_id}, {"$set": {"hospital_id": hosp["id"], "hospital_confirmed": True, "hospital_locked": True}, "$addToSet": {"hosp_alerted": hosp["id"], "hosp_accepts": hosp["id"]}, "$push": {"timeline": timeline(f"Admin assigned hospital {hosp['name']}{note}")}})
        await notify("call", hosp["name"], "Admin assigned an incoming accident patient to you.", incident_id, phone=dec(hosp.get("phone_enc")))
    elif payload.action == "merge":
        target = await get_incident(payload.target_id or "")
        if target["id"] == incident_id:
            raise HTTPException(status_code=400, detail="Pick a different incident")
        await db.incidents.update_one({"id": incident_id}, {"$set": {"status": "merged", "merged_into": target["id"], "ambulance_id": None}, "$push": {"timeline": timeline(f"Merged into {target['id'][-6:]} as duplicate")}})
        await db.incidents.update_one({"id": target["id"]}, {"$push": {"timeline": timeline(f"Duplicate {incident_id[-6:]} merged here")}})
    elif payload.action == "mark_false":
        await db.incidents.update_one({"id": incident_id}, {"$set": {"status": "false", "ambulance_id": None}, "$push": {"timeline": timeline(f"Marked false report{note}")}})
    elif payload.action == "close":
        await db.incidents.update_one({"id": incident_id}, {"$set": {"status": "closed", "closed_at": iso()}, "$push": {"timeline": timeline(f"Closed by admin{note}")}})
    elif payload.action == "block_reporter":
        await db.blocked_devices.update_one({"device_id": incident["device_id"]}, {"$set": {"device_id": incident["device_id"], "reason": payload.note, "at": iso()}}, upsert=True)
        await db.incidents.update_one({"id": incident_id}, {"$push": {"timeline": timeline("Reporter blocked")}})
    await db.admin_alerts.update_many({"ref": incident_id, "resolved": False}, {"$set": {"resolved": True}})
    await log_action(admin["email"], payload.action, f"{incident_id} {payload.target_id or ''}{note}")
    return await admin_incident(incident_id, admin)


@api.get("/admin/files/{path:path}")
async def admin_file(path: str, token: str = Query(...)) -> Response:
    subject = await session_subject(token, {"admin", "ambulance", "hospital"})
    record = await db.files.find_one({"path": path}, {"_id": 0})
    if not record:
        raise HTTPException(status_code=404, detail="File not found")
    if subject["kind"] != "admin" and not record["folder"].startswith(f"documents/{subject['id']}"):
        raise HTTPException(status_code=403, detail="Not allowed")
    data, content_type = await run_in_threadpool(get_object, path)
    return Response(content=data, media_type=record.get("content_type", content_type))


@api.get("/admin/hotspots")
async def admin_hotspots(days: int = Query(30, ge=1, le=3650), admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    """Groups real (non-drill, non-false) accidents into ~500 m cells and rates ambulance cover for each."""
    since = iso(now() - timedelta(days=days))
    cells: dict[tuple[float, float], dict[str, Any]] = {}
    async for inc in db.incidents.find({"created_at": {"$gte": since}, "drill": {"$ne": True}, "status": {"$nin": ["false", "merged"]}}, {"_id": 0, "lat": 1, "lng": 1, "landmark": 1, "accepted_at": 1, "created_at": 1}):
        key = (round(inc["lat"] / 0.005) * 0.005, round(inc["lng"] / 0.005) * 0.005)
        cell = cells.setdefault(key, {"count": 0, "lat_sum": 0.0, "lng_sum": 0.0, "landmarks": set(), "responses": []})
        cell["count"] += 1
        cell["lat_sum"] += inc["lat"]
        cell["lng_sum"] += inc["lng"]
        if inc.get("landmark"):
            cell["landmarks"].add(inc["landmark"])
        if inc.get("accepted_at"):
            cell["responses"].append((parse(inc["accepted_at"]) - parse(inc["created_at"])).total_seconds())
    ambulances = await db.accounts.find({"kind": "ambulance", "approval": "approved", "deleted": {"$ne": True}, "lat": {"$ne": None}}, {"_id": 0, "lat": 1, "lng": 1, "name": 1}).to_list(1000)
    spots = []
    for cell in cells.values():
        lat, lng = cell["lat_sum"] / cell["count"], cell["lng_sum"] / cell["count"]
        nearest = min((km_between(lat, lng, a["lat"], a["lng"]) for a in ambulances), default=None)
        spots.append({"lat": round(lat, 5), "lng": round(lng, 5), "count": cell["count"], "landmarks": sorted(cell["landmarks"])[:3], "avg_response_s": round(sum(cell["responses"]) / len(cell["responses"])) if cell["responses"] else None, "nearest_ambulance_km": nearest, "needs_ambulance": nearest is None or nearest > 5})
    spots.sort(key=lambda s: s["count"], reverse=True)
    return {"spots": spots[:50], "total": sum(s["count"] for s in spots), "days": days}


# ads
@api.get("/admin/ads")
async def admin_ads(admin: dict[str, Any] = Depends(current_admin)) -> list[dict[str, Any]]:
    return await db.ads.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("order", ASCENDING).to_list(100)


def check_ad(payload: AdInput) -> None:
    text = f"{payload.title} {payload.link} {payload.category}".lower()
    if any(word in text for word in BLOCKED_AD_WORDS):
        raise HTTPException(status_code=400, detail="Loan, gambling and misleading medical ads are not allowed")


async def active_ad_count(exclude: str = "") -> int:
    return await db.ads.count_documents({"active": True, "deleted": {"$ne": True}, "id": {"$ne": exclude}})


@api.post("/admin/ads")
async def admin_create_ad(payload: AdInput, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    check_ad(payload)
    if payload.active and await active_ad_count() >= 5:
        raise HTTPException(status_code=400, detail="Maximum 5 active ads. Turn one off first.")
    doc = {"id": new_id("ad"), **payload.model_dump(), "image_path": None, "views": 0, "taps": 0, "created_at": iso()}
    await db.ads.insert_one(doc.copy())
    await log_action(admin["email"], "ad_create", payload.title)
    return doc


@api.patch("/admin/ads/{ad_id}")
async def admin_update_ad(ad_id: str, payload: AdInput, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    check_ad(payload)
    if payload.active and await active_ad_count(ad_id) >= 5:
        raise HTTPException(status_code=400, detail="Maximum 5 active ads. Turn one off first.")
    await db.ads.update_one({"id": ad_id}, {"$set": payload.model_dump()})
    return await db.ads.find_one({"id": ad_id}, {"_id": 0}) or {}


@api.post("/admin/ads/{ad_id}/image")
async def admin_ad_image(ad_id: str, file: UploadFile = File(...), admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    record = await store_upload(file, "ads")
    await db.ads.update_one({"id": ad_id}, {"$set": {"image_path": record["path"]}})
    return {"ok": True}


@api.delete("/admin/ads/{ad_id}")
async def admin_delete_ad(ad_id: str, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, bool]:
    await db.ads.update_one({"id": ad_id}, {"$set": {"deleted": True, "active": False}})
    await log_action(admin["email"], "ad_delete", ad_id)
    return {"ok": True}


# terms
@api.get("/admin/terms")
async def admin_terms(admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for kind in ("public", "ambulance", "hospital"):
        versions = await db.terms.find({"kind": kind}, {"_id": 0}).sort("version", DESCENDING).to_list(50)
        accepted = [] if kind == "public" else [{"name": a["name"], "email": a["email"], "version": a.get("terms_version"), "at": a.get("terms_accepted_at")} for a in await db.accounts.find({"kind": kind, "deleted": {"$ne": True}}, {"_id": 0}).to_list(500)]
        out[kind] = {"versions": versions, "accepted": accepted}
    return out


@api.post("/admin/terms/{kind}")
async def admin_save_terms(kind: str, payload: TermsInput, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    if kind not in ("public", "ambulance", "hospital"):
        raise HTTPException(status_code=400, detail="Unknown terms")
    latest = await db.terms.find_one({"kind": kind}, {"_id": 0}, sort=[("version", DESCENDING)])
    doc = {"id": new_id("terms"), "kind": kind, "version": (latest or {}).get("version", 0) + 1, "text": payload.text, "updated_by": admin["email"], "at": iso()}
    await db.terms.insert_one(doc.copy())
    await log_action(admin["email"], "terms_update", f"{kind} v{doc['version']}")
    return doc


# settings
@api.get("/admin/settings")
async def admin_settings(admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    settings = await get_settings()
    settings["api_keys"] = {k: ("••••" + v[-4:] if v else "") for k, v in settings["api_keys"].items()}
    return settings


class PilotArea(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class Numbers(BaseModel):
    police: str = Field(min_length=2, max_length=15)
    ambulance: str = Field(min_length=2, max_length=15)


class SettingsUpdate(BaseModel):
    radii_km: Optional[list[float]] = Field(default=None, min_length=1, max_length=6)
    ambulance_wait_s: Optional[int] = Field(default=None, ge=5, le=600)
    hospital_wait_s: Optional[int] = Field(default=None, ge=5, le=900)
    hospitals_initial: Optional[int] = Field(default=None, ge=1, le=10)
    stale_location_s: Optional[int] = Field(default=None, ge=15, le=3600)
    busy_reminder_min: Optional[int] = Field(default=None, ge=1, le=600)
    photo_retention_days: Optional[int] = Field(default=None, ge=1, le=3650)
    numbers: Optional[Numbers] = None
    pilot_area: Optional[PilotArea] = None
    test_mode: Optional[bool] = None
    drill_mode: Optional[bool] = None
    api_keys: Optional[dict[str, str]] = None
    dlt_ids: Optional[dict[str, str]] = None


@api.patch("/admin/settings")
async def admin_update_settings(payload: SettingsUpdate, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    current = await get_settings()
    changes = payload.model_dump(exclude_none=True)
    if "api_keys" in changes:
        changes["api_keys"] = {**current["api_keys"], **{k: v for k, v in changes["api_keys"].items() if v and not str(v).startswith("••••")}}
    if "radii_km" in changes and any(r <= 0 for r in changes["radii_km"]):
        raise HTTPException(status_code=400, detail="Radius values must be positive")
    await db.settings.update_one({"id": "global"}, {"$set": changes}, upsert=True)
    if changes.get("test_mode") is True:
        await seed_demo_fleet()
    if changes.get("test_mode") is False:
        await remove_demo_fleet()
    await log_action(admin["email"], "settings_update", ", ".join(changes.keys()))
    return await admin_settings(admin)


# volunteers, first aid, logs, export
@api.get("/admin/volunteers")
async def admin_volunteers(admin: dict[str, Any] = Depends(current_admin)) -> list[dict[str, Any]]:
    docs = await db.volunteers.find({}, {"_id": 0}).sort("at", DESCENDING).to_list(200)
    return [{**{k: v for k, v in d.items() if k != "phone_enc"}, "phone": dec(d.get("phone_enc"))} for d in docs]


@api.patch("/admin/volunteers/{vol_id}")
async def admin_volunteer(vol_id: str, approved: bool = Query(...), admin: dict[str, Any] = Depends(current_admin)) -> dict[str, bool]:
    await db.volunteers.update_one({"id": vol_id}, {"$set": {"approved": approved}})
    await log_action(admin["email"], "volunteer_" + ("approve" if approved else "reject"), vol_id)
    return {"ok": True}


@api.put("/admin/first-aid/{item_id}")
async def admin_first_aid(item_id: str, payload: FirstAidInput, admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    await db.first_aid.update_one({"id": item_id}, {"$set": payload.model_dump()}, upsert=True)
    await log_action(admin["email"], "first_aid_update", item_id)
    return {"id": item_id, **payload.model_dump()}


@api.get("/admin/logs")
async def admin_logs(admin: dict[str, Any] = Depends(current_admin)) -> dict[str, Any]:
    return {"actions": await db.action_log.find({}, {"_id": 0}).sort("at", DESCENDING).limit(100).to_list(100), "notifications": await db.notifications.find({}, {"_id": 0}).sort("at", DESCENDING).limit(100).to_list(100)}


@api.get("/admin/export.csv")
async def admin_export(token: str = Query(...)) -> Response:
    await session_subject(token, {"admin"})
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["id", "created_at", "status", "lat", "lng", "landmark", "injured", "ambulance_id", "hospital_id", "accepted_at", "response_seconds", "drill"])
    async for d in db.incidents.find({}, {"_id": 0}).sort("created_at", DESCENDING):
        response_s = round((parse(d["accepted_at"]) - parse(d["created_at"])).total_seconds()) if d.get("accepted_at") else ""
        writer.writerow([d["id"], d["created_at"], d["status"], d["lat"], d["lng"], d.get("landmark", ""), d.get("injured", ""), d.get("ambulance_id") or "", d.get("hospital_id") or "", d.get("accepted_at", ""), response_s, d.get("drill", False)])
    return Response(content=buffer.getvalue(), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=incidents.csv"})


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=False, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


async def ensure_indexes() -> None:
    specs = {
        "accounts": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("email", ASCENDING)]), IndexModel([("kind", ASCENDING), ("approval", ASCENDING), ("duty", ASCENDING)])],
        "sessions": [IndexModel([("token", ASCENDING)], unique=True), IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0)],
        "incidents": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("status", ASCENDING), ("created_at", DESCENDING)]), IndexModel([("alerted_amb", ASCENDING)]), IndexModel([("hosp_alerted", ASCENDING)])],
        "notifications": [IndexModel([("at", DESCENDING)])],
        "admin_alerts": [IndexModel([("resolved", ASCENDING), ("at", DESCENDING)])],
    }
    for name, models in specs.items():
        with suppress(Exception):
            await db[name].create_indexes(models)


@app.on_event("startup")
async def startup() -> None:
    await ensure_indexes()
    await get_settings()
    await seed_admin()
    await seed_content()
    await seed_demo_fleet()
    app.state.watchdog = asyncio.create_task(watchdog_loop())


@app.on_event("shutdown")
async def shutdown() -> None:
    app.state.watchdog.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.watchdog
    client.close()
