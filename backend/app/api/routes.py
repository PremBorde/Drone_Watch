"""API routes for DroneWatch AI."""

from __future__ import annotations

import asyncio
import re
from datetime import datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, File, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, ConfigDict, Field

from app.agent.analyst import (
    SlidingWindowRateLimiter,
    ask_analyst,
    summarize_with_analyst,
)
from app.config import get_settings
from app.ingestion.pipeline import ingest_scenario, replay_stored_frames
from app.ingestion.schemas import AgentAskRequest, ReplayRequest, ScenarioInput
from app.storage.db import Database
from app.voice.stt import MAX_AUDIO_BYTES, is_stt_available, transcribe_audio_bytes
from app.voice.tts import is_tts_available, synthesize_speech_wav

router = APIRouter()
_rate_limiter = SlidingWindowRateLimiter(
    max_requests=get_settings().ai_rate_limit_per_minute,
    window_seconds=60,
)
_ingest_rate_limiter = SlidingWindowRateLimiter(
    max_requests=get_settings().ingest_rate_limit_per_minute,
    window_seconds=60,
)


def _get_db(request: Request) -> Database:
    db: Database | None = getattr(request.app.state, "db", None)
    if db is None:
        settings = get_settings()
        db = Database(settings.database_path)
        request.app.state.db = db
    return db


def _parse_iso_epoch(value: str | None, param_name: str) -> float | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid ISO timestamp for '{param_name}': {value}",
        ) from exc
    if dt.tzinfo is None or dt.utcoffset() is None:
        tz = ZoneInfo(get_settings().default_timezone)
        dt = dt.replace(tzinfo=tz)
    return dt.timestamp()


@router.get("/health")
async def health_check(request: Request) -> dict[str, object]:
    """Return service health and active configuration summary (no secrets)."""
    settings = get_settings()
    tz = ZoneInfo(settings.default_timezone)
    db = _get_db(request)
    scenarios = db.list_scenarios()
    sources = {str(s.get("source", "")).lower() for s in scenarios}
    if "simulated" in sources and "prerecorded" in sources:
        data_mode = "simulated-and-prerecorded-sqlite"
    elif "prerecorded" in sources:
        data_mode = "prerecorded-seeded-sqlite"
    elif "simulated" in sources:
        data_mode = "simulated-seeded-sqlite"
    else:
        data_mode = "custom-sqlite" if scenarios else "empty-sqlite"
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.app_env,
        "timezone": settings.default_timezone,
        "timestamp": datetime.now(tz).isoformat(),
        "ai_configured": bool(settings.gemini_api_key),
        "scenarios_loaded": len(scenarios),
        "thresholds": {
            "loitering_seconds": settings.loitering_threshold_seconds,
            "blocked_exit_seconds": settings.blocked_exit_threshold_seconds,
            "presence_gap_seconds": settings.presence_gap_seconds,
        },
        "data_mode": data_mode,
    }


@router.get("/scenarios")
async def list_scenarios(request: Request) -> dict[str, Any]:
    """List loaded scenarios with frame, event, and alert counts."""
    db = _get_db(request)
    scenarios = db.list_scenarios()
    return {"count": len(scenarios), "scenarios": scenarios}


@router.post("/scenarios/ingest")
async def ingest_scenario_endpoint(request: Request) -> dict[str, Any]:
    """Validate and replay a new scenario containing observations (never prewritten alerts)."""
    _check_ingest_rate_limit(request)
    settings = get_settings()
    body = await request.body()
    if len(body) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"Payload exceeds maximum allowed size of {settings.max_upload_bytes} bytes.",
        )

    try:
        payload = ScenarioInput.model_validate_json(body)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    db = _get_db(request)
    result = ingest_scenario(
        db=db,
        scenario=payload,
        loitering_threshold_seconds=settings.loitering_threshold_seconds,
        blocked_exit_threshold_seconds=settings.blocked_exit_threshold_seconds,
        presence_gap_seconds=settings.presence_gap_seconds,
    )
    return result


