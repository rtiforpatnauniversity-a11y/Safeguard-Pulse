"""Real SMS and voice calls through Twilio. Without the three TWILIO_* secrets everything stays SIMULATED."""
import os
import re
from typing import Optional
from xml.sax.saxutils import escape

from starlette.concurrency import run_in_threadpool

_client = None


def enabled() -> bool:
    return all(os.environ.get(k) for k in ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"))


def client():
    global _client
    if _client is None:
        from twilio.rest import Client
        _client = Client(os.environ["TWILIO_ACCOUNT_SID"], os.environ["TWILIO_AUTH_TOKEN"])
    return _client


def e164(phone: str) -> Optional[str]:
    digits = re.sub(r"[^\d+]", "", phone or "")
    if digits.startswith("+") and len(digits) >= 11:
        return digits
    if len(digits) == 10:
        return f"+91{digits}"
    if len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}"
    return None


def public_base() -> str:
    return os.environ["PUBLIC_BASE_URL"].rstrip("/")


async def send_sms(phone: str, body: str) -> str:
    message = await run_in_threadpool(lambda: client().messages.create(to=phone, from_=os.environ["TWILIO_FROM_NUMBER"], body=body[:600]))
    return message.sid


def call_twiml(text: str, accept_token: Optional[str]) -> str:
    say = f'<Say voice="Polly.Aditi" language="en-IN">{escape(text)}</Say>'
    if not accept_token:
        return f"<Response>{say}{say}</Response>"
    action = escape(f"{public_base()}/api/twilio/decision?t={accept_token}")
    return f'<Response><Gather numDigits="1" timeout="8" action="{action}" method="POST" actionOnEmptyResult="true">{say}<Say voice="Polly.Aditi" language="en-IN">Press 1 to accept.</Say></Gather><Say>No answer received. Please open the app.</Say></Response>'


async def place_call(phone: str, text: str, accept_token: Optional[str]) -> str:
    call = await run_in_threadpool(lambda: client().calls.create(to=phone, from_=os.environ["TWILIO_FROM_NUMBER"], twiml=call_twiml(text, accept_token)))
    return call.sid


def valid_signature(url: str, params: dict, signature: str) -> bool:
    from twilio.request_validator import RequestValidator
    return bool(signature) and RequestValidator(os.environ["TWILIO_AUTH_TOKEN"]).validate(url, params, signature)
