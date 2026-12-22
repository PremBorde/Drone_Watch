# ruff: noqa: E501
"""Execute Milestone 4 across all real videos in Videos/ (local only).

1. Inspect duration, resolution, FPS, frame count, and global camera motion.
2. Process all 5 clips with OpenCV + YOLO (yolo11n.pt) + ByteTrack at 1 fps:
   - Stores observation-only JSON with bboxes, track IDs, camera_motion, video_offset_s.
   - Compensates center displacement by global camera translation (phase correlation).
   - Writes annotated preview MP4s (gitignored) to backend/data/annotated_previews/.
   - Saves 3 representative JPEG frames per clip to backend/data/gt_frames/ with blank
     CSV + bbox JSON annotation templates (never uses model predictions as ground truth!).
3. Runs actual experiments:
   - Confidence threshold: 0.25 vs 0.50
   - Sampling rate: 1 fps vs 5 fps (capped at 150 sampled frames/clip for CPU speed)
   - Tracking: with ByteTrack vs without ByteTrack
4. Writes real measured results to docs/milestone4_results.md.
"""

from __future__ import annotations

import csv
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
PRERECORDED_DIR = REPO_ROOT / "backend" / "data" / "prerecorded"
PREVIEW_DIR = REPO_ROOT / "backend" / "data" / "annotated_previews"
GT_DIR = REPO_ROOT / "backend" / "data" / "gt_frames"
RESULTS_MD = REPO_ROOT / "docs" / "milestone4_results.md"

COCO_TO_OBJECT_TYPE: dict[str, str] = {
    "person": "person",
    "car": "car",
    "truck": "truck",
    "bus": "van",
    "motorcycle": "motorcycle",
    "bicycle": "bicycle",
}

IST = ZoneInfo("Asia/Kolkata")


def estimate_camera_shift(prev_gray: np.ndarray | None, curr_gray: np.ndarray) -> tuple[float, float]:
    """Estimate global (dx, dy) frame translation via OpenCV phase correlation."""
    if prev_gray is None or prev_gray.shape != curr_gray.shape:
        return (0.0, 0.0)
    p = np.float32(prev_gray)
    c = np.float32(curr_gray)
    (dx, dy), _response = cv2.phaseCorrelate(p, c)
    return (float(dx), float(dy))


