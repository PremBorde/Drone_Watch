"""API routes for DroneWatch AI."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter

from app.config import get_settings

router = APIRouter()


@router.get("/health")
async def health_check() -> dict[str, object]:
    """Return service health and active configuration summary (no secrets)."""
    settings = get_settings()
    tz = ZoneInfo(settings.default_timezone)
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.app_env,
        "timezone": settings.default_timezone,
        "timestamp": datetime.now(tz).isoformat(),
        "ai_configured": bool(settings.gemini_api_key),
        "thresholds": {
            "loitering_seconds": settings.loitering_threshold_seconds,
            "blocked_exit_seconds": settings.blocked_exit_threshold_seconds,
            "presence_gap_seconds": settings.presence_gap_seconds,
        },
        "data_mode": "milestone-1-skeleton",
    }
