"""HTTP API: /api/status, /api/interpret, /api/transcribe."""
from __future__ import annotations

import logging

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.config import settings
from app.models import InterpretRequest, InterpretResponse, StatusResponse, TranscribeResponse
from app.services.offline_interpret import offline_interpret
from app.services.stt import normalize_stt_mode, stt_configured, stt_status, transcribe_audio
from app.services.voice_ai import interpret_with_llm, llm_configured, llm_status

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")


@router.get("/status", response_model=StatusResponse)
async def status() -> StatusResponse:
    info = llm_status()
    return StatusResponse(
        llm=info["llm"],
        model=info["model"],
        provider=info["provider"],
        extra={
            "calls_used": info["calls_used"],
            "calls_cap": info["calls_cap"],
            "stt": stt_status(),
        },
    )


@router.post("/interpret", response_model=InterpretResponse)
async def interpret(body: InterpretRequest) -> InterpretResponse:
    transcript = (body.transcript or "").strip()
    if not transcript:
        raise HTTPException(status_code=400, detail="empty transcript")

    hist = [h.model_dump() for h in body.history]

    if llm_configured():
        try:
            options = await interpret_with_llm(transcript, body.lang, hist)
            if options:
                return InterpretResponse(options=options, source="llm", note=settings.litellm_model)
        except Exception as exc:
            logger.error("LLM failed, using offline interpreter: %s", exc)

    note = "LLM unavailable" if llm_configured() else "key not set"
    return InterpretResponse(
        options=offline_interpret(transcript, body.lang, hist),
        source="offline",
        note=note,
    )


@router.post("/transcribe", response_model=TranscribeResponse)
async def transcribe(
    file: UploadFile = File(...),
    lang: str = Form("unknown"),
    mode: str = Form("transcribe"),
) -> TranscribeResponse:
    try:
        stt_mode = normalize_stt_mode(mode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not stt_configured():
        raise HTTPException(status_code=503, detail="key not set")

    audio_bytes = await file.read()
    await file.close()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="empty file")

    try:
        data = await transcribe_audio(
            audio_bytes,
            file.filename or "audio.webm",
            file.content_type,
            lang,
            stt_mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        message = str(exc)
        status_code = 503 if "HTTP 503" in message or "HTTP 429" in message else 502
        if "HTTP 403" in message and "invalid_api_key_error" in message:
            status_code = 503
        raise HTTPException(status_code=status_code, detail=message) from exc

    return TranscribeResponse(
        transcript=data["transcript"],
        source="sarvam-stt",
        language_code=data.get("language_code"),
        note=data.get("note"),
    )