def inspect_video(video_path: Path) -> dict[str, Any]:
    """Read video metadata and estimate overall camera movement magnitude."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")

    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration_s = (frame_count / fps) if fps > 0 else 0.0

    # Sample ~12 evenly spaced frames to estimate global camera motion
    step = max(1, frame_count // 12) if frame_count > 0 else 1
    prev_small: np.ndarray | None = None
    shifts: list[float] = []
    idx = 0
    while idx < frame_count:
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, frame = cap.read()
        if not ok:
            break
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        small = cv2.resize(gray, (320, 180))
        if prev_small is not None:
            dx, dy = estimate_camera_shift(prev_small, small)
            shifts.append(math.hypot(dx, dy))
        prev_small = small
        idx += step
    cap.release()

    mean_shift = round(sum(shifts) / len(shifts), 2) if shifts else 0.0
    max_shift = round(max(shifts), 2) if shifts else 0.0
    camera_motion = "moving" if mean_shift >= 2.5 else "static"

    return {
        "file": video_path.name,
        "size_mb": round(video_path.stat().st_size / (1024 * 1024), 2),
        "width": width,
        "height": height,
        "fps": round(fps, 2),
        "frame_count": frame_count,
        "duration_s": round(duration_s, 2),
        "mean_shift_px_320w": mean_shift,
        "max_shift_px_320w": max_shift,
        "camera_motion": camera_motion,
    }


def process_clip(
    model_name: str,
    video_path: Path,
    scenario_id: str,
    clip_label: str,
    camera_motion_label: str,
    sample_fps: float = 1.0,
    conf_threshold: float = 0.35,
    use_tracker: bool = True,
    max_sampled_frames: int = 120,
    stationary_px: float = 18.0,
    write_preview: bool = False,
    extract_gt_frames: bool = False,
) -> dict[str, Any]:
    """Run YOLO (+ optional ByteTrack) over a video and return stats + ScenarioInput dict."""
    t_start = time.perf_counter()
    model = YOLO(model_name)
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")

    native_fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    total_raw = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 640)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 360)
    step = max(1, round(native_fps / max(0.1, sample_fps)))
    est_samples = min(max_sampled_frames, max(1, total_raw // step))

    # Downscale preview to max width 960 to keep preview files compact
    preview_scale = min(1.0, 960.0 / max(1, width))
    pw = int(width * preview_scale)
    ph = int(height * preview_scale)
    writer = None
    preview_path: Path | None = None
    if write_preview:
        PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
        preview_path = PREVIEW_DIR / f"{scenario_id}_annotated.mp4"
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(str(preview_path), fourcc, max(1.0, sample_fps), (pw, ph))

    gt_indices: set[int] = set()
    if extract_gt_frames and est_samples >= 3:
        gt_indices = {0, est_samples // 2, est_samples - 1}
    elif extract_gt_frames:
        gt_indices = {0}

    start_dt = datetime(2026, 12, 22, 12, 0, 0, tzinfo=IST)
    zone_name = f"clip_{video_path.stem}"
    prev_gray_small: np.ndarray | None = None
    prev_centers: dict[str, tuple[float, float]] = {}

    frames_out: list[dict[str, Any]] = []
    gt_saved: list[dict[str, Any]] = []
    total_detections = 0
    unique_tracks: set[str] = set()
    class_counts: dict[str, int] = {}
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
            frame_id = f"{scenario_id}-{sample_idx:04d}"

            # Estimate global camera translation to compensate stationary detection
            gray_small = cv2.resize(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY), (320, 180))
            dx_s, dy_s = estimate_camera_shift(prev_gray_small, gray_small)
            prev_gray_small = gray_small
            cam_dx = dx_s * (width / 320.0)
            cam_dy = dy_s * (height / 180.0)
            frame_cam_shift = math.hypot(dx_s, dy_s)
            frame_cam_motion = "moving" if frame_cam_shift >= 2.5 else "static"

            if use_tracker:
                results = model.track(
                    bgr,
                    persist=True,
                    tracker="bytetrack.yaml",
                    conf=conf_threshold,
                    verbose=False,
                )
            else:
                results = model.predict(bgr, conf=conf_threshold, verbose=False)

            observations: list[dict[str, Any]] = []
            annotated_bgr = bgr.copy() if writer is not None else None

            if results and results[0].boxes is not None:
                boxes = results[0].boxes
                names = results[0].names
                xyxy_list = boxes.xyxy.tolist()
                cls_list = boxes.cls.tolist()
                conf_list = boxes.conf.tolist()
                id_list = (
                    boxes.id.tolist()
                    if (use_tracker and boxes.id is not None)
                    else [None] * len(xyxy_list)
                )

                for xyxy, cls_id, conf, trk_id in zip(
                    xyxy_list, cls_list, conf_list, id_list, strict=False
                ):
                    raw_label = names[int(cls_id)]
                    obj_type = COCO_TO_OBJECT_TYPE.get(raw_label.lower())
                    if obj_type is None:
                        continue
                    x1, y1, x2, y2 = [float(v) for v in xyxy]
                    cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
                    track_str = f"bt-{int(trk_id)}" if trk_id is not None else None
                    if track_str:
                        unique_tracks.add(track_str)

                    # Camera-motion compensated displacement
                    stationary = True
                    if track_str and track_str in prev_centers:
                        px, py = prev_centers[track_str]
                        comp_dx = (cx - px) - cam_dx
                        comp_dy = (cy - py) - cam_dy
                        stationary = math.hypot(comp_dx, comp_dy) <= stationary_px
                    if track_str:
                        prev_centers[track_str] = (cx, cy)

                    class_counts[obj_type] = class_counts.get(obj_type, 0) + 1
                    total_detections += 1

                    # Keep max 50 observations per frame to satisfy ScenarioInput schema
                    if len(observations) < 50:
                        observations.append(
                            {
                                "object_type": obj_type,
                                "zone": zone_name,
                                "track_id": track_str,
                                "stationary": stationary,
                                "confidence": round(float(conf), 3),
                                "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                                "bbox_norm": [
                                    round(x1 / width, 4),
                                    round(y1 / height, 4),
                                    round(x2 / width, 4),
                                    round(y2 / height, 4),
                                ],
                                "notes": (
                                    f"YOLO({raw_label}) conf={conf:.2f}; "
                                    f"cam_motion={frame_cam_motion}"
                                ),
                                "label_source": "detector",
                            }
                        )

                    if annotated_bgr is not None:
                        color = (0, 210, 255) if stationary else (0, 140, 255)
                        cv2.rectangle(
                            annotated_bgr,
                            (int(x1), int(y1)),
                            (int(x2), int(y2)),
                            color,
                            2,
                        )
                        tag = f"{obj_type}"
                        if track_str:
                            tag += f" {track_str}"
                        tag += f" {conf:.2f}"
                        cv2.putText(
                            annotated_bgr,
                            tag,
                            (int(x1), max(18, int(y1) - 6)),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            0.55,
                            color,
                            2,
                        )

            if not observations:
                empty_frames += 1

            frames_out.append(
                {
                    "frame_id": frame_id,
                    "timestamp": ts.isoformat(),
                    "camera_id": f"clip-{video_path.stem}",
                    "location": zone_name,
                    "video_offset_s": elapsed_s,
                    "camera_motion": frame_cam_motion,
                    "telemetry": None,
                    "observations": observations,
                }
            )

            if writer is not None and annotated_bgr is not None:
                banner = (
                    f"{frame_id} | t={elapsed_s:.1f}s | "
                    f"objs={len(observations)} | cam={frame_cam_motion}"
                )
                cv2.putText(
                    annotated_bgr,
                    banner,
                    (12, 28),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.75,
                    (255, 255, 255),
                    2,
                )
                writer.write(cv2.resize(annotated_bgr, (pw, ph)))

            if extract_gt_frames and sample_idx in gt_indices:
                clip_gt_dir = GT_DIR / video_path.stem
                clip_gt_dir.mkdir(parents=True, exist_ok=True)
                img_path = clip_gt_dir / f"{frame_id}.jpg"
                cv2.imwrite(str(img_path), cv2.resize(bgr, (pw, ph)))
                gt_saved.append(
                    {
                        "scenario_id": scenario_id,
                        "frame_id": frame_id,
                        "video_offset_s": elapsed_s,
                        "image_path": str(img_path.relative_to(REPO_ROOT)),
                        "detector_classes": sorted({o["object_type"] for o in observations}),
                    }
                )

            sample_idx += 1
            raw_idx += 1
    finally:
        cap.release()
        if writer is not None:
            writer.release()

    elapsed_wall = round(time.perf_counter() - t_start, 2)
    proc_fps = round(len(frames_out) / elapsed_wall, 2) if elapsed_wall > 0 else 0.0

    scenario_payload = {
        "scenario_id": scenario_id,
        "name": f"Real Clip — {clip_label}",
        "description": (
            f"Prerecorded real clip ({video_path.name}, camera={camera_motion_label}) processed "
            f"locally with OpenCV + {model_name} + "
            f"{'ByteTrack' if use_tracker else 'no tracker'} "
            f"at {sample_fps} fps, conf={conf_threshold}. Every sampled frame is indexed."
        ),
        "source": "prerecorded",
        "timezone": "Asia/Kolkata",
        "frames": frames_out,
    }

    return {
        "stats": {
            "clip": video_path.name,
            "scenario_id": scenario_id,
            "sample_fps": sample_fps,
            "conf": conf_threshold,
            "tracker": "bytetrack" if use_tracker else "none",
            "frames_sampled": len(frames_out),
            "empty_frames": empty_frames,
            "total_detections": total_detections,
            "unique_track_ids": len(unique_tracks),
            "class_counts": class_counts,
            "wall_time_s": elapsed_wall,
            "processing_fps": proc_fps,
            "preview_file": str(preview_path.relative_to(REPO_ROOT)) if preview_path else None,
        },
        "payload": scenario_payload,
        "gt_frames": gt_saved,
    }


def main() -> None:
    video_files = sorted(VIDEOS_DIR.glob("*.mp4"))
    if not video_files:
        raise SystemExit(f"No .mp4 files found in {VIDEOS_DIR}")

    print(f"Found {len(video_files)} videos. Inspecting metadata & camera motion...")
    inspections: list[dict[str, Any]] = []
    for vf in video_files:
        info = inspect_video(vf)
        inspections.append(info)
        print("  INSPECT:", info)

    model_name = "yolo11n.pt"
    PRERECORDED_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Main baseline pass (1 fps, conf=0.35, ByteTrack ON) with previews + GT frames
    print("\n--- Running main pass (1 fps, conf=0.35, ByteTrack) ---")
    main_stats: list[dict[str, Any]] = []
    all_gt_frames: list[dict[str, Any]] = []
    for info in inspections:
        vf = VIDEOS_DIR / info["file"]
        sc_id = f"clip-{vf.stem.replace('_', '-')}"
        label = vf.stem.replace("_", " ").title()
        res = process_clip(
            model_name=model_name,
            video_path=vf,
            scenario_id=sc_id,
            clip_label=label,
            camera_motion_label=info["camera_motion"],
            sample_fps=1.0,
            conf_threshold=0.35,
            use_tracker=True,
            max_sampled_frames=90,
            write_preview=True,
            extract_gt_frames=True,
        )
        out_json = PRERECORDED_DIR / f"{sc_id}.json"
        out_json.write_text(json.dumps(res["payload"], indent=2), encoding="utf-8")
        main_stats.append(res["stats"])
        all_gt_frames.extend(res["gt_frames"])
        print("  MAIN:", res["stats"])

    # Write blank human ground-truth templates (NEVER filled with model predictions!)
    GT_DIR.mkdir(parents=True, exist_ok=True)
    gt_csv = GT_DIR / "ground_truth_template.csv"
    with gt_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(
            ["scenario_id", "frame_id", "video_offset_s", "image_path", "object_type", "expected_count", "notes"]
        )
        for item in all_gt_frames:
            w.writerow(
                [
                    item["scenario_id"],
                    item["frame_id"],
                    item["video_offset_s"],
                    item["image_path"],
                    "person",
                    "",
                    "fill manually after inspecting image",
                ]
            )
            w.writerow(
                [
                    item["scenario_id"],
                    item["frame_id"],
                    item["video_offset_s"],
                    item["image_path"],
                    "car",
                    "",
                    "fill manually after inspecting image",
                ]
            )

    gt_bbox_json = GT_DIR / "ground_truth_bbox_template.json"
    gt_bbox_json.write_text(
        json.dumps(
            {
                "note": "Replace boxes=null with human-annotated [{'object_type': '...', 'bbox': [x1,y1,x2,y2]}] lists.",
                "frames": [
                    {
                        "scenario_id": item["scenario_id"],
                        "frame_id": item["frame_id"],
                        "image_path": item["image_path"],
                        "boxes": None,
                    }
                    for item in all_gt_frames
                ],
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    # 2. Experiment A: Confidence threshold 0.25 vs 0.50 (1 fps, ByteTrack) on all 5 clips
    print("\n--- Experiment A: Confidence 0.25 vs 0.50 ---")
    exp_conf: list[dict[str, Any]] = []
    for info in inspections:
        vf = VIDEOS_DIR / info["file"]
        for conf in (0.25, 0.50):
            r = process_clip(
                model_name=model_name,
                video_path=vf,
                scenario_id=f"exp-conf-{vf.stem}-{int(conf * 100)}",
                clip_label=vf.stem,
                camera_motion_label=info["camera_motion"],
                sample_fps=1.0,
                conf_threshold=conf,
                use_tracker=True,
                max_sampled_frames=60,
            )
            exp_conf.append(r["stats"])
            print(f"  CONF {conf}: {vf.name} -> dets={r['stats']['total_detections']} tracks={r['stats']['unique_track_ids']} fps={r['stats']['processing_fps']}")

    # 3. Experiment B: Sampling rate 1 fps vs 5 fps (conf=0.35, ByteTrack) on all 5 clips
    print("\n--- Experiment B: Sampling rate 1 fps vs 5 fps ---")
    exp_fps: list[dict[str, Any]] = []
    for info in inspections:
        vf = VIDEOS_DIR / info["file"]
        for sfps in (1.0, 5.0):
            r = process_clip(
                model_name=model_name,
                video_path=vf,
                scenario_id=f"exp-fps-{vf.stem}-{int(sfps)}",
                clip_label=vf.stem,
                camera_motion_label=info["camera_motion"],
                sample_fps=sfps,
                conf_threshold=0.35,
                use_tracker=True,
                max_sampled_frames=100,
            )
            exp_fps.append(r["stats"])
            print(f"  FPS {sfps}: {vf.name} -> frames={r['stats']['frames_sampled']} dets={r['stats']['total_detections']} tracks={r['stats']['unique_track_ids']} wall={r['stats']['wall_time_s']}s")

    # 4. Experiment C: Tracking WITH vs WITHOUT ByteTrack (1 fps, conf=0.35) on all 5 clips
    print("\n--- Experiment C: With vs Without ByteTrack ---")
    exp_track: list[dict[str, Any]] = []
    for info in inspections:
        vf = VIDEOS_DIR / info["file"]
        for use_trk in (True, False):
            r = process_clip(
                model_name=model_name,
                video_path=vf,
                scenario_id=f"exp-trk-{vf.stem}-{'on' if use_trk else 'off'}",
                clip_label=vf.stem,
                camera_motion_label=info["camera_motion"],
                sample_fps=1.0,
                conf_threshold=0.35,
                use_tracker=use_trk,
                max_sampled_frames=60,
            )
            exp_track.append(r["stats"])
            print(f"  TRACKER={'bytetrack' if use_trk else 'none'}: {vf.name} -> dets={r['stats']['total_detections']} unique_ids={r['stats']['unique_track_ids']} wall={r['stats']['wall_time_s']}s")

    # Save raw JSON summary (gitignored local copy + clean Markdown report)
    raw_out = REPO_ROOT / "backend" / "data" / "cv_artifacts" / "m4_experiment_raw.json"
    raw_out.parent.mkdir(parents=True, exist_ok=True)
    raw_out.write_text(
        json.dumps(
            {
                "inspections": inspections,
                "main_pass": main_stats,
                "exp_conf": exp_conf,
                "exp_fps": exp_fps,
                "exp_track": exp_track,
                "gt_frames_saved": len(all_gt_frames),
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    lines = [
        "# Milestone 4 — Real Video Clip Results (Local OpenCV + YOLO11n + ByteTrack)",
        "",
        "> All detections and timings below are **measured** from the 5 local clips in `Videos/` using `yolo11n.pt` on CPU. **No precision/recall numbers are fabricated**—precision, recall, F1, and IoU remain pending until a human completes the ground-truth template files under `backend/data/gt_frames/`.",
        "",
        "## 1. Video Inspection Summary",
        "",
        "| Clip | Size (MB) | Resolution | FPS | Duration (s) | Frames | Mean Cam Shift (320w px) | Camera Motion |",
        "| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |",
    ]
    for info in inspections:
        lines.append(
            f"| `{info['file']}` | {info['size_mb']} | {info['width']}×{info['height']} | "
            f"{info['fps']} | {info['duration_s']} | {info['frame_count']} | "
            f"{info['mean_shift_px_320w']} | `{info['camera_motion']}` |"
        )

    lines.extend(
        [
            "",
            "## 2. Main Baseline Pass (1 fps, conf=0.35, ByteTrack ON, cap=90 frames)",
            "",
            "| Clip | Scenario ID | Sampled Frames | Empty Frames | Detections | Unique Track IDs | Classes | Wall Time (s) | Proc. FPS |",
            "| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |",
        ]
    )
    for st in main_stats:
        cls_str = ", ".join(f"{k}:{v}" for k, v in sorted(st["class_counts"].items())) or "none"
        lines.append(
            f"| `{st['clip']}` | `{st['scenario_id']}` | {st['frames_sampled']} | "
            f"{st['empty_frames']} | {st['total_detections']} | {st['unique_track_ids']} | "
            f"{cls_str} | {st['wall_time_s']} | {st['processing_fps']} |"
        )

    lines.extend(
        [
            "",
            "## 3. Experiment A — Confidence Threshold (0.25 vs 0.50, 1 fps, ByteTrack)",
            "",
            "| Clip | Conf | Frames | Detections | Empty Frames | Unique Track IDs | Wall Time (s) |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for st in exp_conf:
        lines.append(
            f"| `{st['clip']}` | {st['conf']} | {st['frames_sampled']} | "
            f"{st['total_detections']} | {st['empty_frames']} | {st['unique_track_ids']} | "
            f"{st['wall_time_s']} |"
        )

    lines.extend(
        [
            "",
            "## 4. Experiment B — Sampling Rate (1 fps vs 5 fps, conf=0.35, ByteTrack)",
            "",
            "| Clip | Sample FPS | Frames | Detections | Unique Track IDs | Wall Time (s) | Proc. FPS |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for st in exp_fps:
        lines.append(
            f"| `{st['clip']}` | {st['sample_fps']} | {st['frames_sampled']} | "
            f"{st['total_detections']} | {st['unique_track_ids']} | {st['wall_time_s']} | "
            f"{st['processing_fps']} |"
        )

    lines.extend(
        [
            "",
            "## 5. Experiment C — With ByteTrack vs Without ByteTrack (1 fps, conf=0.35)",
            "",
            "| Clip | Tracker | Frames | Detections | Unique Track IDs | Wall Time (s) |",
            "| --- | --- | ---: | ---: | ---: | ---: |",
        ]
    )
    for st in exp_track:
        lines.append(
            f"| `{st['clip']}` | `{st['tracker']}` | {st['frames_sampled']} | "
            f"{st['total_detections']} | {st['unique_track_ids']} | {st['wall_time_s']} |"
        )

    lines.extend(
        [
            "",
            "## 6. Ground-Truth Annotation Status (No Fabricated Metrics)",
            "",
            f"- Extracted **{len(all_gt_frames)} representative frames** (3 per clip) to `backend/data/gt_frames/<clip>/` (gitignored).",
            "- Blank templates ready for manual human annotation:",
            "  - Count CSV: `backend/data/gt_frames/ground_truth_template.csv`",
            "  - Bounding-box IoU JSON: `backend/data/gt_frames/ground_truth_bbox_template.json`",
            "- Run `backend/scripts/evaluate_detections.py --detections ... --gt-json ...` (or `--labels ...`) after filling human labels to compute real Precision, Recall, F1, and Mean IoU.",
            "",
            "## 7. Licensing & Deployment Blockers",
            "",
            "- Raw clips in `Videos/` (`~233 MB` total) and `yolo11n.pt` weights are **excluded from Git and Docker**.",
            "- **Action required before publishing video assets:** confirm licensing/redistribution rights for all 5 clips before committing or hosting even compressed previews publicly.",
            "- Preprocessed detection JSONs in `backend/data/prerecorded/*.json` are tiny text files safe for Render's 512 MB free tier.",
            "",
        ]
    )

    RESULTS_MD.write_text("\n".join(lines), encoding="utf-8")
    print(f"\nDONE! Wrote {RESULTS_MD}")


if __name__ == "__main__":
    main()
