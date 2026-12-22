# ruff: noqa: E501
"""Milestone 4.1 — CV Accuracy Optimization & Diagnosis (local only).

Runs fair, reproducible comparisons on the exact same 15 extracted GT frames
(backend/data/gt_frames/*/*.jpg), preserving the M4 baseline results.
- Verifies phase-correlation camera-motion compensation on a known shift.
- Phase 1: COCO yolo11n.pt without tracking across imgsz=(640,960,1280) x conf=(0.15,0.25,0.35).
- Phase 2: VisDrone-pretrained checkpoints (visdrone-yolo11n.pt, visdrone-yolov8s.pt)
  vs COCO yolo11n.pt, plus SAHI-style tiled inference (overlapping 640px tiles + NMS).
- Saves side-by-side before/after comparison JPEGs for honest visual inspection.
- Does NOT fabricate precision/recall/F1 metrics or treat higher counts as better accuracy.
"""

from __future__ import annotations

import json
import math
import time
from pathlib import Path
from typing import Any

import cv2  # type: ignore[import-not-found]
import numpy as np  # type: ignore[import-not-found]
from ultralytics import YOLO  # type: ignore[import-not-found]

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
GT_DIR = REPO_ROOT / "backend" / "data" / "gt_frames"
MODELS_DIR = REPO_ROOT / "backend" / "data" / "cv_artifacts" / "models"
COMP_DIR = REPO_ROOT / "backend" / "data" / "cv_artifacts" / "comparisons"
OUT_JSON = REPO_ROOT / "backend" / "data" / "cv_artifacts" / "m4_1_experiments.json"
OUT_MD = REPO_ROOT / "docs" / "milestone4_1_results.md"

UNIFIED_CLASS_MAP: dict[str, str] = {
    # COCO classes
    "person": "person",
    "car": "car",
    "truck": "truck",
    "bus": "van",
    "motorcycle": "motorcycle",
    "bicycle": "bicycle",
    # VisDrone classes
    "pedestrian": "person",
    "people": "person",
    "van": "van",
    "motor": "motorcycle",
}


def map_unified_class(raw_name: str) -> str | None:
    return UNIFIED_CLASS_MAP.get(raw_name.strip().lower())


def verify_camera_motion_compensation() -> dict[str, Any]:
    """Synthetically translate a real frame by (+24, -12) px and verify phaseCorrelate recovery."""
    sample = sorted(GT_DIR.glob("parking_lot/*.jpg"))[0]
    img = cv2.imread(str(sample))
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    small = cv2.resize(gray, (320, 180))

    true_dx, true_dy = 24.0, -12.0
    mat = np.float32([[1, 0, true_dx], [0, 1, true_dy]])
    shifted = cv2.warpAffine(small, mat, (320, 180), borderMode=cv2.BORDER_REFLECT)

    (est_dx, est_dy), response = cv2.phaseCorrelate(np.float32(small), np.float32(shifted))
    err_px = math.hypot(est_dx - true_dx, est_dy - true_dy)
    # A stationary object shifts by (true_dx, true_dy); compensated displacement should be ~0
    comp_disp = math.hypot((true_dx - est_dx), (true_dy - est_dy))
    return {
        "test_image": str(sample.relative_to(REPO_ROOT)),
        "true_shift_px": [true_dx, true_dy],
        "estimated_shift_px": [round(float(est_dx), 3), round(float(est_dy), 3)],
        "response_confidence": round(float(response), 4),
        "error_px": round(err_px, 4),
        "compensated_stationary_disp_px": round(comp_disp, 4),
        "passed": err_px < 1.0,
    }


def _nms_boxes(
    boxes: list[dict[str, Any]],
    iou_thresh: float = 0.5,
) -> list[dict[str, Any]]:
    """Class-wise greedy Non-Maximum Suppression."""
    by_cls: dict[str, list[dict[str, Any]]] = {}
    for b in boxes:
        by_cls.setdefault(b["object_type"], []).append(b)

    kept: list[dict[str, Any]] = []
    for cls_boxes in by_cls.values():
        ordered = sorted(cls_boxes, key=lambda x: x["confidence"], reverse=True)
        while ordered:
            best = ordered.pop(0)
            kept.append(best)
            ax1, ay1, ax2, ay2 = best["bbox"]
            area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
            remaining = []
            for cand in ordered:
                bx1, by1, bx2, by2 = cand["bbox"]
                ix1, iy1 = max(ax1, bx1), max(ay1, by1)
                ix2, iy2 = min(ax2, bx2), min(ay2, by2)
                inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
                area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
                union = area_a + area_b - inter
                iou = inter / union if union > 0 else 0.0
                if iou < iou_thresh:
                    remaining.append(cand)
            ordered = remaining
    return kept


