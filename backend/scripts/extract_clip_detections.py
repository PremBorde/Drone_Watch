"""Local-only OpenCV + YOLO + ByteTrack clip preprocessor (Milestone 4).

Runs on your machine to convert a real video clip into DroneWatch AI's
observation-only `ScenarioInput` JSON format (source='prerecorded',
label_source='detector'). Every sampled frame is included, even empty frames.

Install local CV dependencies first (never in Render production image):
    pip install -r backend/requirements-cv.txt

Example:
    python backend/scripts/extract_clip_detections.py ^
        --video path/to/clip.mp4 ^
        --scenario-id clip-gate-demo ^
        --zone main_gate ^
        --sample-fps 1 ^
        --out backend/data/prerecorded/clip-gate-demo.json ^
        --label-template backend/data/prerecorded/clip-gate-demo_labels_template.csv
"""

from __future__ import annotations

import argparse
import csv
import json
import math
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

# Map common COCO detector classes into DroneWatch ObjectType literals
COCO_TO_OBJECT_TYPE: dict[str, str] = {
    "person": "person",
    "car": "car",
    "truck": "truck",
    "bus": "van",
    "motorcycle": "motorcycle",
    "bicycle": "bicycle",
}


def map_coco_class(class_name: str) -> str | None:
    """Map a COCO class name to a DroneWatch object_type, or None if ignored."""
    return COCO_TO_OBJECT_TYPE.get(class_name.strip().lower())


def is_stationary(
    prev_center: tuple[float, float] | None,
    curr_center: tuple[float, float],
    max_move_px: float = 18.0,
) -> bool:
    """Return True if a tracked object moved <= max_move_px since the previous sampled frame."""
    if prev_center is None:
        return True
    dist = math.hypot(curr_center[0] - prev_center[0], curr_center[1] - prev_center[1])
    return dist <= max_move_px


def build_scenario_payload(
    scenario_id: str,
    name: str,
    description: str,
    timezone_name: str,
    frames: list[dict[str, Any]],
) -> dict[str, Any]:
    """Assemble a valid observation-only ScenarioInput JSON dictionary."""
    return {
        "scenario_id": scenario_id,
        "name": name,
        "description": description,
        "source": "prerecorded",
        "timezone": timezone_name,
        "frames": frames,
    }


def write_label_template_csv(frames: list[dict[str, Any]], out_csv: Path) -> None:
    """Write a blank hand-labelling CSV template covering every sampled frame."""
    out_csv.parent.mkdir(parents=True, exist_ok=True)
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["frame_id", "timestamp", "object_type", "expected_count", "notes"])
        for fr in frames:
            detected_types = sorted({o["object_type"] for o in fr["observations"]})
            if not detected_types:
                writer.writerow(
                    [fr["frame_id"], fr["timestamp"], "person", "", "empty by detector"]
                )
            else:
                for obj_type in detected_types:
                    writer.writerow([fr["frame_id"], fr["timestamp"], obj_type, "", ""])


