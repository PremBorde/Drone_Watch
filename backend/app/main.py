"""FastAPI application entrypoint for DroneWatch AI."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router as api_router
from app.config import get_settings
from app.ingestion.pipeline import ingest_scenario
from app.ingestion.schemas import ScenarioInput
from app.ingestion.simulated_data import get_default_simulated_scenarios
from app.storage.db import Database

settings = get_settings()

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("dronewatch")


def _resolve_static_dir() -> Path | None:
    if settings.static_dir is not None and settings.static_dir.is_dir():
        return settings.static_dir
    candidate = Path(__file__).resolve().parent.parent / "static"
    if candidate.is_dir() and (candidate / "index.html").is_file():
        return candidate
    return None


def seed_default_scenarios(db: Database) -> None:
    """Seed deterministic simulated scenarios and any prerecorded clip JSONs if DB is empty."""
    if db.count_scenarios() > 0:
        return
    cfg = get_settings()
    for scenario in get_default_simulated_scenarios():
        result = ingest_scenario(
            db=db,
            scenario=scenario,
            loitering_threshold_seconds=cfg.loitering_threshold_seconds,
            blocked_exit_threshold_seconds=cfg.blocked_exit_threshold_seconds,
            presence_gap_seconds=cfg.presence_gap_seconds,
        )
        logger.info(
            "Seeded %s: %d frames, %d events, %d alerts",
            scenario.scenario_id,
            result["frames_inserted"],
            result["events_count"],
            result["alerts_count"],
        )

    prerecorded_dir = Path(__file__).resolve().parent.parent / "data" / "prerecorded"
    if prerecorded_dir.is_dir():
        for json_file in sorted(prerecorded_dir.glob("*.json")):
            try:
                scenario = ScenarioInput.model_validate_json(json_file.read_text(encoding="utf-8"))
                result = ingest_scenario(
                    db=db,
                    scenario=scenario,
                    loitering_threshold_seconds=cfg.loitering_threshold_seconds,
                    blocked_exit_threshold_seconds=cfg.blocked_exit_threshold_seconds,
                    presence_gap_seconds=cfg.presence_gap_seconds,
                )
                logger.info(
                    "Loaded prerecorded %s: %d frames, %d events, %d alerts",
                    scenario.scenario_id,
                    result["frames_inserted"],
                    result["events_count"],
                    result["alerts_count"],
                )
            except Exception:
                logger.exception("Failed loading prerecorded clip %s", json_file.name)


def create_app(db_path: Path | None = None, seed: bool = True) -> FastAPI:
    """Create and configure the FastAPI application."""
    cfg = get_settings()
    target_db_path = db_path or cfg.database_path

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db = Database(target_db_path)
        app.state.db = db
        if seed:
            seed_default_scenarios(db)
        yield

    app = FastAPI(
        title=cfg.app_name,
        version=cfg.app_version,
        description="Drone Security Analyst Agent prototype for FlytBase assignment.",
        lifespan=lifespan,
    )

    if cfg.app_env == "development":
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
            allow_credentials=False,
            allow_methods=["GET", "POST", "PUT", "DELETE"],
            allow_headers=["*"],
        )

    app.include_router(api_router, prefix="/api")

    static_dir = _resolve_static_dir()
    if static_dir is not None:
        assets_dir = static_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str) -> FileResponse:
            target = (static_dir / full_path).resolve()
            if (
                full_path
                and target.is_file()
                and static_dir.resolve() in target.parents
            ):
                return FileResponse(target)
            return FileResponse(static_dir / "index.html")
    else:
        logger.info("No built frontend found; serving API only.")

    return app


app = create_app()
