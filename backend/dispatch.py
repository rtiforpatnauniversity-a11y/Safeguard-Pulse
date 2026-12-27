"""Dispatch engine: ambulance rings, radius widening, hospital alerts and background watchdog."""
import asyncio
from datetime import timedelta
from typing import Any, Optional

from core import admin_alert, db, dec, eta_min, get_settings, iso, km_between, logger, notify, now, parse

ACTIVE_STATUSES = ["searching", "assigned", "arrived", "picked_up"]


def timeline(text: str) -> dict[str, str]:
    return {"at": iso(), "text": text}


async def reachable_ambulances(lat: float, lng: float, radius_km: float, exclude: list[str], settings: dict[str, Any]) -> list[dict[str, Any]]:
    fresh_after = iso(now() - timedelta(seconds=settings["stale_location_s"]))
    query = {"kind": "ambulance", "approval": "approved", "suspended": {"$ne": True}, "duty": "available", "location_at": {"$gte": fresh_after}, "id": {"$nin": exclude}}
    busy_ids = {doc["ambulance_id"] async for doc in db.incidents.find({"status": {"$in": ["assigned", "arrived", "picked_up"]}, "ambulance_id": {"$ne": None}}, {"ambulance_id": 1})}
    results = []
    async for amb in db.accounts.find(query, {"_id": 0}):
        if amb["id"] in busy_ids or amb.get("lat") is None:
            continue
        if km_between(lat, lng, amb["lat"], amb["lng"]) <= radius_km:
            results.append(amb)
    return results


async def ring_ambulances(incident: dict[str, Any], settings: dict[str, Any]) -> int:
    radius = settings["radii_km"][min(incident["radius_idx"], len(settings["radii_km"]) - 1)]
    exclude = incident.get("declined_amb", []) + incident.get("alerted_amb", []) if incident.get("radius_idx", 0) > 0 else incident.get("declined_amb", [])
    ambulances = await reachable_ambulances(incident["lat"], incident["lng"], radius, exclude, settings)
    ids = [amb["id"] for amb in ambulances]
    if ids:
        await db.incidents.update_one({"id": incident["id"]}, {"$addToSet": {"alerted_amb": {"$each": ids}}})
    for amb in ambulances:
        dist = km_between(incident["lat"], incident["lng"], amb["lat"], amb["lng"])
        msg = f"ACCIDENT {dist} km away. Open the app and tap Accept. Ref {incident['id'][-6:]}"
        for channel in ("push", "sms", "call"):
            accept = {"kind": "ambulance", "account_id": amb["id"], "incident_id": incident["id"]} if channel == "call" else None
            await notify(channel, amb["name"], msg, incident["id"], phone="" if amb.get("is_demo") else dec(amb.get("phone_enc")), accept=accept)
    await db.incidents.update_one({"id": incident["id"]}, {"$push": {"timeline": timeline(f"Alerted {len(ids)} ambulance(s) within {radius} km")}})
    return len(ids)


async def suitable_hospitals(incident: dict[str, Any], exclude: list[str]) -> list[tuple[float, dict[str, Any]]]:
    ranked = []
    async for hosp in db.accounts.find({"kind": "hospital", "approval": "approved", "suspended": {"$ne": True}, "id": {"$nin": exclude}}, {"_id": 0}):
        if hosp.get("lat") is None:
            continue
        availability = hosp.get("availability", {})
        suitable = availability.get("doctor", True) or availability.get("surgeon", False)
        ranked.append((km_between(incident["lat"], incident["lng"], hosp["lat"], hosp["lng"]) + (0 if suitable else 1000), hosp))
    ranked.sort(key=lambda item: item[0])
    return ranked


def injury_summary(incident: dict[str, Any]) -> str:
    parts = [f"{incident.get('injured') or '?'} injured"]
    for key, label in (("conscious", "conscious"), ("breathing", "breathing"), ("bleeding", "heavy bleeding")):
        if incident.get(key) is not None:
            parts.append(f"{label}: {'yes' if incident[key] else 'no'}")
    return ", ".join(parts)


async def alert_hospitals(incident: dict[str, Any], count: int) -> int:
    ranked = await suitable_hospitals(incident, incident.get("hosp_alerted", []))
    chosen = [hosp for _, hosp in ranked[:count]]
    if not chosen:
        return 0
    await db.incidents.update_one({"id": incident["id"]}, {"$addToSet": {"hosp_alerted": {"$each": [h["id"] for h in chosen]}}, "$set": {"hosp_round_at": iso()}, "$push": {"timeline": timeline(f"Alerted hospital(s): {', '.join(h['name'] for h in chosen)}")}})
    for hosp in chosen:
        dist = km_between(incident["lat"], incident["lng"], hosp["lat"], hosp["lng"])
        msg = f"Incoming accident patient ({injury_summary(incident)}). Scene {dist} km away, ETA ~{eta_min(dist) + 10} min. Accept in app."
        for channel in ("push", "sms", "email", "call"):
            if channel == "email":
                await notify("email", "" if hosp.get("is_demo") else hosp.get("email", ""), msg, incident["id"])
                continue
            accept = {"kind": "hospital", "account_id": hosp["id"], "incident_id": incident["id"]} if channel == "call" else None
            await notify(channel, hosp["name"], msg, incident["id"], phone="" if hosp.get("is_demo") else dec(hosp.get("phone_enc")), accept=accept)
    return len(chosen)


