"""Request/response schemas for /api/*."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field, RootModel, field_validator


class HistoryItem(BaseModel):
    raw: str = ""
    final: str = ""


class InterpretRequest(BaseModel):
    transcript: str = ""
    lang: str = "en-IN"
    history: list[HistoryItem] = Field(default_factory=list)


class InterpretResponse(BaseModel):
    options: list[str]
    source: str
    note: str | None = None


class LlmOptionList(RootModel[list[str]]):
    """Validates the JSON array returned by the interpret LLM."""

    @field_validator("root")
    @classmethod
    def non_empty_strings(cls, v: list[str]) -> list[str]:
        cleaned = [s.strip() for s in v if isinstance(s, str) and s.strip()]
        if not cleaned:
            raise ValueError("empty options")
        return cleaned[:3]


class TranscribeResponse(BaseModel):
    transcript: str
    source: str
    language_code: str | None = None
    note: str | None = None


class StatusResponse(BaseModel):
    llm: bool
    model: str | None = None
    provider: str | None = None
    extra: dict[str, Any] | None = None
