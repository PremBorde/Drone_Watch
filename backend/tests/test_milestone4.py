"""Milestone 4 tests for local clip preprocessing helpers and precision/recall evaluator."""

from __future__ import annotations

from pathlib import Path

from app.ingestion.pipeline import ingest_scenario
from app.ingestion.schemas import ScenarioInput
from app.storage.db import Database
from scripts.evaluate_detections import compute_precision_recall, render_markdown_report
from scripts.extract_clip_detections import (
    build_scenario_payload,
    is_stationary,
    map_coco_class,
)


def test_coco_mapping_and_stationary_displacement() -> None:
    """Verify COCO class mapping and ByteTrack center-displacement stationary logic."""
    assert map_coco_class("person") == "person"
    assert map_coco_class("Truck") == "truck"
    assert map_coco_class("bus") == "van"
    assert map_coco_class("dog") is None

    assert is_stationary(None, (100.0, 100.0)) is True
    assert is_stationary((100.0, 100.0), (110.0, 105.0), max_move_px=18.0) is True
    assert is_stationary((100.0, 100.0), (140.0, 100.0), max_move_px=18.0) is False


def test_prerecorded_payload_validates_and_preserves_empty_frames(tmp_path: Path) -> None:
    """Generated prerecorded JSON passes ScenarioInput validation and indexes empty frames."""
    payload = build_scenario_payload(
        scenario_id="clip-unit-test",
        name="Unit Test Clip",
        description="Prerecorded test fixture",
        timezone_name="Asia/Kolkata",
        frames=[
            {
                "frame_id": "clip-0000",
                "timestamp": "2026-12-22T18:00:00+05:30",
                "camera_id": "clip-cam-01",
                "location": "main_gate",
                "telemetry": None,
                "observations": [],
            },
            {
                "frame_id": "clip-0001",
                "timestamp": "2026-12-22T18:00:01+05:30",
                "camera_id": "clip-cam-01",
                "location": "main_gate",
                "telemetry": None,
                "observations": [
                    {
                        "object_type": "person",
                        "zone": "main_gate",
                        "track_id": "bt-7",
                        "stationary": True,
                        "confidence": 0.84,
                        "label_source": "detector",
                    }
                ],
            },
        ],
    )
    scenario = ScenarioInput.model_validate(payload)
    db = Database(tmp_path / "clip.db")
    res = ingest_scenario(db, scenario)

    assert res["source"] == "prerecorded"
    assert res["frames_inserted"] == 2
    frames = db.query_frames(scenario_id="clip-unit-test")
    assert len(frames) == 2
    assert frames[0]["observation_count"] == 0
    assert "No objects detected" in frames[0]["description"]


def test_precision_recall_evaluator_math() -> None:
    """Verify exact TP, FP, FN, precision, recall, F1, and blank-row skipping."""
    detections = {
        "scenario_id": "clip-eval",
        "frames": [
            {
                "frame_id": "f0",
                "observations": [{"object_type": "person"}, {"object_type": "person"}],
            },
            {
                "frame_id": "f1",
                "observations": [{"object_type": "car"}],
            },
            {
                "frame_id": "f2",
                "observations": [],
            },
        ],
    }
    labels = [
        {"frame_id": "f0", "object_type": "person", "expected_count": "1"},  # TP=1, FP=1
        {"frame_id": "f1", "object_type": "car", "expected_count": "1"},  # TP=1
        {"frame_id": "f2", "object_type": "person", "expected_count": "1"},  # FN=1
        {"frame_id": "f2", "object_type": "car", "expected_count": ""},  # skipped
    ]

    result = compute_precision_recall(detections, labels)
    assert result["labelled_rows_used"] == 3
    assert result["skipped_blank_rows"] == 1
    assert result["overall"] == {
        "tp": 2,
        "fp": 1,
        "fn": 1,
        "precision": 0.6667,
        "recall": 0.6667,
        "f1": 0.6667,
    }
    assert result["per_class"]["car"]["precision"] == 1.0
    assert result["per_class"]["person"]["recall"] == 0.5
    md = render_markdown_report(result)
    assert "0.6667" in md
