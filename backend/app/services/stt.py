"""Speech-to-text service (Sarvam Saaras) for uploaded / recorded audio."""
from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger(__name__)
SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"

# saaras:v4 keyterm prompting (max 50 terms, 64 chars each).
# Mix: classroom intents + distinctive words from our demo / Drive arctic clips
# (a0005, a0008, a0015, a0018, a0030, a0031, a0036) so samples recognize better.
KEYTERMS = [
    # Classroom / product
    "assignment",
    "homework",
    "toilet",
    "water",
    "sir",
    "madam",
    "teacher",
    "explain",
    "repeat",
    "library",
    "parents",
    "question",
    "unwell",
    "submit",
    "group",
    "please",
    "slower",
    "understand",
    "help",
    "thank",
    # Demo sample words (bundled + Drive extras)
    "aurora",
    "borealis",
    "gad",
    "letter",
    "forget",
    "faith",
    "yards",
    "hundred",
    "hotel",
    "turned",
    "change",
    "apart",
    "three",
    "again",
    "came",
    "time",
    "glad",
    "phil",
    "gregson",
    "churchill",
    "railroad",
    "robbery",
    "bribery",
    "fraud",
    "chances",
    "homesick",
    "hawaii",
    "quarrel",
    "handkerchief",
    "seawater",
]
assert len(KEYTERMS) <= 50
assert all(len(t) <= 64 for t in KEYTERMS)

ALLOWED_STT_MODES = frozenset({"transcribe", "codemix"})


def stt_configured() -> bool:
    return bool(settings.sarvam_api_key)


def stt_status() -> dict[str, Any]:
    return {
        "available": stt_configured(),
        "provider": "sarvam" if stt_configured() else None,
        "model": settings.sarvam_stt_model if stt_configured() else None,
        "mode": settings.sarvam_stt_mode if stt_configured() else None,
        "max_bytes": settings.stt_max_bytes,
        "modes": sorted(ALLOWED_STT_MODES),
    }


def normalize_stt_mode(mode: str | None) -> str:
    m = (mode or settings.sarvam_stt_mode or "transcribe").strip().lower()
    if m not in ALLOWED_STT_MODES:
        raise ValueError("mode must be transcribe or codemix")
    return m


def normalize_audio_content_type(content_type: str | None, filename: str | None = None) -> str:
    """Saaras rejects types like audio/webm;codecs=opus — strip parameters / map by extension."""
    name = (filename or "").lower()
    # Prefer extension for mic recordings (Speak / Record always use *.webm).
    if name.endswith(".webm"):
        return "audio/webm"
    if name.endswith(".wav"):
        return "audio/wav"
    if name.endswith(".mp3"):
        return "audio/mpeg"
    if name.endswith(".ogg") or name.endswith(".opus"):
        return "audio/ogg"
    if name.endswith(".m4a") or name.endswith(".mp4"):
        return "audio/mp4"

    raw = (content_type or "").strip()
    base = raw.split(";", 1)[0].strip().lower() if raw else ""
    if not base or base == "application/octet-stream":
        return "application/octet-stream"
    return base


async def transcribe_audio(
    audio_bytes: bytes,
    filename: str,
    content_type: str | None,
    language_code: str = "unknown",
    mode: str | None = None,
) -> dict[str, Any]:
    if not settings.sarvam_api_key:
        raise RuntimeError("key not set")
    if not audio_bytes:
        raise ValueError("empty file")
    if len(audio_bytes) > settings.stt_max_bytes:
        raise ValueError(f"file too large (max {settings.stt_max_bytes} bytes)")

    stt_mode = normalize_stt_mode(mode)
    safe_type = normalize_audio_content_type(content_type, filename)

    files = {
        "file": (filename or "audio.webm", audio_bytes, safe_type),
    }
    data: dict[str, str] = {
        "model": settings.sarvam_stt_model,
        "mode": stt_mode,
        "language_code": language_code or "unknown",
    }
    # saaras:v4 only — JSON list as form field (REST multipart).
    if settings.sarvam_stt_model.startswith("saaras:v4"):
        data["keyterms"] = json.dumps(KEYTERMS)

    headers = {"api-subscription-key": settings.sarvam_api_key}

    async with httpx.AsyncClient(timeout=settings.stt_timeout_sec) as client:
        resp = await client.post(SARVAM_STT_URL, headers=headers, data=data, files=files)

    if resp.status_code >= 400:
        try:
            detail = resp.json().get("error", {}).get("message") or resp.text
        except Exception:
            detail = resp.text
        raise RuntimeError(f"STT HTTP {resp.status_code}: {detail}")

    payload = resp.json()
    transcript = (payload.get("transcript") or "").strip()
    if not transcript:
        raise RuntimeError("STT returned empty transcript")
    return {
        "transcript": transcript,
        "language_code": payload.get("language_code"),
        "note": f"{settings.sarvam_stt_model} / {stt_mode}",
    }
