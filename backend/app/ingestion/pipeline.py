"""Sequential frame-by-frame ingestion and threshold replay pipeline."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from app.detection.processor import (
    NormalizedObservation,
    describe_frame,
    normalize_observation,
)
from app.events.tracker import SessionTracker
from app.ingestion.schemas import ObservationInput, ScenarioInput
from app.rules.engine import RuleEngine
from app.storage.db import Database


def ingest_scenario(
    db: Database,
    scenario: ScenarioInput,
    loitering_threshold_seconds: int = 60,
    blocked_exit_threshold_seconds: int = 30,
    presence_gap_seconds: int = 3,
) -> dict[str, Any]:
    """Ingest and replay a scenario one frame at a time in timestamp order.

    Re-importing the same scenario/frames does not create duplicate rows.
    """
    tz = ZoneInfo(scenario.timezone)
    ordered_frames = sorted(
        scenario.frames,
        key=lambda f: (f.timestamp.timestamp(), f.frame_id),
    )

    now_iso = datetime.now(tz).isoformat()
    db.upsert_scenario(
        scenario_id=scenario.scenario_id,
        name=scenario.name,
        description=scenario.description,
        source=scenario.source,
        timezone=scenario.timezone,
        frame_count=len(ordered_frames),
        created_at=now_iso,
    )

    frame_rows: list[tuple[Any, ...]] = []
    observation_rows: list[tuple[Any, ...]] = []

    for frame in ordered_frames:
        normalized = [normalize_observation(obs) for obs in frame.observations]
        description = describe_frame(frame, normalized)
        tel_dict = frame.telemetry.model_dump(exclude_none=True) if frame.telemetry else None
        local_ts = frame.timestamp.astimezone(tz)
        local_ts_iso = local_ts.isoformat()
        ts_epoch = frame.timestamp.timestamp()

        frame_rows.append(
            (
                scenario.scenario_id,
                frame.frame_id,
                local_ts_iso,
                ts_epoch,
                frame.camera_id,
                frame.location,
                json.dumps(tel_dict) if tel_dict is not None else None,
                description,
                len(normalized),
                scenario.source,
            )
        )

        for obs_in, obs in zip(frame.observations, normalized, strict=False):
            observation_rows.append(
                (
                    scenario.scenario_id,
                    frame.frame_id,
                    local_ts_iso,
                    ts_epoch,
                    obs.object_type,
                    obs.zone,
                    obs.track_id or "",
                    obs.color or "",
                    obs.model or "",
                    1 if obs.stationary else 0,
                    obs.confidence,
                    obs.notes,
                    obs.label_source,
                    obs.display_label,
                    json.dumps(obs_in.bbox_norm) if obs_in.bbox_norm else None,
                )
            )

    frames_inserted, frames_skipped_duplicate, observations_inserted = (
        db.insert_frames_and_observations_batch(frame_rows, observation_rows)
    )

    # Rebuild events & alerts deterministically from the ordered stored frames
    replay_result = replay_stored_frames(
        db=db,
        scenario_id=scenario.scenario_id,
        loitering_threshold_seconds=loitering_threshold_seconds,
        blocked_exit_threshold_seconds=blocked_exit_threshold_seconds,
        presence_gap_seconds=presence_gap_seconds,
        persist=True,
        display_timezone=scenario.timezone,
    )

    return {
        "scenario_id": scenario.scenario_id,
        "source": scenario.source,
        "frames_received": len(ordered_frames),
        "frames_inserted": frames_inserted,
        "frames_skipped_duplicate": frames_skipped_duplicate,
        "observations_inserted": observations_inserted,
        "events_count": replay_result["events_count"],
        "alerts_count": replay_result["alerts_count"],
        "alerts": replay_result["alerts"],
    }


def _row_to_normalized(row: dict[str, Any]) -> NormalizedObservation:
    obs_in = ObservationInput(
        object_type=row["object_type"],
        zone=row["zone"],
        track_id=row["track_id"] or None,
        color=row["color"] or None,
        model=row["model"] or None,
        stationary=bool(row["stationary"]),
        confidence=row["confidence"],
        notes=row["notes"],
        label_source=row["label_source"],
    )
    return normalize_observation(obs_in)


def replay_stored_frames(
    db: Database,
    scenario_id: str | None = None,
    loitering_threshold_seconds: int = 60,
    blocked_exit_threshold_seconds: int = 30,
    presence_gap_seconds: int = 3,
    persist: bool = False,
    display_timezone: str = "Asia/Kolkata",
) -> dict[str, Any]:
    """Replay stored frames sequentially with the given thresholds and compute diffs."""
    baseline_alerts = db.query_alerts(scenario_id=scenario_id)
    baseline_keys = {
        (a["scenario_id"], a["rule_name"], a["zone"], a["object_type"], a["triggered_frame_id"])
        for a in baseline_alerts
    }

    frames = db.load_frames_with_observations(scenario_id=scenario_id)
    by_scenario: dict[str, list[dict[str, Any]]] = {}
    for fr in frames:
        by_scenario.setdefault(fr["scenario_id"], []).append(fr)

    all_events = []
    all_alerts = []

    for sc_id, sc_frames in by_scenario.items():
        tracker = SessionTracker(
            scenario_id=sc_id,
            presence_gap_seconds=presence_gap_seconds,
            display_timezone=display_timezone,
        )
        engine = RuleEngine(
            scenario_id=sc_id,
            loitering_threshold_seconds=loitering_threshold_seconds,
            blocked_exit_threshold_seconds=blocked_exit_threshold_seconds,
        )
        # Replay strictly one frame at a time; alerts fire immediately on the triggering frame
        for fr in sc_frames:
            ts = datetime.fromisoformat(fr["timestamp"])
            normalized = [_row_to_normalized(obs) for obs in fr["observations"]]
            touched = tracker.process_frame(
                frame_id=fr["frame_id"],
                timestamp=ts,
                observations=normalized,
            )
            for ev in touched:
                engine.evaluate_event(event=ev, frame_id=fr["frame_id"], timestamp=ts)

        if persist:
            db.clear_derived_for_scenario(sc_id)
            db.save_events_and_alerts(tracker.events, engine.alerts)

        all_events.extend(tracker.events)
        all_alerts.extend(engine.alerts)

    replay_alert_dicts = [
        {
            "alert_id": a.alert_id,
            "scenario_id": a.scenario_id,
            "event_id": a.event_id,
            "rule_name": a.rule_name,
            "severity": a.severity,
            "triggered_frame_id": a.triggered_frame_id,
            "triggered_at": a.triggered_at.isoformat(),
            "zone": a.zone,
            "object_type": a.object_type,
            "dwell_seconds": a.dwell_seconds,
            "threshold_seconds": a.threshold_seconds,
            "title": a.title,
            "message": a.message,
            "recommendation": a.recommendation,
            "uncertainty_note": a.uncertainty_note,
        }
        for a in all_alerts
    ]

    replay_keys = {
        (a["scenario_id"], a["rule_name"], a["zone"], a["object_type"], a["triggered_frame_id"])
        for a in replay_alert_dicts
    }

    added = [
        a
        for a in replay_alert_dicts
        if (a["scenario_id"], a["rule_name"], a["zone"], a["object_type"], a["triggered_frame_id"])
        not in baseline_keys
    ]
    removed = [
        a
        for a in baseline_alerts
        if (a["scenario_id"], a["rule_name"], a["zone"], a["object_type"], a["triggered_frame_id"])
        not in replay_keys
    ]

    explanations: list[str] = []
    if not added and not removed:
        explanations.append(
            f"No alert changes at loitering={loitering_threshold_seconds}s, "
            f"blocked_exit={blocked_exit_threshold_seconds}s, gap={presence_gap_seconds}s."
        )
    for a in added:
        explanations.append(
            f"ADDED: {a['title']} at frame {a['triggered_frame_id']} "
            f"(dwell {a['dwell_seconds']:.0f}s >= {a['threshold_seconds']}s)."
        )
    for a in removed:
        active_threshold = (
            loitering_threshold_seconds
            if a["rule_name"] == "loitering"
            else blocked_exit_threshold_seconds
        )
        explanations.append(
            f"REMOVED: {a['title']} (previously triggered at frame {a['triggered_frame_id']}, "
            f"dwell {a['dwell_seconds']:.0f}s; no longer meets threshold {active_threshold}s)."
        )

    summary = {
        "baseline_alert_count": len(baseline_alerts),
        "replay_alert_count": len(replay_alert_dicts),
        "added_count": len(added),
        "removed_count": len(removed),
        "explanations": explanations,
    }
    if not persist:
        db.record_replay_run(
            scenario_id=scenario_id,
            loitering_threshold_seconds=loitering_threshold_seconds,
            blocked_exit_threshold_seconds=blocked_exit_threshold_seconds,
            presence_gap_seconds=presence_gap_seconds,
            alert_count=len(replay_alert_dicts),
            summary=summary,
            created_at=datetime.now(ZoneInfo(display_timezone)).isoformat(),
        )

    return {
        "scenario_id": scenario_id,
        "thresholds": {
            "loitering_threshold_seconds": loitering_threshold_seconds,
            "blocked_exit_threshold_seconds": blocked_exit_threshold_seconds,
            "presence_gap_seconds": presence_gap_seconds,
        },
        "frames_replayed": len(frames),
        "events_count": len(all_events),
        "alerts_count": len(replay_alert_dicts),
        "alerts": replay_alert_dicts,
        "diff": {
            "added": added,
            "removed": removed,
            "summary": summary,
        },
    }
