"""Seed content: admin account, default terms, first-aid guides and Test Mode demo fleet."""
import os

import bcrypt

from core import db, enc, get_settings, iso, new_id

TERMS = {
    "public": "1. Report real accidents only. False reports may be blocked.\n2. This app does not guarantee that help will arrive. Always call 112.\n3. This app does not replace 112 or 108.\n4. Your location, photos and phone number are shared only with the responding ambulance, hospital and admin.\n5. Good Samaritans who help accident victims are protected by Indian law (Section 134A, Motor Vehicles Act) and cannot be forced to give their identity or pay.",
    "ambulance": "1. Upload valid licence, registration and permit documents.\n2. Share your true live location while on duty. Never fake location.\n3. Never delay pickup or demand payment before taking a patient.\n4. Keep patient details private and use them only for the trip.\n5. Accept only what you can reach. Cancel quickly if you cannot go.",
    "hospital": "1. Keep doctor, surgeon, ICU bed and blood availability accurate.\n2. Respond to alerts quickly. Silence costs lives.\n3. Give first aid and stabilise every accident patient regardless of payment.\n4. Keep patient details private.",
}

FIRST_AID = [
    {"id": "fa_safety", "icon": "warning", "title_en": "Stay safe first", "title_hi": "पहले खुद सुरक्षित रहें", "steps_en": ["Park away and switch on hazard lights.", "Check traffic before you step out.", "Do not smoke near the vehicles."], "steps_hi": ["दूर गाड़ी रोकें और हैज़र्ड लाइट जलाएँ।", "उतरने से पहले ट्रैफ़िक देखें।", "गाड़ियों के पास धूम्रपान न करें।"]},
    {"id": "fa_breathing", "icon": "pulse", "title_en": "Check breathing", "title_hi": "साँस जाँचें", "steps_en": ["Talk to the person loudly.", "Look at the chest for 10 seconds.", "If not breathing, push hard in the centre of the chest 100-120 times a minute."], "steps_hi": ["व्यक्ति से ज़ोर से बात करें।", "10 सेकंड तक छाती देखें।", "साँस न हो तो छाती के बीच में ज़ोर से 100-120 बार प्रति मिनट दबाएँ।"]},
    {"id": "fa_bleeding", "icon": "water", "title_en": "Stop heavy bleeding", "title_hi": "ज़्यादा खून रोकें", "steps_en": ["Press a clean cloth firmly on the wound.", "Keep pressing, do not lift to check.", "Add more cloth on top if it soaks through."], "steps_hi": ["घाव पर साफ़ कपड़ा ज़ोर से दबाएँ।", "दबाते रहें, बार-बार न हटाएँ।", "कपड़ा भीग जाए तो ऊपर और कपड़ा रखें।"]},
    {"id": "fa_neck", "icon": "body", "title_en": "Do not move the neck", "title_hi": "गर्दन न हिलाएँ", "steps_en": ["Do not remove a biker's helmet.", "Keep head and neck still.", "Move the person only if there is fire or danger."], "steps_hi": ["बाइक सवार का हेलमेट न उतारें।", "सिर और गर्दन स्थिर रखें।", "आग या ख़तरा हो तभी व्यक्ति को हिलाएँ।"]},
]

DEMO_HOSPITALS = [("City Hospital", 0.012, 0.010), ("Lifeline Trauma Centre", -0.020, 0.018), ("Govt District Hospital", 0.030, -0.025)]
DEMO_AMBULANCES = [("Suresh - 108 Govt", "government", 0.006, 0.004), ("Seva Free Ambulance", "free", -0.010, 0.008), ("Red Cross Charity", "charity", 0.015, -0.012), ("QuickCare Private", "private", -0.004, -0.015), ("Raju - 108 Govt", "government", 0.020, 0.020)]


async def seed_admin() -> None:
    email = os.environ["ADMIN_EMAIL"].lower()
    if await db.admins.find_one({"email": email}, {"_id": 1}):
        return
    password_hash = bcrypt.hashpw(os.environ["ADMIN_INITIAL_PASSWORD"].encode(), bcrypt.gensalt()).decode()
    await db.admins.insert_one({"id": new_id("admin"), "email": email, "password_hash": password_hash, "must_change": True, "failed": 0, "locked_until": None, "created_at": iso()})


async def seed_content() -> None:
    for kind, text in TERMS.items():
        if not await db.terms.find_one({"kind": kind}, {"_id": 1}):
            await db.terms.insert_one({"id": new_id("terms"), "kind": kind, "version": 1, "text": text, "updated_by": "system", "at": iso()})
    if await db.first_aid.count_documents({}) == 0:
        await db.first_aid.insert_many([{**item} for item in FIRST_AID])


async def seed_demo_fleet() -> None:
    settings = await get_settings()
    if not settings["test_mode"] or await db.accounts.count_documents({"is_demo": True}) > 0:
        return
    center = settings["pilot_area"]
    password_hash = bcrypt.hashpw(b"Demo@123", bcrypt.gensalt()).decode()
    base = {"password_hash": password_hash, "approval": "approved", "suspended": False, "is_demo": True, "documents": [], "terms_version": 1, "terms_accepted_at": iso(), "created_at": iso()}
    for index, (name, dlat, dlng) in enumerate(DEMO_HOSPITALS, start=1):
        await db.accounts.insert_one({**base, "id": new_id("hosp"), "kind": "hospital", "email": f"hospital{index}@demo.test", "name": name, "phone_enc": enc(f"+91 90000 1000{index}"), "address": f"Demo address {index}, {center['name']}", "lat": center["lat"] + dlat, "lng": center["lng"] + dlng, "facilities": ["Emergency", "Trauma", "ICU"], "availability": {"doctor": True, "surgeon": index != 3, "icu_beds": 4 - index, "blood": {"A+": True, "B+": True, "O+": True, "O-": index == 1, "AB+": False}}})
    for index, (name, kind, dlat, dlng) in enumerate(DEMO_AMBULANCES, start=1):
        await db.accounts.insert_one({**base, "id": new_id("amb"), "kind": "ambulance", "email": f"amb{index}@demo.test", "name": name, "phone_enc": enc(f"+91 90000 2000{index}"), "vehicle_no": f"DL01AB{1000 + index}", "licence_enc": enc(f"DL-DEMO-{index}"), "amb_type": kind, "equipment": ["Oxygen", "Stretcher", "First aid kit"], "lat": center["lat"] + dlat, "lng": center["lng"] + dlng, "location_at": iso(), "duty": "available"})


async def remove_demo_fleet() -> None:
    await db.accounts.delete_many({"is_demo": True})
