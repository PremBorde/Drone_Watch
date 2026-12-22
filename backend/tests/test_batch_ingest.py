"""Regression tests for atomic single-transaction SQLite batch ingestion (WAL disabled)."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from app.ingestion.pipeline import ingest_scenario
from app.ingestion.schemas import FrameInput, ObservationInput, ScenarioInput
from app.ingestion.simulated_data import build_midnight_loitering_scenario
from app.storage.db import Database

IST = ZoneInfo("Asia/Kolkata")


def test_wal_remains_disabled(tmp_path: Path) -> None:
    """Confirm SQLite journal_mode stays default rollback mode (not WAL)."""
    db = Database(tmp_path / "journal.db")
    with db.connect() as conn:
        mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
    assert str(mode).lower() != "wal"


def test_batch_transaction_rollback_on_mid_batch_error(tmp_path: Path) -> None:
    """If an observation insert fails mid-batch, ALL frames & observations roll back."""
    db = Database(tmp_path / "rollback.db")
    db.upsert_scenario(
        scenario_id="rb-test",
        name="Rollback Test",
        description="",
        source="simulated",
        timezone="Asia/Kolkata",
        frame_count=2,
        created_at="2026-12-22T12:00:00+05:30",
    )

    valid_frame = (
        "rb-test",
        "f-001",
        "2026-12-22T12:00:00+05:30",
        1797921000.0,
        "cam-1",
        "main_gate",
        None,
        "valid frame",
        1,
        "simulated",
    )
    # Wrong tuple length triggers sqlite3.ProgrammingError inside the same transaction
    bad_observation = ("rb-test", "f-001", "only-three-cols")

    with pytest.raises(sqlite3.ProgrammingError):
        db.insert_frames_and_observations_batch([valid_frame], [bad_observation])

    # Entire batch must have rolled back—zero partial frame rows saved
    assert db.query_frames(scenario_id="rb-test") == []


def test_batch_duplicate_prevention_and_exact_mixed_counts(tmp_path: Path) -> None:
    """Exact insertion/skip counts on full new, full duplicate, and mixed re-imports."""
    db = Database(tmp_path / "counts.db")
    base = datetime(2026, 12, 22, 10, 0, 0, tzinfo=IST)

    def _frame(idx: int) -> FrameInput:
        return FrameInput(
            frame_id=f"c-{idx:02d}",
            timestamp=base + timedelta(seconds=idx),
            location="main_gate",
            observations=[
                ObservationInput(object_type="person", zone="main_gate", track_id="t1")
            ],
        )

    sc_first = ScenarioInput(
        scenario_id="cnt-test",
        name="Counts",
        source="simulated",
        frames=[_frame(0), _frame(1), _frame(2)],
    )
    r1 = ingest_scenario(db, sc_first)
    assert r1["frames_inserted"] == 3
    assert r1["frames_skipped_duplicate"] == 0
    assert r1["observations_inserted"] == 3

    # Full re-import -> 0 inserted, 3 skipped, 0 observations inserted
    r2 = ingest_scenario(db, sc_first)
    assert r2["frames_inserted"] == 0
    assert r2["frames_skipped_duplicate"] == 3
    assert r2["observations_inserted"] == 0

    # Mixed import (2 existing + 2 new) -> exact 2 inserted, 2 skipped, 2 obs inserted
    sc_mixed = ScenarioInput(
        scenario_id="cnt-test",
        name="Counts",
        source="simulated",
        frames=[_frame(1), _frame(2), _frame(3), _frame(4)],
    )
    r3 = ingest_scenario(db, sc_mixed)
    assert r3["frames_inserted"] == 2
    assert r3["frames_skipped_duplicate"] == 2
    assert r3["observations_inserted"] == 2
    assert len(db.query_frames(scenario_id="cnt-test")) == 5


def test_batch_preserves_chronological_order_and_alert_behavior(tmp_path: Path) -> None:
    """Out-of-order input frames replay chronologically and raise exact midnight alert."""
    db = Database(tmp_path / "order.db")
    sc = build_midnight_loitering_scenario()
    # Reverse input order intentionally before ingestion
    reversed_sc = ScenarioInput(
        scenario_id=sc.scenario_id,
        name=sc.name,
        description=sc.description,
        source=sc.source,
        timezone=sc.timezone,
        frames=list(reversed(sc.frames)),
    )
    res = ingest_scenario(db, reversed_sc, loitering_threshold_seconds=60)
    assert res["frames_inserted"] == 86
    assert res["events_count"] == 1
    assert res["alerts_count"] == 1

    alert = res["alerts"][0]
    assert alert["triggered_frame_id"] == "mid-060"
    triggered_at = datetime.fromisoformat(alert["triggered_at"]).astimezone(IST)
    assert triggered_at.strftime("%H:%M:%S") == "00:00:45"

    stored = db.query_frames(scenario_id=sc.scenario_id)
    epochs = [f["timestamp_epoch"] for f in stored]
    assert epochs == sorted(epochs)
    assert stored[0]["frame_id"] == "mid-000"
    assert stored[-1]["frame_id"] == "mid-085"