def detect_single(
    model: YOLO,
    bgr: np.ndarray,
    imgsz: int,
    conf: float,
) -> list[dict[str, Any]]:
    results = model.predict(bgr, imgsz=imgsz, conf=conf, verbose=False)
    dets: list[dict[str, Any]] = []
    if results and results[0].boxes is not None:
        boxes = results[0].boxes
        names = results[0].names
        for xyxy, cls_id, c in zip(
            boxes.xyxy.tolist(), boxes.cls.tolist(), boxes.conf.tolist(), strict=False
        ):
            raw = names[int(cls_id)]
            mapped = map_unified_class(raw)
            if mapped is None:
                continue
            dets.append(
                {
                    "object_type": mapped,
                    "raw_class": raw,
                    "confidence": round(float(c), 4),
                    "bbox": [round(float(v), 1) for v in xyxy],
                }
            )
    return dets


def detect_tiled(
    model: YOLO,
    bgr: np.ndarray,
    tile_size: int = 640,
    overlap: float = 0.2,
    conf: float = 0.25,
    nms_iou: float = 0.5,
) -> list[dict[str, Any]]:
    """SAHI-style sliding-window tiled inference + full-frame pass + class-wise NMS."""
    h, w = bgr.shape[:2]
    step = max(1, int(tile_size * (1.0 - overlap)))
    all_dets: list[dict[str, Any]] = []

    # Full-frame context pass
    all_dets.extend(detect_single(model, bgr, imgsz=tile_size, conf=conf))

    # Tiled crops
    xs = list(range(0, max(1, w - tile_size + 1), step))
    ys = list(range(0, max(1, h - tile_size + 1), step))
    if not xs or xs[-1] + tile_size < w:
        xs.append(max(0, w - tile_size))
    if not ys or ys[-1] + tile_size < h:
        ys.append(max(0, h - tile_size))

    for y0 in ys:
        for x0 in xs:
            x1 = min(w, x0 + tile_size)
            y1 = min(h, y0 + tile_size)
            tile = bgr[y0:y1, x0:x1]
            tile_dets = detect_single(model, tile, imgsz=tile_size, conf=conf)
            for d in tile_dets:
                bx1, by1, bx2, by2 = d["bbox"]
                d["bbox"] = [
                    round(bx1 + x0, 1),
                    round(by1 + y0, 1),
                    round(bx2 + x0, 1),
                    round(by2 + y0, 1),
                ]
                all_dets.append(d)

    return _nms_boxes(all_dets, iou_thresh=nms_iou)


