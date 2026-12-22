"""Detection normalization and one-line frame description generator."""

from __future__ import annotations

from dataclasses import dataclass

from app.ingestion.schemas import FrameInput, ObservationInput


@dataclass(frozen=True)
class NormalizedObservation:
    """Normalized observation ready for event tracking and storage."""

    object_type: str
    zone: str
    track_id: str | None
    color: str | None
    model: str | None
    stationary: bool
    confidence: float | None
    notes: str | None
    label_source: str
    attribute_key: str | None
    display_label: str


def _clean_text(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


def normalize_observation(obs: ObservationInput) -> NormalizedObservation:
    """Normalize object attributes and build a human-readable label."""
    color = _clean_text(obs.color)
    model = _clean_text(obs.model)
    zone = obs.zone.strip().lower()
    object_type = obs.object_type.strip().lower()

    parts: list[str] = []
    if color:
        parts.append(color)
    if model:
        parts.append(model)
    if not model:
        parts.append(object_type)
    elif object_type not in model.lower():
        parts.append(object_type)
    base_label = " ".join(parts)

    attribute_key: str | None = None
    if color or model:
        attr_parts = [p.lower() for p in (color, model) if p]
        attribute_key = f"{object_type}:{'|'.join(attr_parts)}"

    if obs.label_source == "simulated" and (color or model):
        display_label = f"{base_label} (simulated label)"
    else:
        display_label = base_label

    return NormalizedObservation(
        object_type=object_type,
        zone=zone,
        track_id=_clean_text(obs.track_id),
        color=color,
        model=model,
        stationary=obs.stationary,
        confidence=obs.confidence,
        notes=_clean_text(obs.notes),
        label_source=obs.label_source,
        attribute_key=attribute_key,
        display_label=display_label,
    )


def describe_frame(frame: FrameInput, observations: list[NormalizedObservation]) -> str:
    """Build a meaningful one-line description from observations and telemetry."""
    zone_summary = frame.location.replace("_", " ")
    if not observations:
        base = f"No objects detected at {zone_summary}."
    else:
        items: list[str] = []
        for obs in observations:
            motion = "stationary" if obs.stationary else "moving"
            obs_zone = obs.zone.replace("_", " ")
            items.append(f"{obs.display_label} ({motion}) in {obs_zone}")
        prefix = "1 object" if len(observations) == 1 else f"{len(observations)} objects"
        base = f"{prefix} detected: " + "; ".join(items) + "."

    if frame.telemetry is None:
        return f"{base} Telemetry missing."

    tel_parts: list[str] = []
    if frame.telemetry.altitude_m is not None:
        tel_parts.append(f"alt {frame.telemetry.altitude_m:.0f}m")
    if frame.telemetry.battery_pct is not None:
        tel_parts.append(f"battery {frame.telemetry.battery_pct:.0f}%")
    if frame.telemetry.heading_deg is not None:
        tel_parts.append(f"hdg {frame.telemetry.heading_deg:.0f}°")

    if tel_parts:
        return f"{base} Telemetry: {', '.join(tel_parts)}."
    return f"{base} Telemetry missing."
