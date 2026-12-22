"""FastAPI application entrypoint for DroneWatch AI."""

from __future__ import annotations

import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import router as api_router
from app.config import get_settings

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


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="Drone Security Analyst Agent prototype for FlytBase assignment.",
    )

    if settings.app_env == "development":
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
