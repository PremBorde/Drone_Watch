# ruff: noqa: E501
"""Milestone 4.1 Phase 4 — Regenerate optimized prerecorded JSONs & previews.

Applies the best visually & experimentally supported config per domain:
- Outdoor aerial clips (`bicycle`, `highway`, `parking_lot`, `traffic`):
    visdrone-yolov8s.pt @ imgsz=960, conf=0.25, 5 FPS, tuned bytetrack_aerial.yaml
- Indoor close-up clip (`warehouse`):
    coco-yolo11n.pt @ imgsz=960, conf=0.25, 5 FPS, tuned bytetrack_aerial.yaml

Also runs a real default-vs-tuned ByteTrack comparison at 5 FPS on `parking_lot.mp4`
and `bicycle.mp4` and appends Phase 4 tables to `docs/milestone4_1_results.md`.
"""

from __future__ import annotations

import json
import math
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import cv2  # type: ignore[import-not-found]
import numpy as np  # type: ignore[import-not-found]
from ultralytics import YOLO  # type: ignore[import-not-found]

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
VIDEOS_DIR = REPO_ROOT / "Videos"
MODELS_DIR = REPO_ROOT / "backend" / "data" / "cv_artifacts" / "models"
PRERECORDED_DIR = REPO_ROOT / "backend" / "data" / "prerecorded"
PREVIEW_DIR = REPO_ROOT / "backend" / "data" / "annotated_previews"
TRACKER_TUNED = Path(__file__).resolve().parent / "bytetrack_aerial.yaml"
RESULTS_MD = REPO_ROOT / "docs" / "milestone4_1_results.md"

UNIFIED_CLASS_MAP: dict[str, str] = {
    "person": "person",
    "car": "car",
    "truck": "truck",
    "bus": "van",
    "motorcycle": "motorcycle",
    "bicycle": "bicycle",
    "pedestrian": "person",
    "people": "person",
    "van": "van",
    "motor": "motorcycle",
}

IST = ZoneInfo("Asia/Kolkata")


def estimate_camera_shift(prev_gray: np.ndarray | None, curr_gray: np.ndarray) -> tuple[float, float]:
    if prev_gray is None or prev_gray.shape != curr_gray.shape:
        return (0.0, 0.0)
    (dx, dy), _ = cv2.phaseCorrelate(np.float32(prev_gray), np.float32(curr_gray))
    return (float(dx), float(dy))


