"""Comprehensive Milestone 2 tests covering all required rules, scenarios, and edge cases."""

from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient

from app.ingestion.pipeline import ingest_scenario, replay_stored_frames
from app.ingestion.schemas import FrameInput, ObservationInput, ScenarioInput, Telemetry
from app.ingestion.simulated_data import (
    build_blocked_emergency_exit_scenario,
    build_blue_ford_twice_scenario,
    build_midnight_loitering_scenario,
)
from app.main import create_app
from app.storage.db import Database

IST = ZoneInfo("Asia/Kolkata")


def _build_person_dwell(scenario_id: str, duration_seconds: int) -> ScenarioInput:
    base = datetime(2026, 12, 22, 10, 0, 0, tzinfo=IST)
    frames = [
        FrameInput(
            frame_id=f"{scenario_id}-f{s:03d}",
            timestamp=base + timedelta(seconds=s),
            location="main_gate",
            telemetry=Telemetry(altitude_m=15, battery_pct=90),
            observations=[
                ObservationInput(
                    object_type="person",
                    zone="main_gate",
                    track_id="trk-1",
                    stationary=True,
                )
            ],
        )
        for s in range(duration_seconds + 1)
    ]
    return ScenarioInput(
        scenario_id=scenario_id,
        name=f"Dwell {duration_seconds}s",
        source="simulated",
        frames=frames,
    )


def test_loitering_boundaries_59_60_61(tmp_path: Path) -> None:
    """59 s -> 0 alerts; 60 s -> 1 alert (inclusive); 61 s -> still 1 alert."""
    db = Database(tmp_path / "test.db")

    r59 = ingest_scenario(db, _build_person_dwell("d59", 59), loitering_threshold_seconds=60)
    assert r59["alerts_count"] == 0

    r60 = ingest_scenario(db, _build_person_dwell("d60", 60), loitering_threshold_seconds=60)
    assert r60["alerts_count"] == 1
    assert r60["alerts"][0]["triggered_frame_id"] == "d60-f060"
    assert r60["alerts"][0]["dwell_seconds"] == 60.0
    assert r60["alerts"][0]["recommendation"]

    r61 = ingest_scenario(db, _build_person_dwell("d61", 61), loitering_threshold_seconds=60)
    assert r61["alerts_count"] == 1
    assert r61["alerts"][0]["triggered_frame_id"] == "d61-f060"


def test_midnight_case_and_threshold_replay(tmp_path: Path) -> None:
    """Midnight person 23:59:45..00:01:10 IST: 1 alert at 00:00:45, dwell 85s; 0 alerts at 90s."""
    db = Database(tmp_path / "midnight.db")
    sc = build_midnight_loitering_scenario()
    res = ingest_scenario(db, sc, loitering_threshold_seconds=60)

    assert res["frames_inserted"] == 86
    assert res["events_count"] == 1
    assert res["alerts_count"] == 1

    alert = res["alerts"][0]
    triggered_at = datetime.fromisoformat(alert["triggered_at"]).astimezone(IST)
    assert triggered_at.strftime("%H:%M:%S") == "00:00:45"

    events = db.query_events(scenario_id=sc.scenario_id)
    assert events[0]["observed_dwell_seconds"] == 85.0

    # Replay at 90 s threshold -> no alert, diff explains removal
    replay90 = replay_stored_frames(db, scenario_id=sc.scenario_id, loitering_threshold_seconds=90)
    assert replay90["alerts_count"] == 0
    assert len(replay90["diff"]["removed"]) == 1
    assert "REMOVED" in replay90["diff"]["summary"]["explanations"][0]


def test_gap_over_3s_splits_presence_into_new_event(tmp_path: Path) -> None:
    """A gap > 3 s ends continuous presence; exit and re-entry create a new event."""
    db = Database(tmp_path / "gap.db")
    base = datetime(2026, 12, 22, 11, 0, 0, tzinfo=IST)
    sc = ScenarioInput(
        scenario_id="gap-test",
        name="Gap split",
        source="simulated",
        frames=[
            FrameInput(
                frame_id="g0",
                timestamp=base,
                location="main_gate",
                observations=[
                    ObservationInput(object_type="person", zone="main_gate", track_id="t1")
                ],
            ),
            FrameInput(
                frame_id="g1",
                timestamp=base + timedelta(seconds=3),  # exact 3 s -> SAME visit
                location="main_gate",
                observations=[
                    ObservationInput(object_type="person", zone="main_gate", track_id="t1")
                ],
            ),
            FrameInput(
                frame_id="g2",
                timestamp=base + timedelta(seconds=7),  # 4 s gap (> 3 s) -> NEW visit
                location="main_gate",
                observations=[
                    ObservationInput(object_type="person", zone="main_gate", track_id="t1")
                ],
            ),
        ],
    )
    res = ingest_scenario(db, sc, presence_gap_seconds=3)
    assert res["events_count"] == 2
    events = db.query_events(scenario_id="gap-test")
    assert events[0]["frame_count"] == 2
    assert events[1]["frame_count"] == 1