@router.get("/frames")
async def list_frames(
    request: Request,
    scenario_id: str | None = None,
    source: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    object_type: str | None = None,
    zone: str | None = None,
    query: str | None = None,
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    include_observations: bool = False,
) -> dict[str, Any]:
    """Browse indexed frames including empty frames, with exact total count and pagination."""
    db = _get_db(request)
    start_epoch = _parse_iso_epoch(start_time, "start_time")
    end_epoch = _parse_iso_epoch(end_time, "end_time")
    total = db.count_frames(
        scenario_id=scenario_id,
        source=source,
        start_epoch=start_epoch,
        end_epoch=end_epoch,
        object_type=object_type,
        zone=zone,
        query=query,
    )
    frames = db.query_frames(
        scenario_id=scenario_id,
        source=source,
        start_epoch=start_epoch,
        end_epoch=end_epoch,
        object_type=object_type,
        zone=zone,
        query=query,
        limit=limit,
        offset=offset,
        include_observations=include_observations,
    )
    return {
        "count": len(frames),
        "total_frames": total,
        "offset": offset,
        "limit": limit,
        "frames": frames,
    }


@router.get("/events")
async def list_events(
    request: Request,
    scenario_id: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    object_type: str | None = None,
    zone: str | None = None,
    color: str | None = None,
    model: str | None = None,
    query: str | None = None,
) -> dict[str, Any]:
    """Query tracked visit/presence events."""
    db = _get_db(request)
    events = db.query_events(
        scenario_id=scenario_id,
        start_epoch=_parse_iso_epoch(start_time, "start_time"),
        end_epoch=_parse_iso_epoch(end_time, "end_time"),
        object_type=object_type,
        zone=zone,
        color=color,
        model=model,
        query=query,
    )
    return {"count": len(events), "events": events}


@router.get("/alerts")
async def list_alerts(
    request: Request,
    scenario_id: str | None = None,
    rule_name: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    object_type: str | None = None,
    query: str | None = None,
) -> dict[str, Any]:
    """Query deterministic security and safety alerts with recommendations."""
    db = _get_db(request)
    alerts = db.query_alerts(
        scenario_id=scenario_id,
        rule_name=rule_name,
        start_epoch=_parse_iso_epoch(start_time, "start_time"),
        end_epoch=_parse_iso_epoch(end_time, "end_time"),
        object_type=object_type,
        query=query,
    )
    return {"count": len(alerts), "alerts": alerts}


