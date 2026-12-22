"""Milestone 4 tests for local clip preprocessing helpers and precision/recall evaluator."""

from __future__ import annotations

from pathlib import Path

from app.ingestion.pipeline import ingest_scenario
from app.ingestion.schemas import ScenarioInput
from app.storage.db import Database
from scripts.evaluate_detections import (
    compute_iou,
    compute_iou_precision_recall,
    compute_precision_recall,
    render_markdown_report,
)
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


def test_iou_bounding_box_evaluator_math() -> None:
    """Verify IoU calculation and greedy bbox matching (skipping unlabelled frames)."""
    assert compute_iou([0, 0, 10, 10], [0, 0, 10, 10]) == 1.0
    assert compute_iou([0, 0, 10, 10], [20, 20, 30, 30]) == 0.0
    assert round(compute_iou([0, 0, 10, 10], [5, 0, 15, 10]), 4) == 0.3333

    detections = {
        "scenario_id": "clip-iou",
        "frames": [
            {
                "frame_id": "f0",
                "observations": [
                    {"object_type": "person", "bbox": [0, 0, 100, 100], "confidence": 0.9},
                    {"object_type": "person", "bbox": [200, 200, 250, 250], "confidence": 0.6},
                ],
            },
            {
                "frame_id": "f1",
                "observations": [
                    {"object_type": "car", "bbox": [10, 10, 50, 50], "confidence": 0.8}
                ],
            },
        ],
    }
    gt = {
        "scenario_id": "clip-iou",
        "frames": [
            {
                "frame_id": "f0",
                "boxes": [{"object_type": "person", "bbox": [5, 0, 105, 100]}],  # matches 1st
            },
            {
                "frame_id": "f1",
                "boxes": None,  # unlabelled -> skipped
            },
        ],
    }
    res = compute_iou_precision_recall(detections, gt, iou_threshold=0.5)
    assert res["labelled_frames"] == 1
    assert res["skipped_unlabelled_frames"] == 1
    assert res["overall"]["tp"] == 1
    assert res["overall"]["fp"] == 1
    assert res["overall"]["fn"] == 0
    assert res["overall"]["precision"] == 0.5
    assert res["overall"]["recall"] == 1.0
    assert res["overall"]["mean_iou"] > 0.9
    md = render_markdown_report(res)
    assert "Mean IoU" in md


def test_frames_pagination_and_bbox_norm_persistence(tmp_path: Path) -> None:
    """Verify total_frames pagination, source filtering, and bbox_norm persistence."""
    from fastapi.testclient import TestClient

    from app.main import create_app

    db_path = tmp_path / "paginate.db"
    db = Database(db_path)
    db.init_schema()

    payload = {
        "scenario_id": "clip-bbox-test",
        "name": "BBox test",
        "source": "prerecorded",
        "description": "Test bbox_norm persistence",
        "frames": [
            {
                "frame_id": f"f-{i:03d}",
                "timestamp": f"2026-12-22T10:00:{i:02d}+05:30",
                "observations": (
                    [
                        {
                            "track_id": "t1",
                            "object_type": "car",
                            "zone": "parking_lot",
                            "confidence": 0.88,
                            "bbox_norm": [0.1, 0.2, 0.3, 0.4],
                            "stationary": False,
                        }
                    ]
                    if i % 2 == 0
                    else []
                ),
            }
            for i in range(5)
        ],
    }
    scenario = ScenarioInput.model_validate(payload)
    ingest_scenario(db, scenario)

    assert db.count_frames(scenario_id="clip-bbox-test") == 5
    page = db.query_frames(
        scenario_id="clip-bbox-test",
        source="prerecorded",
        limit=2,
        offset=2,
        include_observations=True,
    )
    assert len(page) == 2
    assert [f["frame_id"] for f in page] == ["f-002", "f-003"]
    assert page[0]["observations"][0]["bbox_norm"] == [0.1, 0.2, 0.3, 0.4]
    assert page[1]["observations"] == []

    # Verify API response shape via live TestClient route
    app = create_app()
    with TestClient(app) as client:
        app.state.db = db
        resp = client.get(
            "/api/frames",
            params={
                "scenario_id": "clip-bbox-test",
                "source": "prerecorded",
                "limit": 2,
                "offset": 0,
                "include_observations": "true",
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["total_frames"] == 5
        assert data["offset"] == 0
        assert data["limit"] == 2
        assert len(data["frames"]) == 2
        assert data["frames"][0]["observations"][0]["bbox_norm"] == [0.1, 0.2, 0.3, 0.4]
