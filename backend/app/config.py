"""Configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings with safe defaults for local and container runs."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "DroneWatch AI"
    app_version: str = "0.1.0"
    app_env: str = "development"
    port: int = 8000
    log_level: str = "INFO"
    default_timezone: str = "Asia/Kolkata"

    database_path: Path = Path("./data/dronewatch.db")

    loitering_threshold_seconds: int = 60
    blocked_exit_threshold_seconds: int = 30
    presence_gap_seconds: int = 3

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    ai_rate_limit_per_minute: int = 10
    ingest_rate_limit_per_minute: int = 10

    max_upload_bytes: int = 5 * 1024 * 1024  # 5 MiB

    static_dir: Path | None = None


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