async def start_dispatch(incident: dict[str, Any]) -> None:
    settings = await get_settings()
    place = incident.get("landmark") or "{:.4f}, {:.4f}".format(incident["lat"], incident["lng"])
    drill = " (DRILL)" if incident.get("drill") else ""
    await admin_alert("new_accident", f"New accident reported{drill} at {place}", incident["id"])
    await ring_ambulances(incident, settings)
    await alert_hospitals(incident, settings["hospitals_initial"])


async def assign_best_hospital(incident_id: str) -> Optional[dict[str, Any]]:
    """Among accepting hospitals, the one fastest to reach from the scene wins (before pickup)."""
    incident = await db.incidents.find_one({"id": incident_id}, {"_id": 0})
    if not incident or not incident.get("hosp_accepts"):
        return None
    if incident.get("hospital_locked"):
        return None
    hospitals = await db.accounts.find({"id": {"$in": incident["hosp_accepts"]}}, {"_id": 0}).to_list(50)
    if not hospitals:
        return None
    best = min(hospitals, key=lambda h: km_between(incident["lat"], incident["lng"], h["lat"], h["lng"]))
    if incident.get("hospital_id") != best["id"] or not incident.get("hospital_confirmed"):
        await db.incidents.update_one({"id": incident_id}, {"$set": {"hospital_id": best["id"], "hospital_confirmed": True}, "$push": {"timeline": timeline(f"Hospital confirmed: {best['name']}")}})
        if incident.get("ambulance_id"):
            amb = await db.accounts.find_one({"id": incident["ambulance_id"]}, {"_id": 0, "name": 1})
            await notify("push", (amb or {}).get("name", "driver"), f"Take patient to {best['name']} ({dec(best.get('phone_enc'))})", incident_id)
    return best


async def watchdog_tick() -> None:
    settings = await get_settings()
    current = now()
    # Ambulance escalation: widen radius every wait window, warn reporter and admin at the edge.
    async for incident in db.incidents.find({"status": "searching"}, {"_id": 0}):
        round_at = parse(incident.get("round_at"))
        if round_at and (current - round_at).total_seconds() >= settings["ambulance_wait_s"]:
            last_idx = len(settings["radii_km"]) - 1
            new_idx = min(incident["radius_idx"] + 1, last_idx)
            await db.incidents.update_one({"id": incident["id"]}, {"$set": {"radius_idx": new_idx, "round_at": iso()}})
            incident["radius_idx"] = new_idx
            if new_idx > incident.get("max_idx_reached", 0) or new_idx == last_idx:
                await db.incidents.update_one({"id": incident["id"]}, {"$set": {"max_idx_reached": new_idx}, "$addToSet": {"warnings": "no_ambulance_yet"}})
            await ring_ambulances(incident, settings)
            await admin_alert("unanswered", f"No ambulance accepted incident {incident['id'][-6:]} yet ({settings['radii_km'][new_idx]} km)", incident["id"])
    # Hospital escalation: nobody answered in the window -> alert the next nearest ones.
    async for incident in db.incidents.find({"status": {"$in": ACTIVE_STATUSES}, "hospital_confirmed": {"$ne": True}}, {"_id": 0}):
        round_at = parse(incident.get("hosp_round_at"))
        if round_at and (current - round_at).total_seconds() >= settings["hospital_wait_s"] and not incident.get("hosp_accepts"):
            sent = await alert_hospitals(incident, settings["hospitals_initial"])
            if not sent:
                await db.incidents.update_one({"id": incident["id"]}, {"$set": {"hosp_round_at": iso()}})
                await admin_alert("hospital_unanswered", f"No hospital confirmed incident {incident['id'][-6:]}", incident["id"])
    # Demo fleet keeps a fresh GPS fix only while Test Mode is on.
    if settings["test_mode"]:
        await db.accounts.update_many({"is_demo": True, "kind": "ambulance"}, {"$set": {"location_at": iso()}})
    # Stale ambulance locations: older than the limit means unreachable -> warn driver and admin once.
    stale_before = iso(current - timedelta(seconds=settings["stale_location_s"]))
    async for amb in db.accounts.find({"kind": "ambulance", "approval": "approved", "duty": "available", "stale_warned": {"$ne": True}, "location_at": {"$lt": stale_before}}, {"_id": 0}):
        await db.accounts.update_one({"id": amb["id"]}, {"$set": {"stale_warned": True}})
        await notify("push", amb["name"], "Your location is older than 60 seconds. Open the app and keep GPS on.", amb["id"])
        await admin_alert("stale_location", f"{amb['name']} location is stale - unreachable", amb["id"])
    # Busy / breakdown reminder.
    reminder_before = iso(current - timedelta(minutes=settings["busy_reminder_min"]))
    async for amb in db.accounts.find({"kind": "ambulance", "duty": {"$in": ["busy", "breakdown"]}, "busy_since": {"$lt": reminder_before}, "busy_reminded": {"$ne": True}}, {"_id": 0}):
        await db.accounts.update_one({"id": amb["id"]}, {"$set": {"busy_reminded": True}})
        await notify("push", amb["name"], "You are still marked Busy. Tap Resume duty when ready.", amb["id"])
    # Photo retention.
    cutoff = iso(current - timedelta(days=settings["photo_retention_days"]))
    await db.incidents.update_many({"created_at": {"$lt": cutoff}, "photos.0": {"$exists": True}}, {"$set": {"photos": [], "photos_purged": True}})


async def watchdog_loop() -> None:
    while True:
        try:
            await watchdog_tick()
        except Exception as exc:  # keep the loop alive; log for diagnosis
            logger.warning("watchdog tick failed: %s", exc)
        await asyncio.sleep(5)