def test_blocked_emergency_exit_stationary_vs_pass_through(tmp_path: Path) -> None:
    """Stationary vehicle for 30 s alerts once; passing-through vehicle does not alert."""
    db = Database(tmp_path / "exit.db")
    sc = build_blocked_emergency_exit_scenario()
    res = ingest_scenario(db, sc, blocked_exit_threshold_seconds=30)

    assert res["events_count"] == 2
    assert res["alerts_count"] == 1
    alert = res["alerts"][0]
    assert alert["rule_name"] == "blocked_emergency_exit"
    assert alert["zone"] == "emergency_exit"
    assert alert["dwell_seconds"] == 30.0
    assert alert["triggered_frame_id"] == "exit-block-030"
    assert alert["recommendation"]


def test_two_truck_visits_give_two_events_with_context(tmp_path: Path) -> None:
    """Two blue Ford F150 visits produce exactly 2 events with simulated-label uncertainty note."""
    db = Database(tmp_path / "f150.db")
    sc = build_blue_ford_twice_scenario()
    res = ingest_scenario(db, sc)

    assert res["events_count"] == 2
    # Empty midday frame is also stored
    all_frames = db.query_frames(scenario_id=sc.scenario_id)
    assert len(all_frames) == 10
    empty_frames = [f for f in all_frames if f["observation_count"] == 0]
    assert len(empty_frames) == 1
    assert "No objects detected" in empty_frames[0]["description"]

    events = db.query_events(scenario_id=sc.scenario_id, object_type="truck")
    assert len(events) == 2
    assert events[0]["visit_number_today"] == 1
    assert events[1]["visit_number_today"] == 2
    assert "2nd entry today" in events[1]["context_note"]
    assert "simulated" in events[1]["context_note"].lower()
    assert "not verified" in events[1]["context_note"].lower()


def test_reimport_is_idempotent(tmp_path: Path) -> None:
    """Re-importing the same scenario must not duplicate frames, observations, or alerts."""
    db = Database(tmp_path / "idem.db")
    sc = build_blue_ford_twice_scenario()

    first = ingest_scenario(db, sc)
    second = ingest_scenario(db, sc)

    assert first["frames_inserted"] == 10
    assert second["frames_inserted"] == 0
    assert second["frames_skipped_duplicate"] == 10
    assert second["observations_inserted"] == 0
    assert len(db.query_frames(scenario_id=sc.scenario_id)) == 10
    assert len(db.query_events(scenario_id=sc.scenario_id)) == 2


def test_api_search_empty_missing_telemetry_malformed_and_no_ai(
    tmp_path: Path, monkeypatch
) -> None:
    """Exercise API endpoints: combined search, no results, missing telemetry, bad input, no AI."""
    monkeypatch.setenv("GEMINI_API_KEY", "")
    app = create_app(db_path=tmp_path / "api.db", seed=True)

    with TestClient(app) as client:
        # Multi-object frame & missing telemetry in seeded scenarios
        frames = client.get("/api/frames", params={"scenario_id": "sim-mixed-patrol"}).json()
        assert frames["count"] == 4
        multi = next(f for f in frames["frames"] if f["frame_id"] == "mix-001")
        assert multi["observation_count"] == 2
        assert "2 objects detected" in multi["description"]

        missing_tel = next(f for f in frames["frames"] if f["frame_id"] == "mix-003")
        assert "Telemetry missing" in missing_tel["description"]

        # Combined search (truck + time window + scenario) works without AI
        search_res = client.get(
            "/api/search",
            params={
                "scenario_id": "sim-blue-f150-twice",
                "object_type": "truck",
                "start_time": "2026-12-22T09:00:00+05:30",
                "end_time": "2026-12-22T18:00:00+05:30",
            },
        )
        assert search_res.status_code == 200
        data = search_res.json()
        assert data["ai_used"] is False
        assert data["events_count"] == 2

        # No results search
        empty_res = client.get("/api/search", params={"object_type": "bicycle", "q": "nonexistent"})
        assert empty_res.status_code == 200
        assert empty_res.json()["events_count"] == 0
        assert empty_res.json()["alerts_count"] == 0
        assert empty_res.json()["frames_count"] == 0

        # Reject prewritten alerts in ingest payload
        bad_with_alerts = {
            "scenario_id": "bad-alerts",
            "name": "Bad",
            "frames": [
                {
                    "frame_id": "f1",
                    "timestamp": "2026-12-22T10:00:00+05:30",
                    "observations": [],
                }
            ],
            "alerts": [{"title": "should be rejected"}],
        }
        r_bad = client.post("/api/scenarios/ingest", json=bad_with_alerts)
        assert r_bad.status_code == 422

        # Reject naive timestamp (missing timezone)
        naive_ts = {
            "scenario_id": "bad-naive",
            "name": "Naive",
            "frames": [
                {
                    "frame_id": "f1",
                    "timestamp": "2026-12-22T10:00:00",
                    "observations": [],
                }
            ],
        }
        r_naive = client.post("/api/scenarios/ingest", json=naive_ts)
        assert r_naive.status_code == 422

        # Reject malformed JSON
        r_malformed = client.post(
            "/api/scenarios/ingest",
            content=b"{not valid json",
            headers={"Content-Type": "application/json"},
        )
        assert r_malformed.status_code == 422

        # Replay endpoint changes midnight loitering alert at 90 s
        replay_res = client.post(
            "/api/replay",
            json={
                "scenario_id": "sim-midnight-loitering",
                "loitering_threshold_seconds": 90,
            },
        )
        assert replay_res.status_code == 200
        assert replay_res.json()["alerts_count"] == 0
        assert len(replay_res.json()["diff"]["removed"]) == 1