def draw_detections(bgr: np.ndarray, dets: list[dict[str, Any]], header: str) -> np.ndarray:
    canvas = bgr.copy()
    colors = {
        "person": (0, 255, 160),
        "car": (255, 200, 0),
        "van": (255, 140, 0),
        "truck": (0, 140, 255),
        "motorcycle": (200, 80, 255),
        "bicycle": (80, 220, 255),
    }
    for d in dets:
        x1, y1, x2, y2 = [int(v) for v in d["bbox"]]
        color = colors.get(d["object_type"], (255, 255, 255))
        cv2.rectangle(canvas, (x1, y1), (x2, y2), color, 2)
        if len(dets) <= 35:
            cv2.putText(
                canvas,
                f"{d['object_type']} {d['confidence']:.2f}",
                (x1, max(16, y1 - 4)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.42,
                color,
                1,
            )
    cv2.rectangle(canvas, (0, 0), (canvas.shape[1], 34), (15, 23, 42), -1)
    cv2.putText(
        canvas,
        f"{header} | dets={len(dets)}",
        (10, 23),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.65,
        (255, 255, 255),
        2,
    )
    return canvas


def main() -> None:
    gt_images = sorted(GT_DIR.glob("*/*.jpg"))
    if not gt_images:
        raise SystemExit(f"No GT frames found under {GT_DIR}")
    print(f"Loaded {len(gt_images)} representative GT frames.")

    # 1. Verify camera-motion compensation mathematically
    cam_verify = verify_camera_motion_compensation()
    print("CAMERA_MOTION_VERIFY:", cam_verify)

    # Load models
    coco_path = REPO_ROOT / "backend" / "yolo11n.pt"
    vis_n_path = MODELS_DIR / "visdrone-yolo11n.pt"
    vis_s_path = MODELS_DIR / "visdrone-yolov8s.pt"

    models: dict[str, YOLO] = {"coco-yolo11n": YOLO(str(coco_path))}
    if vis_n_path.is_file():
        models["visdrone-yolo11n"] = YOLO(str(vis_n_path))
    if vis_s_path.is_file():
        models["visdrone-yolov8s"] = YOLO(str(vis_s_path))
    print("Loaded models:", list(models.keys()))

    # Pre-read frames into RAM (15 JPEGs is tiny)
    frames: list[tuple[str, str, np.ndarray]] = []
    for p in gt_images:
        clip_name = p.parent.name
        frames.append((clip_name, p.stem, cv2.imread(str(p))))

    # 2. Phase 1: COCO yolo11n grid (imgsz 640/960/1280 x conf 0.15/0.25/0.35, NO tracker)
    print("\n--- Phase 1: COCO yolo11n.pt imgsz x conf (no tracker) ---")
    phase1_rows: list[dict[str, Any]] = []
    for imgsz in (640, 960, 1280):
        for conf in (0.15, 0.25, 0.35):
            t0 = time.perf_counter()
            by_clip: dict[str, int] = {}
            total = 0
            for clip_name, _fid, bgr in frames:
                dets = detect_single(models["coco-yolo11n"], bgr, imgsz=imgsz, conf=conf)
                by_clip[clip_name] = by_clip.get(clip_name, 0) + len(dets)
                total += len(dets)
            elapsed = round(time.perf_counter() - t0, 2)
            row = {
                "model": "coco-yolo11n",
                "imgsz": imgsz,
                "conf": conf,
                "tiled": False,
                "total_dets_15_frames": total,
                "by_clip": by_clip,
                "wall_time_s": elapsed,
                "ms_per_frame": round((elapsed / len(frames)) * 1000, 1),
            }
            phase1_rows.append(row)
            print(f"  imgsz={imgsz} conf={conf} -> total={total} by_clip={by_clip} ({row['ms_per_frame']} ms/f)")

    # 3. Phase 2: VisDrone checkpoints vs COCO on exact same 15 frames
    print("\n--- Phase 2: VisDrone vs COCO model comparison (no tracker) ---")
    phase2_rows: list[dict[str, Any]] = []
    cached_mid_dets: dict[tuple[str, str], list[dict[str, Any]]] = {}
    mid_fids = {
        "bicycle": "clip-bicycle-0007",
        "highway": "clip-highway-0006",
        "parking_lot": "clip-parking-lot-0011",
        "traffic": "clip-traffic-0009",
        "warehouse": "clip-warehouse-0008",
    }

    for model_name, model in models.items():
        for imgsz in (640, 960, 1280):
            for conf in (0.15, 0.25, 0.35):
                if model_name == "coco-yolo11n":
                    # Already computed above; just record baseline mid-frame dets at 640/0.35
                    if imgsz == 640 and conf == 0.35:
                        for clip_name, fid, bgr in frames:
                            if mid_fids.get(clip_name) == fid:
                                cached_mid_dets[(clip_name, "coco-yolo11n@640")] = detect_single(
                                    model, bgr, imgsz=640, conf=0.35
                                )
                    continue
                t0 = time.perf_counter()
                by_clip = {}
                total = 0
                cls_totals: dict[str, int] = {}
                for clip_name, fid, bgr in frames:
                    dets = detect_single(model, bgr, imgsz=imgsz, conf=conf)
                    by_clip[clip_name] = by_clip.get(clip_name, 0) + len(dets)
                    total += len(dets)
                    for d in dets:
                        cls_totals[d["object_type"]] = cls_totals.get(d["object_type"], 0) + 1
                    if imgsz == 960 and conf == 0.25 and mid_fids.get(clip_name) == fid:
                        cached_mid_dets[(clip_name, f"{model_name}@960")] = dets
                    if imgsz == 1280 and conf == 0.25 and mid_fids.get(clip_name) == fid:
                        cached_mid_dets[(clip_name, f"{model_name}@1280")] = dets
                elapsed = round(time.perf_counter() - t0, 2)
                row = {
                    "model": model_name,
                    "imgsz": imgsz,
                    "conf": conf,
                    "tiled": False,
                    "total_dets_15_frames": total,
                    "by_clip": by_clip,
                    "classes": cls_totals,
                    "wall_time_s": elapsed,
                    "ms_per_frame": round((elapsed / len(frames)) * 1000, 1),
                }
                phase2_rows.append(row)
                print(
                    f"  {model_name} imgsz={imgsz} conf={conf} -> total={total} "
                    f"by_clip={by_clip} ({row['ms_per_frame']} ms/f)"
                )

    # 4. Phase 2b: SAHI-style tiled inference on the 5 mid-frames
    print("\n--- Phase 2b: Tiled inference (640px tiles, 20% overlap, conf=0.25) ---")
    tiled_rows: list[dict[str, Any]] = []
    target_models = ["coco-yolo11n"] + [m for m in ("visdrone-yolo11n", "visdrone-yolov8s") if m in models]
    for model_name in target_models:
        model = models[model_name]
        t0 = time.perf_counter()
        by_clip = {}
        total = 0
        for clip_name, fid, bgr in frames:
            if mid_fids.get(clip_name) != fid:
                continue
            dets = detect_tiled(model, bgr, tile_size=640, overlap=0.2, conf=0.25, nms_iou=0.5)
            by_clip[clip_name] = len(dets)
            total += len(dets)
            cached_mid_dets[(clip_name, f"{model_name}@tiled640")] = dets
        elapsed = round(time.perf_counter() - t0, 2)
        trow = {
            "model": model_name,
            "imgsz": 640,
            "conf": 0.25,
            "tiled": True,
            "total_dets_5_mid_frames": total,
            "by_clip": by_clip,
            "wall_time_s": elapsed,
            "ms_per_frame": round((elapsed / 5) * 1000, 1),
        }
        tiled_rows.append(trow)
        print(f"  TILED {model_name} -> total_5_mid={total} by_clip={by_clip} ({trow['ms_per_frame']} ms/f)")

    # 5. Save side-by-side before/after comparison images for visual inspection
    COMP_DIR.mkdir(parents=True, exist_ok=True)
    comp_model = "visdrone-yolov8s@960" if "visdrone-yolov8s" in models else "visdrone-yolo11n@960"
    for clip_name, fid, bgr in frames:
        if mid_fids.get(clip_name) != fid:
            continue
        left_dets = cached_mid_dets.get((clip_name, "coco-yolo11n@640"), [])
        right_dets = cached_mid_dets.get((clip_name, comp_model), [])
        left_img = draw_detections(bgr, left_dets, f"BEFORE: coco-yolo11n@640 conf=0.35 ({clip_name})")
        right_img = draw_detections(bgr, right_dets, f"AFTER: {comp_model} conf=0.25 ({clip_name})")
        # Resize pair neatly to side-by-side max width 1600
        h, w = left_img.shape[:2]
        target_w = min(800, w)
        target_h = int(h * (target_w / w))
        pair = np.hstack([cv2.resize(left_img, (target_w, target_h)), cv2.resize(right_img, (target_w, target_h))])
        out_p = COMP_DIR / f"{clip_name}_before_after.jpg"
        cv2.imwrite(str(out_p), pair, [cv2.IMWRITE_JPEG_QUALITY, 90])

    # Save raw JSON results
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(
        json.dumps(
            {
                "camera_motion_verify": cam_verify,
                "phase1_coco_grid": phase1_rows,
                "phase2_visdrone_grid": phase2_rows,
                "phase2b_tiled_5_mid": tiled_rows,
                "comparison_model": comp_model,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    # Write clean Markdown summary (strictly factual, no fabricated accuracy claims)
    lines = [
        "# Milestone 4.1 — CV Accuracy Optimization Experiments",
        "",
        "> All numbers below are **measured** on the exact same **15 representative frames** (3 per clip from `Videos/`). **No precision, recall, F1, or IoU metrics are fabricated**—higher detection counts are NOT treated as proof of better accuracy until validated against human ground-truth annotations.",
        "",
        "## 1. Camera-Motion Compensation Verification",
        "",
        f"- **Test image:** `{cam_verify['test_image']}`",
        f"- **Injected shift:** `{cam_verify['true_shift_px']}` px (320×180 grayscale)",
        f"- **Recovered shift (`cv2.phaseCorrelate`):** `{cam_verify['estimated_shift_px']}` px (response={cam_verify['response_confidence']})",
        f"- **Recovery error:** `{cam_verify['error_px']}` px",
        f"- **Residual stationary displacement after compensation:** `{cam_verify['compensated_stationary_disp_px']}` px",
        f"- **Check passed (`error < 1.0 px`):** **`{cam_verify['passed']}`**",
        "",
        "## 2. Phase 1 — COCO `yolo11n.pt` (No Tracker, 15 Frames)",
        "",
        "| `imgsz` | `conf` | Total Dets | `bicycle` | `highway` | `parking_lot` | `traffic` | `warehouse` | ms/frame |",
        "| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for r in phase1_rows:
        bc = r["by_clip"]
        lines.append(
            f"| {r['imgsz']} | {r['conf']} | {r['total_dets_15_frames']} | "
            f"{bc.get('bicycle', 0)} | {bc.get('highway', 0)} | {bc.get('parking_lot', 0)} | "
            f"{bc.get('traffic', 0)} | {bc.get('warehouse', 0)} | {r['ms_per_frame']} |"
        )

    lines.extend(
        [
            "",
            "## 3. Phase 2 — Pretrained VisDrone Checkpoints (No Tracker, 15 Frames)",
            "",
            "| Model | `imgsz` | `conf` | Total Dets | `bicycle` | `highway` | `parking_lot` | `traffic` | `warehouse` | ms/frame |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for r in phase2_rows:
        bc = r["by_clip"]
        lines.append(
            f"| `{r['model']}` | {r['imgsz']} | {r['conf']} | {r['total_dets_15_frames']} | "
            f"{bc.get('bicycle', 0)} | {bc.get('highway', 0)} | {bc.get('parking_lot', 0)} | "
            f"{bc.get('traffic', 0)} | {bc.get('warehouse', 0)} | {r['ms_per_frame']} |"
        )

    lines.extend(
        [
            "",
            "## 4. Phase 2b — Tiled / SAHI-Style Inference (5 Mid-Frames, 640px Tiles, 20% Overlap, `conf=0.25`)",
            "",
            "| Model | Total Dets (5 mid) | `bicycle` | `highway` | `parking_lot` | `traffic` | `warehouse` | ms/frame |",
            "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for r in tiled_rows:
        bc = r["by_clip"]
        lines.append(
            f"| `{r['model']}` | {r['total_dets_5_mid_frames']} | "
            f"{bc.get('bicycle', 0)} | {bc.get('highway', 0)} | {bc.get('parking_lot', 0)} | "
            f"{bc.get('traffic', 0)} | {bc.get('warehouse', 0)} | {r['ms_per_frame']} |"
        )

    lines.extend(
        [
            "",
            "## 5. Licensing Notes",
            "",
            "- **Ultralytics YOLO11 / YOLOv8:** AGPL-3.0 (commercial closed-source use requires Enterprise license).",
            "- **VisDrone-trained checkpoints (`dronefreak/visdrone-yolo11n`, `dronefreak/visdrone-yolov8s`):** Trained on VisDrone (CC BY-NC-SA 3.0 — **non-commercial research/assignment use only**). Documented as a limitation for production deployment.",
            "- Model weights (`*.pt`) and raw clips remain excluded from Git and Docker.",
            "",
        ]
    )
    OUT_MD.write_text("\n".join(lines), encoding="utf-8")
    print(f"\nDONE! Wrote {OUT_MD} and comparisons in {COMP_DIR}")


if __name__ == "__main__":
    main()