def extract_video_detections(
    video_path: Path,
    scenario_id: str,
    name: str,
    zone: str,
    start_iso: str,
    sample_fps: float,
    model_name: str,
    conf_threshold: float,
    stationary_px: float,
) -> list[dict[str, Any]]:
    """Run OpenCV + YOLO + ByteTrack over sampled frames from a local video file."""
    try:
        import cv2  # type: ignore[import-not-found]
        from ultralytics import YOLO  # type: ignore[import-not-found]
    except ImportError as exc:
        raise SystemExit(
            "Missing local CV libraries. Install with:\n"
            "  pip install -r backend/requirements-cv.txt"
        ) from exc

    if not video_path.is_file():
        raise SystemExit(f"Video file not found: {video_path}")

    start_dt = datetime.fromisoformat(start_iso)
    if start_dt.tzinfo is None or start_dt.utcoffset() is None:
        start_dt = start_dt.replace(tzinfo=ZoneInfo("Asia/Kolkata"))

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise SystemExit(f"OpenCV could not open video: {video_path}")

    native_fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    frame_step = max(1, round(native_fps / max(0.1, sample_fps)))
    model = YOLO(model_name)

    prev_centers: dict[str, tuple[float, float]] = {}
    frames: list[dict[str, Any]] = []
    raw_idx = 0
    sample_idx = 0

    try:
        while True:
            ok, bgr_frame = cap.read()
            if not ok:
                break
            if raw_idx % frame_step != 0:
                raw_idx += 1
                continue

            elapsed_sec = raw_idx / native_fps
            ts = start_dt + timedelta(seconds=elapsed_sec)
            frame_id = f"{scenario_id}-{sample_idx:04d}"

            results = model.track(
                bgr_frame,
                persist=True,
                tracker="bytetrack.yaml",
                conf=conf_threshold,
                verbose=False,
            )

            observations: list[dict[str, Any]] = []
            if results and results[0].boxes is not None:
                boxes = results[0].boxes
                names = results[0].names
                xyxy_list = boxes.xyxy.tolist()
                cls_list = boxes.cls.tolist()
                conf_list = boxes.conf.tolist()
                id_list = (
                    boxes.id.tolist()
                    if boxes.id is not None
                    else [None] * len(xyxy_list)
                )
                for xyxy, cls_id, conf, trk_id in zip(
                    xyxy_list, cls_list, conf_list, id_list, strict=False
                ):
                    raw_label = names[int(cls_id)]
                    obj_type = map_coco_class(raw_label)
                    if obj_type is None:
                        continue
                    x1, y1, x2, y2 = xyxy
                    center = ((x1 + x2) / 2.0, (y1 + y2) / 2.0)
                    track_str = f"bt-{int(trk_id)}" if trk_id is not None else None
                    stationary = is_stationary(
                        prev_centers.get(track_str) if track_str else None,
                        center,
                        max_move_px=stationary_px,
                    )
                    if track_str:
                        prev_centers[track_str] = center
                    observations.append(
                        {
                            "object_type": obj_type,
                            "zone": zone,
                            "track_id": track_str,
                            "stationary": stationary,
                            "confidence": round(float(conf), 3),
                            "notes": f"YOLO class: {raw_label}; model: {model_name}",
                            "label_source": "detector",
                        }
                    )

            # Every sampled frame is indexed—even when observations is empty
            frames.append(
                {
                    "frame_id": frame_id,
                    "timestamp": ts.isoformat(),
                    "camera_id": "clip-cam-01",
                    "location": zone,
                    "telemetry": None,
                    "observations": observations,
                }
            )
            sample_idx += 1
            raw_idx += 1
    finally:
        cap.release()

    return frames


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract YOLO + ByteTrack detections from a local clip into DroneWatch JSON."
    )
    parser.add_argument("--video", type=Path, required=True, help="Path to local video clip")
    parser.add_argument("--scenario-id", required=True, help="Scenario ID (alnum, -, _)")
    parser.add_argument("--name", default="Prerecorded Clip Demo", help="Human-readable name")
    parser.add_argument("--zone", default="main_gate", help="Zone label for detections")
    parser.add_argument(
        "--start-iso",
        default="2026-12-22T18:00:00+05:30",
        help="Timezone-aware start timestamp for frame 0",
    )
    parser.add_argument("--sample-fps", type=float, default=1.0, help="Frames sampled per second")
    parser.add_argument("--model", default="yolo11n.pt", help="Ultralytics YOLO model weights")
    parser.add_argument("--conf", type=float, default=0.35, help="Detection confidence threshold")
    parser.add_argument(
        "--stationary-px",
        type=float,
        default=18.0,
        help="Max center movement in px to mark stationary",
    )
    parser.add_argument("--out", type=Path, required=True, help="Output ScenarioInput JSON path")
    parser.add_argument(
        "--label-template",
        type=Path,
        default=None,
        help="Optional CSV template path for hand-labelling precision/recall",
    )
    args = parser.parse_args()

    frames = extract_video_detections(
        video_path=args.video,
        scenario_id=args.scenario_id,
        name=args.name,
        zone=args.zone,
        start_iso=args.start_iso,
        sample_fps=args.sample_fps,
        model_name=args.model,
        conf_threshold=args.conf,
        stationary_px=args.stationary_px,
    )
    payload = build_scenario_payload(
        scenario_id=args.scenario_id,
        name=args.name,
        description=(
            f"Prerecorded clip processed locally with OpenCV + {args.model} + ByteTrack "
            f"at {args.sample_fps} fps. Every sampled frame is indexed."
        ),
        timezone_name="Asia/Kolkata",
        frames=frames,
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {len(frames)} sampled frames to {args.out}")

    if args.label_template is not None:
        write_label_template_csv(frames, args.label_template)
        print(f"Wrote blank hand-label template to {args.label_template}")


if __name__ == "__main__":
    main()