@router.get("/search")
async def combined_search(
    request: Request,
    scenario_id: str | None = None,
    source: str | None = None,
    start_time: str | None = None,
    end_time: str | None = None,
    object_type: str | None = None,
    zone: str | None = None,
    color: str | None = None,
    model: str | None = None,
    q: str | None = None,
    limit: int = Query(default=100, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    """Combined deterministic search across frames, events, and alerts (works without AI)."""
    db = _get_db(request)
    start_epoch = _parse_iso_epoch(start_time, "start_time")
    end_epoch = _parse_iso_epoch(end_time, "end_time")

    total_frames = db.count_frames(
        scenario_id=scenario_id,
        source=source,
        start_epoch=start_epoch,
        end_epoch=end_epoch,
        object_type=object_type,
        zone=zone,
        query=q,
    )
    frames = db.query_frames(
        scenario_id=scenario_id,
        source=source,
        start_epoch=start_epoch,
        end_epoch=end_epoch,
        object_type=object_type,
        zone=zone,
        query=q,
        limit=limit,
        offset=offset,
    )
    events = db.query_events(
        scenario_id=scenario_id,
        start_epoch=start_epoch,
        end_epoch=end_epoch,
        object_type=object_type,
        zone=zone,
        color=color,
        model=model,
        query=q,
    )
    alerts = db.query_alerts(
        scenario_id=scenario_id,
        start_epoch=start_epoch,
        end_epoch=end_epoch,
        object_type=object_type,
        query=q,
    )
    if source:
        sc_map = {s["scenario_id"]: s["source"] for s in db.list_scenarios()}
        events = [e for e in events if sc_map.get(e["scenario_id"], "").lower() == source.lower()]
        alerts = [a for a in alerts if sc_map.get(a["scenario_id"], "").lower() == source.lower()]
    return {
        "ai_used": False,
        "filters": {
            "scenario_id": scenario_id,
            "source": source,
            "start_time": start_time,
            "end_time": end_time,
            "object_type": object_type,
            "zone": zone,
            "color": color,
            "model": model,
            "q": q,
        },
        "events_count": len(events),
        "alerts_count": len(alerts),
        "frames_count": len(frames),
        "total_frames": total_frames,
        "offset": offset,
        "limit": limit,
        "events": events,
        "alerts": alerts,
        "frames": frames,
    }


@router.post("/replay")
async def replay_endpoint(request: Request, payload: ReplayRequest) -> dict[str, Any]:
    """Replay stored frames with custom thresholds and return alert diffs vs baseline."""
    db = _get_db(request)
    settings = get_settings()
    return replay_stored_frames(
        db=db,
        scenario_id=payload.scenario_id,
        loitering_threshold_seconds=payload.loitering_threshold_seconds,
        blocked_exit_threshold_seconds=payload.blocked_exit_threshold_seconds,
        presence_gap_seconds=payload.presence_gap_seconds,
        persist=False,
        display_timezone=settings.default_timezone,
    )


def _check_ingest_rate_limit(request: Request) -> None:
    limiter: SlidingWindowRateLimiter = getattr(
        request.app.state, "ingest_rate_limiter", _ingest_rate_limiter
    )
    client_host = request.client.host if request.client else "unknown"
    if not limiter.allow(client_host):
        raise HTTPException(
            status_code=429,
            detail="Ingestion rate limit exceeded. Please wait a minute and try again.",
        )


def _check_ai_rate_limit(request: Request) -> None:
    limiter: SlidingWindowRateLimiter = getattr(request.app.state, "ai_rate_limiter", _rate_limiter)
    client_host = request.client.host if request.client else "unknown"
    if not limiter.allow(client_host):
        raise HTTPException(
            status_code=429,
            detail="AI analyst rate limit exceeded. Please wait a minute and try again.",
        )


def _resolve_gemini_key(request: Request, fallback_key: str) -> str:
    """Use optional X-Gemini-API-Key header for this request only (never stored or logged)."""
    override = request.headers.get("x-gemini-api-key", "").strip()
    if override and len(override) <= 256:
        return override
    return fallback_key


@router.get("/agent/summary")
async def agent_summary_endpoint(
    request: Request,
    scenario_id: str | None = None,
) -> dict[str, Any]:
    """Return a one-sentence summary (Gemini when configured, deterministic fallback otherwise)."""
    _check_ai_rate_limit(request)
    db = _get_db(request)
    settings = get_settings()
    llm_override = getattr(request.app.state, "llm_override", None)
    return summarize_with_analyst(
        db=db,
        scenario_id=scenario_id,
        api_key=_resolve_gemini_key(request, settings.gemini_api_key),
        model_name=settings.gemini_model,
        llm_override=llm_override,
    )


@router.post("/agent/ask")
async def agent_ask_endpoint(request: Request, payload: AgentAskRequest) -> dict[str, Any]:
    """Answer a follow-up question via the read-only LangGraph + Gemini analyst agent."""
    _check_ai_rate_limit(request)
    db = _get_db(request)
    settings = get_settings()
    llm_override = getattr(request.app.state, "llm_override", None)
    return ask_analyst(
        db=db,
        question=payload.question,
        scenario_id=payload.scenario_id,
        api_key=_resolve_gemini_key(request, settings.gemini_api_key),
        model_name=settings.gemini_model,
        llm_override=llm_override,
        history=[m.model_dump() for m in payload.history],
    )


_SAFE_CLIP_ID_RE = re.compile(r"^clip-[a-z0-9-]+$")
_LOCAL_PREVIEWS_DIR = Path(__file__).resolve().parents[2] / "data" / "annotated_previews"


@router.get("/local-media/{scenario_id}/frame/{frame_index}")
async def local_annotated_frame_endpoint(scenario_id: str, frame_index: int) -> Response:
    """Serve a JPEG frame from local-only M4.1 annotated previews (never in production)."""
    settings = get_settings()
    if settings.app_env.lower() == "production":
        raise HTTPException(status_code=404, detail="Local media disabled in production.")
    if not _SAFE_CLIP_ID_RE.match(scenario_id) or frame_index < 0:
        raise HTTPException(status_code=404, detail="Invalid clip or frame index.")

    video_path = _LOCAL_PREVIEWS_DIR / f"{scenario_id}_m4_1_annotated.mp4"
    if not video_path.is_file():
        raise HTTPException(status_code=404, detail="Local annotated preview not found.")

    try:
        import cv2
    except ImportError as exc:
        raise HTTPException(status_code=404, detail="OpenCV not installed locally.") from exc

    cap = cv2.VideoCapture(str(video_path))
    try:
        if not cap.isOpened():
            raise HTTPException(status_code=404, detail="Could not open local preview video.")
        cap.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
        ok, frame = cap.read()
        if not ok or frame is None:
            raise HTTPException(status_code=404, detail="Frame index out of range.")
        ok_enc, buf = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
        if not ok_enc:
            raise HTTPException(status_code=500, detail="Failed to encode preview frame.")
        return Response(
            content=buf.tobytes(),
            media_type="image/jpeg",
            headers={"Cache-Control": "public, max-age=300"},
        )
    finally:
        cap.release()


class SpeakRequest(BaseModel):
    """Text payload synthesized locally by Piper TTS."""

    model_config = ConfigDict(extra="forbid")

    text: str = Field(min_length=1, max_length=2000)


@router.get("/voice/status")
async def voice_status_endpoint() -> dict[str, bool]:
    """Report optional local-only STT/TTS availability without exposing paths or internals."""
    settings = get_settings()
    if settings.app_env.lower() == "production":
        return {"stt_available": False, "tts_available": False}
    return {
        "stt_available": is_stt_available(),
        "tts_available": is_tts_available(),
    }


@router.post("/voice/transcribe")
async def voice_transcribe_endpoint(file: UploadFile = File(...)) -> dict[str, str]:  # noqa: B008
    """Transcribe an uploaded audio clip locally via Faster-Whisper (disabled in production)."""
    settings = get_settings()
    if settings.app_env.lower() == "production":
        raise HTTPException(status_code=503, detail="Offline voice STT is disabled in production.")
    if not is_stt_available():
        raise HTTPException(
            status_code=503,
            detail="Offline STT (faster-whisper) is not installed locally.",
        )

    audio_bytes = await file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Audio exceeds maximum allowed size of {MAX_AUDIO_BYTES} bytes.",
        )
    try:
        text = await asyncio.to_thread(
            transcribe_audio_bytes,
            audio_bytes,
            file.filename or "recording.webm",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Local audio transcription failed.") from exc
    return {"text": text}


@router.post("/voice/speak")
async def voice_speak_endpoint(payload: SpeakRequest) -> Response:
    """Synthesize assistant text locally via Piper TTS (disabled in production)."""
    settings = get_settings()
    if settings.app_env.lower() == "production":
        raise HTTPException(status_code=503, detail="Offline voice TTS is disabled in production.")
    if not is_tts_available():
        raise HTTPException(
            status_code=503,
            detail="Offline TTS (piper-tts + voice model) is not available locally.",
        )
    try:
        wav_bytes = await asyncio.to_thread(synthesize_speech_wav, payload.text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Local speech synthesis failed.") from exc
    return Response(content=wav_bytes, media_type="audio/wav")
