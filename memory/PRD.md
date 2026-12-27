# Rescue Link - PRD

## Original problem (summary of user PDF)
Accident response app for India: when someone sees an accident, get 112 informed, an ambulance moving and a hospital preparing within minutes. Four parts: Public (no login), Ambulance, Hospital, Admin (/admin, only khangulamrasul12@gmail.com). Web for all; Public/Ambulance/Hospital as Android app (iOS ready). No payments. Free tools (OpenStreetMap). User later said: OTP OFF for now, manual email+password registration; admin default password Rehankhan786@.

## Architecture
- Backend FastAPI: core.py (db, Fernet encryption, geo, SIMULATED notify), dispatch.py (ring ambulances, radius widening 10/20/30km, hospital alerts, watchdog every 5s), seed.py (admin, terms, first aid, demo fleet), server.py (routes)
- Frontend Expo Router: / (public home), /report, /incident/[id], /first-aid, /terms/[kind], /volunteer, /partner, /partner/register, /partner/home, /admin
- Maps: Leaflet + OpenStreetMap in WebView (native) / iframe (web). Live updates by polling (3-5s).
- Storage: Emergent Object Storage for photos, documents, ad images.

## Implemented (2026-12-27)
- Public: Report Accident (dialer 112 + GPS in parallel, alerts never wait), Did 112 answer? (Retry/108/SMS), pin/landmark fallback, optional phone/photo/injured/vitals, live tracking (ambulance ETA, hospital NOT CONFIRMED), first aid EN/HI with voice (web), Good Samaritan note, volunteers, terms, ad banner (max 5 sliding), QR sticker deep link
- Ambulance: register + documents + terms, admin approval, rejection reason + resubmit, duty always on + background location task (native build), Busy/Breakdown + reminder, ring all within radius, atomic first-accept, Taken, decline, cancel re-offer, Arrived/Picked up/Reached, change hospital with reason, stale-location warning, auto-dial reporter with 3s cancel, vibration alert
- Hospital: register with map pin + facilities, approval, availability (doctor/surgeon/ICU/blood), alerts with injury + ETA, accept/decline, fastest accepting assigned, 60s escalation, auto-dial ambulance
- Admin: login lock after 5, reset, change password, dashboard (today, active ambulances, unanswered, avg response, ringing), approvals, accounts (search/edit/suspend/reactivate/delete-soft), live map, incidents (photos, timeline, call, assign, merge, false, close, block), ads, terms versions + acceptances, settings (validated), Test/Drill mode, QR stickers, volunteers, first aid editor, CSV export, action log, notification log
- Safety: phone/licence encrypted at rest, blocked devices, duplicates merge, photo retention purge, retry on weak internet

## Added (2026-12-27, iteration 2)
- Twilio real SMS + automated calls (twilio_service.py); call reads the alert and press 1 accepts via signed webhook /api/twilio/decision (one-time token). Demo accounts never get real calls. Without TWILIO_* secrets everything stays SIMULATED.
- First-aid voice on phones: expo-audio + free Google voice clips (Hindi/English); web uses browser speech.

## Added (iteration 3)
- Real email via Emergent managed email (emailer.py + email_guard.py): admin gets new accident, unanswered, hospital unanswered, 112 failed and new registration emails; real hospitals get accident alert emails; partners get registration/approval emails. Demo/.test addresses never emailed. Status SENT/FAILED in Messages log. Provider limit about 10 emails per 10 minutes.
- Admin Hotspots: accidents grouped into ~500 m spots (7d/30d/1y/all), map coloured by count, nearest ambulance distance + "Place ambulance" flag, one-tap "Make QR sticker" prefill.

## Added (iteration 4)
- Hindi App Mode: EN/हि one-tap switch (remembered on device) on public home, report and tracking screens; first aid follows the same language.

## Simulated / not built
- SIMULATED: push, SMS, email, automated calls (logged in Admin > Extras > Messages)
- Not built: email/phone OTP (off per user), admin email OTP, real provider wiring (Exotel/Twilio/DLT), voice on phone (web only), phone-side native push

## Backlog
- P0: Real SMS/call provider (Exotel/Twilio) + DLT; real push notifications (needs published build)
- P1: OTP verification when user enables; admin OTP; phone-side voice for first aid
- P2: Split server.py; volunteer delete
