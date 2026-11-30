"""LLM interpret via LiteLLM. Provider/model come from env (Sarvam first)."""
from __future__ import annotations

import json
import logging
import os
import re
from typing import Any

from pydantic import ValidationError

from app.config import settings
from app.models import LlmOptionList

logger = logging.getLogger(__name__)

# Process-local counter for billed LLM calls (resets on restart).
_llm_calls = 0

_DEVANAGARI = re.compile(r"[\u0900-\u097F]")


def llm_configured() -> bool:
    return bool(settings.sarvam_api_key)


def llm_status() -> dict[str, Any]:
    return {
        "llm": llm_configured(),
        "model": settings.litellm_model if llm_configured() else None,
        "provider": "litellm" if llm_configured() else None,
        "calls_used": _llm_calls,
        "calls_cap": settings.llm_session_cap,
    }


def _script_kind(text: str) -> str:
    """Coarse script bucket so history does not pull English into Devanagari."""
    if _DEVANAGARI.search(text or ""):
        return "deva"
    return "latin"


def _filter_history(transcript: str, history: list[Any]) -> list[tuple[str, str]]:
    want = _script_kind(transcript)
    out: list[tuple[str, str]] = []
    for h in history or []:
        if isinstance(h, dict):
            raw, final = h.get("raw", "") or "", h.get("final", "") or ""
        else:
            raw, final = getattr(h, "raw", "") or "", getattr(h, "final", "") or ""
        if not final.strip():
            continue
        # Keep only confirmed finals in the same script as the current transcript
        # (raw alone matching Latin must not keep a Devanagari final).
        if _script_kind(final) != want:
            continue
        out.append((raw, final))
    return out[-10:]


def _build_prompt(transcript: str, lang: str, history: list[Any]) -> str:
    examples = _filter_history(transcript, history)
    examples_block = (
        "\n".join(f'heard: "{r}" -> meant: "{f}"' for r, f in examples) if examples else "(none)"
    )
    return (
        "A school student with a speech impairment spoke. A speech recognizer produced "
        "this possibly distorted transcript:\n"
        f'"{transcript}"\n'
        f"UI language hint: {lang}.\n"
        "Rebuild the sentence they most likely meant.\n"
        "CRITICAL: Do NOT translate. Keep the same language and script as the transcript "
        "(English stays English; Hindi/Marathi Devanagari stays Devanagari; "
        "romanised Hinglish/Marathi stays romanised). "
        "Preserve meaning only; add no new information.\n"
        "If two readings differ in meaning, give both. "
        "Return ONLY a JSON array of 1 to 3 strings, most likely first. No markdown.\n"
        "Earlier confirmed corrections by this student (same script only):\n"
        f"{examples_block}"
    )


def _message_text(message: Any) -> str:
    """Prefer content; fall back to reasoning_content when content is empty/None."""
    content = getattr(message, "content", None)
    if isinstance(content, str) and content.strip():
        return content
    reasoning = getattr(message, "reasoning_content", None)
    if isinstance(reasoning, str) and reasoning.strip():
        return reasoning
    # dict-shaped message (some LiteLLM paths)
    if isinstance(message, dict):
        c = message.get("content")
        if isinstance(c, str) and c.strip():
            return c
        r = message.get("reasoning_content")
        if isinstance(r, str) and r.strip():
            return r
    return ""


def _parse_options(text: str) -> list[str]:
    if not text or not text.strip():
        return []
    start = text.find("[")
    end = text.rfind("]")
    if start < 0 or end <= start:
        return []
    try:
        arr = json.loads(text[start : end + 1])
    except json.JSONDecodeError:
        return []
    if not isinstance(arr, list):
        return []
    # Coerce non-strings out before Pydantic validate (models sometimes mix types).
    strings = [x for x in arr if isinstance(x, str)]
    try:
        return LlmOptionList.model_validate(strings).root
    except ValidationError:
        return []


async def interpret_with_llm(
    transcript: str,
    lang: str = "en-IN",
    history: list[Any] | None = None,
) -> list[str]:
    """Call LiteLLM; raises on missing key, cap exceeded, or provider failure."""
    global _llm_calls
    if not settings.sarvam_api_key:
        raise RuntimeError("key not set")
    if _llm_calls >= settings.llm_session_cap:
        raise RuntimeError("LLM session cap reached")

    # LiteLLM reads SARVAM_API_KEY from the environment for sarvam/* models.
    os.environ["SARVAM_API_KEY"] = settings.sarvam_api_key

    from litellm import acompletion

    prompt = _build_prompt(transcript, lang, history or [])
    _llm_calls += 1
    try:
        response = await acompletion(
            model=settings.litellm_model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=settings.llm_max_tokens,
            timeout=settings.llm_timeout_sec,
            # Avoid reasoning eating the whole budget when the provider supports it.
            reasoning_effort=None,
        )
    except TypeError:
        # Older LiteLLM may not accept reasoning_effort — retry without it.
        try:
            response = await acompletion(
                model=settings.litellm_model,
                messages=[{"role": "user", "content": prompt}],
                max_tokens=settings.llm_max_tokens,
                timeout=settings.llm_timeout_sec,
            )
        except Exception:
            _llm_calls = max(0, _llm_calls - 1)
            raise
    except Exception:
        _llm_calls = max(0, _llm_calls - 1)
        raise

    message = response.choices[0].message
    content = _message_text(message)
    options = _parse_options(content)
    if not options:
        raise RuntimeError("LLM returned no options")
    return options
