"""Event/session tracker grouping continuous presence into separate visits.

Rules:
- A gap strictly greater than `presence_gap_seconds` (default 3 s) ends continuous presence.
- Exiting and re-entering creates a brand-new event (visit).
- Track IDs never prove identity across separate visits.
- Cross-visit context (e.g., "blue Ford F150, entry #2 today") explicitly states uncertainty
  and that the match comes from simulated color and model labels when applicable.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

from app.detection.processor import NormalizedObservation


def _ordinal(n: int) -> str:
    if 10 <= (n % 100) <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


@dataclass
class TrackedEvent:
    """Represents a single continuous visit/presence session."""

    event_id: str
    scenario_id: str
    object_type: str
    zone: str
    track_id: str | None
    color: str | None
    model: str | None
    label_source: str
    attribute_key: str | None
    start_time: datetime
    last_seen_time: datetime
    first_frame_id: str
    last_frame_id: str
    frame_count: int
    stationary_seconds: float
    last_stationary_time: datetime | None
    ever_moving: bool
    visit_number_today: int
    context_note: str

    @property
    def observed_dwell_seconds(self) -> float:
        return max(0.0, (self.last_seen_time - self.start_time).total_seconds())


class SessionTracker:
    """Incremental tracker updated one frame at a time in timestamp order."""

    def __init__(
        self,
        scenario_id: str,
        presence_gap_seconds: int = 3,
        display_timezone: str = "Asia/Kolkata",
    ) -> None:
        self.scenario_id = scenario_id
        self.presence_gap_seconds = presence_gap_seconds
        self.tz = ZoneInfo(display_timezone)

        self._active: dict[tuple[str, str, str], TrackedEvent] = {}
        self._all_events: list[TrackedEvent] = []
        self._seq = 0
        # Counts visits per (local_date, attribute_key) for cross-visit context
        self._daily_attr_counts: dict[tuple[str, str], int] = {}

    @property
    def events(self) -> list[TrackedEvent]:
        return self._all_events

    def _session_key(self, obs: NormalizedObservation) -> tuple[str, str, str]:
        if obs.track_id:
            identity_hint = f"track:{obs.track_id}"
        elif obs.attribute_key:
            identity_hint = f"attr:{obs.attribute_key}"
        else:
            identity_hint = f"type:{obs.object_type}"
        return (obs.object_type, obs.zone, identity_hint)

    def _build_context_note(
        self,
        obs: NormalizedObservation,
        visit_number: int,
        event_count_for_day: bool,
    ) -> str:
        base = " ".join(p for p in (obs.color, obs.model) if p) or obs.object_type
        if obs.attribute_key and event_count_for_day:
            source_note = (
                "matched from simulated color and model labels"
                if obs.label_source == "simulated"
                else "matched from color and model labels"
            )
            return (
                f"{base}, {_ordinal(visit_number)} entry today "
                f"({source_note}; identity not verified across visits)."
            )
        if obs.track_id:
            return (
                f"Continuous track {obs.track_id} in {obs.zone.replace('_', ' ')} "
                "(track IDs do not prove identity across separate visits)."
            )
        return f"Observed {obs.object_type} presence in {obs.zone.replace('_', ' ')}."

    def close_stale(self, current_time: datetime) -> None:
        """Close any active sessions whose gap strictly exceeds `presence_gap_seconds`."""
        expired_keys: list[tuple[str, str, str]] = []
        for key, ev in self._active.items():
            gap = (current_time - ev.last_seen_time).total_seconds()
            if gap > self.presence_gap_seconds:
                expired_keys.append(key)
        for key in expired_keys:
            del self._active[key]

    def process_frame(
        self,
        frame_id: str,
        timestamp: datetime,
        observations: list[NormalizedObservation],
    ) -> list[TrackedEvent]:
        """Update active sessions for a single frame and return events touched by this frame."""
        self.close_stale(timestamp)
        touched: list[TrackedEvent] = []
        seen_keys: set[tuple[str, str, str]] = set()

        for obs in observations:
            key = self._session_key(obs)
            seen_keys.add(key)
            existing = self._active.get(key)

            if existing is not None:
                delta = max(0.0, (timestamp - existing.last_seen_time).total_seconds())
                existing.last_seen_time = timestamp
                existing.last_frame_id = frame_id
                existing.frame_count += 1
                if obs.stationary:
                    if existing.last_stationary_time is not None:
                        existing.stationary_seconds += delta
                    existing.last_stationary_time = timestamp
                else:
                    existing.ever_moving = True
                    existing.last_stationary_time = None
                touched.append(existing)
            else:
                self._seq += 1
                local_date = timestamp.astimezone(self.tz).date().isoformat()
                visit_number = 1
                has_attr_match = False
                if obs.attribute_key:
                    attr_day_key = (local_date, obs.attribute_key)
                    visit_number = self._daily_attr_counts.get(attr_day_key, 0) + 1
                    self._daily_attr_counts[attr_day_key] = visit_number
                    has_attr_match = True

                context_note = self._build_context_note(obs, visit_number, has_attr_match)
                event = TrackedEvent(
                    event_id=f"{self.scenario_id}-ev-{self._seq:04d}",
                    scenario_id=self.scenario_id,
                    object_type=obs.object_type,
                    zone=obs.zone,
                    track_id=obs.track_id,
                    color=obs.color,
                    model=obs.model,
                    label_source=obs.label_source,
                    attribute_key=obs.attribute_key,
                    start_time=timestamp,
                    last_seen_time=timestamp,
                    first_frame_id=frame_id,
                    last_frame_id=frame_id,
                    frame_count=1,
                    stationary_seconds=0.0,
                    last_stationary_time=timestamp if obs.stationary else None,
                    ever_moving=not obs.stationary,
                    visit_number_today=visit_number,
                    context_note=context_note,
                )
                self._active[key] = event
                self._all_events.append(event)
                touched.append(event)

        # Backfill earlier visit context wording when a second entry occurs on the same day
        for ev in touched:
            if ev.attribute_key and ev.visit_number_today >= 2:
                ev.context_note = (
                    f"{' '.join(p for p in (ev.color, ev.model) if p) or ev.object_type}, "
                    f"{_ordinal(ev.visit_number_today)} entry today "
                    f"(matched from {'simulated ' if ev.label_source == 'simulated' else ''}"
                    "color and model labels; identity not verified across visits)."
                )

        return touched
