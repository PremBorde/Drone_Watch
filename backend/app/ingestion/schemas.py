"""Pydantic schemas for telemetry, frame observations, and scenario ingestion.

Scenarios may only contain observations and telemetry—never prewritten alerts.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, field_validator

DataSource = Literal["simulated", "prerecorded", "live", "reviewer_input"]
ObjectType = Literal["person", "truck", "car", "van", "motorcycle", "bicycle", "unknown"]


class Telemetry(BaseModel):
    """Drone telemetry captured alongside a frame (all fields optional if missing)."""

    model_config = ConfigDict(extra="forbid")

    altitude_m: float | None = Field(default=None, ge=0, le=500)
    battery_pct: float | None = Field(default=None, ge=0, le=100)
    heading_deg: float | None = Field(default=None, ge=0, le=360)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    camera_angle_deg: float | None = Field(default=None, ge=-90, le=90)


class ObservationInput(BaseModel):
    """Single detected object observation within a frame."""

    model_config = ConfigDict(extra="forbid")

    object_type: ObjectType
    zone: str = Field(min_length=1, max_length=64)
    track_id: str | None = Field(default=None, max_length=64)
    color: str | None = Field(default=None, max_length=32)
    model: str | None = Field(default=None, max_length=64)
    stationary: bool = True
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    bbox: list[float] | None = Field(default=None, min_length=4, max_length=4)
    bbox_norm: list[float] | None = Field(default=None, min_length=4, max_length=4)
    notes: str | None = Field(default=None, max_length=240)
    label_source: Literal["simulated", "detector", "manual"] = "simulated"


class FrameInput(BaseModel):
    """Single timestamped frame with optional telemetry and zero or more observations."""

    model_config = ConfigDict(extra="forbid")

    frame_id: str = Field(min_length=1, max_length=64)
    timestamp: datetime
    camera_id: str = Field(default="drone-01", min_length=1, max_length=64)
    location: str = Field(default="property_perimeter", min_length=1, max_length=64)
    video_offset_s: float | None = Field(default=None, ge=0.0)
    camera_motion: Literal["static", "moving", "unknown"] | None = None
    telemetry: Telemetry | None = None
    observations: list[ObservationInput] = Field(default_factory=list, max_length=50)

    @field_validator("timestamp")
    @classmethod
    def require_timezone_aware(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError(
                "timestamp must be timezone-aware (include offset like +05:30 or Z)"
            )
        return value


class ScenarioInput(BaseModel):
    """Scenario payload accepted by ingestion (rejects prewritten alerts via extra='forbid')."""

    model_config = ConfigDict(extra="forbid")

    scenario_id: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    source: DataSource = "reviewer_input"
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    frames: list[FrameInput] = Field(min_length=1, max_length=5000)

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        ZoneInfo(value)  # raises ZoneInfoNotFoundError if invalid
        return value


class ReplayRequest(BaseModel):
    """Request to replay stored frames with updated deterministic thresholds."""

    model_config = ConfigDict(extra="forbid")

    scenario_id: str | None = Field(default=None, max_length=64)
    loitering_threshold_seconds: int = Field(default=60, ge=1, le=3600)
    blocked_exit_threshold_seconds: int = Field(default=30, ge=1, le=3600)
    presence_gap_seconds: int = Field(default=3, ge=0, le=300)


class ChatHistoryMessage(BaseModel):
    """Bounded prior conversation turn passed to the analyst as untrusted context."""

    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=1000)


class AgentAskRequest(BaseModel):
    """Follow-up question sent to the read-only LangGraph analyst agent."""

    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=2, max_length=500)
    scenario_id: str | None = Field(default=None, max_length=64)
    history: list[ChatHistoryMessage] = Field(default_factory=list, max_length=8)
