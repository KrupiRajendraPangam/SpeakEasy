"""SpeakEasy FastAPI app: API + static frontend."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

from app.api.routes import router
from app.config import settings

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# repo_root/frontend when running from repo_root/backend
FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    mode = "on" if settings.sarvam_api_key else "key not set, offline mode"
    logger.info("SpeakEasy on http://0.0.0.0:%s (LLM: %s)", settings.port, mode)
    if not FRONTEND_DIR.is_dir():
        logger.warning("Frontend directory missing: %s", FRONTEND_DIR)
    yield


app = FastAPI(title="SpeakEasy", version="0.2.0", lifespan=lifespan)
app.include_router(router)


def _safe_frontend_file(rel: str) -> Path:
    full = (FRONTEND_DIR / rel).resolve()
    if not str(full).startswith(str(FRONTEND_DIR.resolve())):
        raise HTTPException(status_code=404, detail="Not found")
    if not full.is_file():
        raise HTTPException(status_code=404, detail="Not found")
    return full


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(_safe_frontend_file("index.html"))


@app.get("/{asset_path:path}")
async def frontend_asset(asset_path: str) -> FileResponse:
    """Serve frontend static files. Registered after /api so APIs win."""
    if asset_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    return FileResponse(_safe_frontend_file(asset_path))
