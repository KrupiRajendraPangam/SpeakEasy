"""Central config: typed settings loaded once from the repo-root .env."""
from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = REPO_ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    port: int = 3000

    # LiteLLM / Sarvam chat (interpret).
    sarvam_api_key: str = ""
    # LiteLLM model id; switch providers by changing this (e.g. openai/...).
    litellm_model: str = "sarvam/sarvam-105b-conversations"
    llm_timeout_sec: float = 8.0
    # 500+ so reasoning models still leave room for content (see Sarvam chat skill).
    llm_max_tokens: int = 500
    llm_session_cap: int = 100

    # Sarvam Saaras STT.
    sarvam_stt_model: str = "saaras:v4"
    sarvam_stt_mode: str = "transcribe"
    stt_timeout_sec: float = 30.0
    stt_max_bytes: int = 10 * 1024 * 1024

    # Confidence threshold (mirrored in frontend).
    low_conf: float = 0.6


settings = Settings()