def run_clip(
    video_path: Path,
    model_path: Path,
    model_label: str,
    scenario_id: str,
    clip_label: str,
    tracker_cfg: str,
    sample_fps: float = 5.0,
    imgsz: int = 960,
    conf: float = 0.25,
    max_sampled_frames: int = 60,
    write_preview: bool = False,
    write_json: bool = False,
    stationary_px: float = 18.0,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    model = YOLO(str(model_path))
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open {video_path}")

    native_fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 640)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 360)
    step = max(1, round(native_fps / sample_fps))

    preview_scale = min(1.0, 960.0 / max(1, width))
    pw, ph = int(width * preview_scale), int(height * preview_scale)
    writer = None
    preview_path: Path | None = None
    if write_preview:
        PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
        preview_path = PREVIEW_DIR / f"{scenario_id}_m4_1_annotated.mp4"
        writer = cv2.VideoWriter(
            str(preview_path), cv2.VideoWriter_fourcc(*"mp4v"), sample_fps, (pw, ph)
        )

    zone_name = f"clip_{video_path.stem}"
    start_dt = datetime(2026, 12, 22, 12, 0, 0, tzinfo=IST)
    prev_small: np.ndarray | None = None
    prev_centers: dict[str, tuple[float, float]] = {}

    frames_out: list[dict[str, Any]] = []
    track_lengths: dict[str, int] = {}
    class_counts: dict[str, int] = {}
    total_dets = 0
    empty_frames = 0
    raw_idx = 0
    sample_idx = 0

    try:
        while sample_idx < max_sampled_frames:
            ok, bgr = cap.read()
            if not ok:
                break
            if raw_idx % step != 0:
                raw_idx += 1
                continue

            elapsed_s = round(raw_idx / native_fps, 2)
            ts = start_dt + timedelta(seconds=elapsed_s)
            fid = f"{scenario_id}-{sample_idx:04d}"

            small = cv2.resize(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), (320, 180))
            dx_s, dy_s = estimate_camera_shift(prev_small, small)
            prev_small = small
            cam_dx = dx_s * (width / 320.0)
            cam_dy = dy_s * (height / 180.0)
            cam_motion = "moving" if math.hypot(dx_s, dy_s) >= 2.5 else "static"

            results = model.track(
                bgr,
                imgsz=imgsz,
                persist=True,
                tracker=tracker_cfg,
                conf=conf,
                verbose=False,
            )

            candidates: list[dict[str, Any]] = []
            canvas = bgr.copy() if writer is not None else None
            if results and results[0].boxes is not None:
                boxes = results[0].boxes
                names = results[0].names
                xyxy_list = boxes.xyxy.tolist()
                cls_list = boxes.cls.tolist()
                conf_list = boxes.conf.tolist()
                id_list = boxes.id.tolist() if boxes.id is not None else [None] * len(xyxy_list)
                for xyxy, cls_id, c, tid in zip(xyxy_list, cls_list, conf_list, id_list, strict=False):
                    raw_cls = names[int(cls_id)]
                    obj_type = UNIFIED_CLASS_MAP.get(raw_cls.lower())
                    if obj_type is None:
                        continue
                    x1, y1, x2, y2 = [float(v) for v in xyxy]
                    cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
                    tstr = f"bt-{int(tid)}" if tid is not None else None

                    stationary = True
                    if tstr and tstr in prev_centers:
                        px, py = prev_centers[tstr]
                        comp_dx = (cx - px) - cam_dx
                        comp_dy = (cy - py) - cam_dy
                        stationary = math.hypot(comp_dx, comp_dy) <= stationary_px
                    if tstr:
                        prev_centers[tstr] = (cx, cy)
                        track_lengths[tstr] = track_lengths.get(tstr, 0) + 1

                    class_counts[obj_type] = class_counts.get(obj_type, 0) + 1
                    total_dets += 1
                    candidates.append(
                        {
                            "object_type": obj_type,
                            "zone": zone_name,
                            "track_id": tstr,
                            "stationary": stationary,
                            "confidence": round(float(c), 3),
                            "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                            "bbox_norm": [
                                round(x1 / width, 4),
                                round(y1 / height, 4),
                                round(x2 / width, 4),
                                round(y2 / height, 4),
                            ],
                            "notes": f"{model_label}({raw_cls}) conf={c:.2f}; cam={cam_motion}",
                            "label_source": "detector",
                        }
                    )

                    if canvas is not None:
                        color = (0, 230, 140) if obj_type == "person" else (0, 195, 255)
                        cv2.rectangle(canvas, (int(x1), int(y1)), (int(x2), int(y2)), color, 2)
                        if len(xyxy_list) <= 35:
                            tag = f"{obj_type}"
                            if tstr:
                                tag += f" {tstr}"
                            cv2.putText(
                                canvas,
                                tag,
                                (int(x1), max(16, int(y1) - 4)),
                                cv2.FONT_HERSHEY_SIMPLEX,
                                0.5,
                                color,
                                1,
                            )

            # Cap stored observations per frame to 50 highest-confidence to satisfy ScenarioInput
            candidates.sort(key=lambda o: o["confidence"], reverse=True)
            observations = candidates[:50]
            if not observations:
                empty_frames += 1

            frames_out.append(
                {
                    "frame_id": fid,
                    "timestamp": ts.isoformat(),
                    "camera_id": f"clip-{video_path.stem}",
                    "location": zone_name,
                    "video_offset_s": elapsed_s,
                    "camera_motion": cam_motion,
                    "telemetry": None,
                    "observations": observations,
                }
            )

            if writer is not None and canvas is not None:
                banner = f"{fid} | {model_label}@{imgsz} | t={elapsed_s:.1f}s | dets={len(candidates)} | cam={cam_motion}"
                cv2.rectangle(canvas, (0, 0), (canvas.shape[1], 36), (15, 23, 42), -1)
                cv2.putText(canvas, banner, (12, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (255, 255, 255), 2)
                writer.write(cv2.resize(canvas, (pw, ph)))

            sample_idx += 1
            raw_idx += 1
    finally:
        cap.release()
        if writer is not None:
            writer.release()

    wall = round(time.perf_counter() - t0, 2)
    avg_track_len = (
        round(sum(track_lengths.values()) / len(track_lengths), 2) if track_lengths else 0.0
    )

    if write_json:
        payload = {
            "scenario_id": scenario_id,
            "name": f"Real Clip — {clip_label} (M4.1)",
            "description": (
                f"Prerecorded real clip ({video_path.name}) processed locally with "
                f"{model_label} @ imgsz={imgsz}, conf={conf}, {sample_fps} fps, "
                "tuned ByteTrack (bytetrack_aerial.yaml). Top 50 dets/frame stored."
            ),
            "source": "prerecorded",
            "timezone": "Asia/Kolkata",
            "frames": frames_out,
        }
        PRERECORDED_DIR.mkdir(parents=True, exist_ok=True)
        out_p = PRERECORDED_DIR / f"{scenario_id}.json"
        out_p.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    return {
        "clip": video_path.name,
        "scenario_id": scenario_id,
        "model": model_label,
        "imgsz": imgsz,
        "conf": conf,
        "tracker": Path(tracker_cfg).name,
        "frames": len(frames_out),
        "empty_frames": empty_frames,
        "total_dets": total_dets,
        "unique_tracks": len(track_lengths),
        "avg_track_len_frames": avg_track_len,
        "classes": class_counts,
        "wall_time_s": wall,
        "proc_fps": round(len(frames_out) / wall, 2) if wall > 0 else 0.0,
        "preview": str(preview_path.relative_to(REPO_ROOT)) if preview_path else None,
    }


def main() -> None:
    vis_s = MODELS_DIR / "visdrone-yolov8s.pt"
    coco_n = REPO_ROOT / "backend" / "yolo11n.pt"

    # 1. ByteTrack default vs tuned comparison at 5 FPS (no overwrite)
    print("--- ByteTrack Default vs Tuned (5 FPS, imgsz=960, conf=0.25, 30 frames) ---")
    bt_rows = []
    for clip_name in ("bicycle.mp4", "parking_lot.mp4"):
        vf = VIDEOS_DIR / clip_name
        for trk_label, trk_cfg in (
            ("default", "bytetrack.yaml"),
            ("tuned_aerial", str(TRACKER_TUNED)),
        ):
            r = run_clip(
                video_path=vf,
                model_path=vis_s,
                model_label="visdrone-yolov8s",
                scenario_id=f"bt-{vf.stem}-{trk_label}",
                clip_label=vf.stem,
                tracker_cfg=trk_cfg,
                sample_fps=5.0,
                imgsz=960,
                conf=0.25,
                max_sampled_frames=30,
            )
            r["tracker_label"] = trk_label
            bt_rows.append(r)
            print(f"  {clip_name} [{trk_label}]: dets={r['total_dets']} tracks={r['unique_tracks']} avg_len={r['avg_track_len_frames']}f")

    # 2. Regenerate all 5 production prerecorded JSONs & annotated preview MP4s
    print("\n--- Regenerating optimized M4.1 prerecorded JSONs & annotated previews ---")
    configs = [
        ("bicycle.mp4", vis_s, "visdrone-yolov8s", "clip-bicycle", "Bicycle Road"),
        ("highway.mp4", vis_s, "visdrone-yolov8s", "clip-highway", "Highway Nadir"),
        ("parking_lot.mp4", vis_s, "visdrone-yolov8s", "clip-parking-lot", "Parking Lot"),
        ("traffic.mp4", vis_s, "visdrone-yolov8s", "clip-traffic", "Traffic Nadir"),
        ("warehouse.mp4", coco_n, "coco-yolo11n", "clip-warehouse", "Warehouse Indoor"),
    ]
    final_rows = []
    for fname, mpath, mlabel, sc_id, clabel in configs:
        r = run_clip(
            video_path=VIDEOS_DIR / fname,
            model_path=mpath,
            model_label=mlabel,
            scenario_id=sc_id,
            clip_label=clabel,
            tracker_cfg=str(TRACKER_TUNED),
            sample_fps=5.0,
            imgsz=960,
            conf=0.25,
            max_sampled_frames=60,
            write_preview=True,
            write_json=True,
        )
        final_rows.append(r)
        print(
            f"  FINAL {fname} ({mlabel}): frames={r['frames']} empty={r['empty_frames']} "
            f"dets={r['total_dets']} tracks={r['unique_tracks']} avg_len={r['avg_track_len_frames']}f wall={r['wall_time_s']}s"
        )

    # Append Phase 4 results to docs/milestone4_1_results.md
    extra = [
        "",
        "## 6. ByteTrack Default vs Tuned Aerial Config (5 FPS, `imgsz=960`, `conf=0.25`, 30 frames)",
        "",
        "| Clip | Tracker | Detections | Unique Track IDs | Avg Track Length (frames) | Wall Time (s) |",
        "| --- | --- | ---: | ---: | ---: | ---: |",
    ]
    for r in bt_rows:
        extra.append(
            f"| `{r['clip']}` | `{r['tracker_label']}` | {r['total_dets']} | "
            f"{r['unique_tracks']} | {r['avg_track_len_frames']} | {r['wall_time_s']} |"
        )

    extra.extend(
        [
            "",
            "## 7. Selected Final Configuration & Regenerated Prerecorded Clips (5 FPS, `imgsz=960`, `conf=0.25`, cap=60 frames)",
            "",
            "> Selection based on **visual inspection + measured speed/tracking**, NOT blind detection count: `visdrone-yolov8s.pt` clearly excelled on all 4 outdoor aerial clips (including turning `highway` and `traffic` from `0` detections to accurate vehicle boxes and removing the rooftop AC false positive on `bicycle`), while `coco-yolo11n.pt` was retained for indoor close-up `warehouse.mp4` because VisDrone missed both overhead workers and falsely boxed a shelving rack.",
            "",
            "| Clip | Model | Frames | Empty | Total Dets | Unique Tracks | Avg Track Len (f) | Classes | Wall Time (s) |",
            "| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |",
        ]
    )
    for r in final_rows:
        cls_s = ", ".join(f"{k}:{v}" for k, v in sorted(r["classes"].items())) or "none"
        extra.append(
            f"| `{r['clip']}` | `{r['model']}` | {r['frames']} | {r['empty_frames']} | "
            f"{r['total_dets']} | {r['unique_tracks']} | {r['avg_track_len_frames']} | "
            f"{cls_s} | {r['wall_time_s']} |"
        )

    extra.extend(
        [
            "",
            "## 8. Ground-Truth Annotation Workflow (No Fabricated Metrics)",
            "",
            "1. Open `backend/data/gt_frames/annotate.html` directly in Chrome (self-contained offline tool with all 15 frames).",
            "2. Draw bounding boxes using the consistent class buttons (`person`, `car`, `truck`, `van`, `motorcycle`, `bicycle`).",
            "3. Click **Export ground_truth_bbox.json**.",
            "4. Run IoU-based evaluation against any model JSON:",
            "```bash",
            "cd backend",
            ".venv\\Scripts\\python.exe scripts\\evaluate_detections.py --detections data\\prerecorded\\clip-parking-lot.json --gt-json data\\gt_frames\\ground_truth_bbox.json --iou-threshold 0.5",
            "```",
            "",
            "## 9. Remaining Limitations",
            "",
            "- **Human GT metrics pending:** Exact Precision, Recall, F1, and Mean IoU remain uncomputed until you annotate the 15 frames in `annotate.html`.",
            "- **VisDrone licensing:** `dronefreak/visdrone-yolov8s` is non-commercial (VisDrone CC BY-NC-SA 3.0 + Ultralytics AGPL-3.0). Suitable for this prototype/assignment; commercial use requires commercial-licensed weights.",
            "- **Raw clip licensing & Render video playback:** Confirm redistribution rights for the 5 clips before hosting compressed video previews publicly.",
            "- **Domain split:** No single lightweight checkpoint excelled across both outdoor aerial nadir clips and indoor close-up warehouse clips; production should route by camera profile (aerial vs indoor fixed camera).",
            "",
        ]
    )
    existing = RESULTS_MD.read_text(encoding="utf-8")
    RESULTS_MD.write_text(existing + "\n".join(extra), encoding="utf-8")
    print(f"\nDONE! Updated {RESULTS_MD} and regenerated all 5 prerecorded JSONs + previews.")


if __name__ == "__main__":
    main()
