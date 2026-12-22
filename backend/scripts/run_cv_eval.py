"""Quantitative evaluation of baseline COCO YOLO11n vs optimized VisDrone YOLOv8s.

Compares uncapped detector predictions against manual human ground-truth boxes
exported from annotate.html using normalized [0..1] coordinates and class-aware
greedy one-to-one IoU matching at IoU >= 0.50.
"""

from __future__ import annotations

import json
import time
from collections import defaultdict
from pathlib import Path
from typing import Any

import cv2
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
GT_DIR = ROOT / "data" / "gt_frames"
GT_JSON = GT_DIR / "ground_truth_bbox.json"
MODELS_DIR = ROOT / "data" / "cv_artifacts" / "models"
PREREC_DIR = ROOT / "data" / "prerecorded"
OUT_JSON = ROOT / "data" / "cv_artifacts" / "cv_eval_results.json"

COCO_MAP = {
    "person": "person",
    "car": "car",
    "truck": "truck",
    "bus": "van",
    "motorcycle": "motorcycle",
    "bicycle": "bicycle",
}

VISDRONE_MAP = {
    "pedestrian": "person",
    "people": "person",
    "bicycle": "bicycle",
    "car": "car",
    "van": "van",
    "truck": "truck",
    "bus": "van",
    "motor": "motorcycle",
    "tricycle": "motorcycle",
}

CLASSES = ["person", "car", "truck", "van", "motorcycle", "bicycle"]


def clip_norm(box: list[float], w: int, h: int) -> list[float]:
    x1, y1, x2, y2 = box
    return [
        max(0.0, min(1.0, x1 / w)),
        max(0.0, min(1.0, y1 / h)),
        max(0.0, min(1.0, x2 / w)),
        max(0.0, min(1.0, y2 / h)),
    ]


def iou(a: list[float], b: list[float]) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union > 0.0 else 0.0


def metrics_from_counts(tp: int, fp: int, fn: int, ious: list[float]) -> dict[str, Any]:
    p = tp / (tp + fp) if (tp + fp) > 0 else None
    r = tp / (tp + fn) if (tp + fn) > 0 else None
    f1 = (2 * p * r / (p + r)) if (p is not None and r is not None and (p + r) > 0) else None
    mean_iou = (sum(ious) / len(ious)) if ious else None
    return {
        "gt_count": tp + fn,
        "pred_count": tp + fp,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "precision": round(p, 4) if p is not None else None,
        "recall": round(r, 4) if r is not None else None,
        "f1": round(f1, 4) if f1 is not None else None,
        "mean_iou": round(mean_iou, 4) if mean_iou is not None else None,
    }


def match_frame(
    gt_boxes: list[dict[str, Any]],
    pred_boxes: list[dict[str, Any]],
    iou_thresh: float = 0.5,
) -> tuple[int, int, int, list[float], dict[str, dict[str, Any]]]:
    """Class-aware greedy one-to-one matching sorted by prediction confidence desc."""
    per_cls = {c: {"tp": 0, "fp": 0, "fn": 0, "ious": []} for c in CLASSES}
    gt_by_cls: dict[str, list[list[float]]] = defaultdict(list)
    for g in gt_boxes:
        gt_by_cls[g["object_type"]].append(g["bbox_norm"])

    pred_by_cls: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for p in sorted(pred_boxes, key=lambda x: x.get("confidence", 1.0), reverse=True):
        pred_by_cls[p["object_type"]].append(p)

    tp_tot = fp_tot = fn_tot = 0
    all_ious: list[float] = []

    for c in CLASSES:
        gts = gt_by_cls.get(c, [])
        preds = pred_by_cls.get(c, [])
        used: set[int] = set()
        for p in preds:
            best_i, best_val = -1, 0.0
            for gi, gb in enumerate(gts):
                if gi in used:
                    continue
                val = iou(p["bbox_norm"], gb)
                if val > best_val:
                    best_val = val
                    best_i = gi
            if best_i >= 0 and best_val >= iou_thresh:
                used.add(best_i)
                per_cls[c]["tp"] += 1
                per_cls[c]["ious"].append(best_val)
                tp_tot += 1
                all_ious.append(best_val)
            else:
                per_cls[c]["fp"] += 1
                fp_tot += 1
        fn = len(gts) - len(used)
        per_cls[c]["fn"] += fn
        fn_tot += fn

    return tp_tot, fp_tot, fn_tot, all_ious, per_cls


def run_detector(
    model: YOLO,
    class_map: dict[str, str],
    img_path: Path,
    imgsz: int,
    conf: float,
) -> tuple[list[dict[str, Any]], float]:
    im = cv2.imread(str(img_path))
    h, w = im.shape[:2]
    t0 = time.perf_counter()
    res = model.predict(im, imgsz=imgsz, conf=conf, max_det=300, verbose=False)[0]
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    names = model.names
    preds: list[dict[str, Any]] = []
    if res.boxes is not None:
        for box in res.boxes:
            raw_cls = str(names[int(box.cls[0])]).strip().lower()
            mapped = class_map.get(raw_cls)
            if not mapped:
                continue
            xyxy = box.xyxy[0].tolist()
            preds.append(
                {
                    "object_type": mapped,
                    "confidence": float(box.conf[0]),
                    "bbox_norm": clip_norm(xyxy, w, h),
                }
            )
    return preds, elapsed_ms


def evaluate_config(
    name: str,
    gt_frames: list[dict[str, Any]],
    pred_fn,
) -> dict[str, Any]:
    tp = fp = fn = 0
    ious: list[float] = []
    times: list[float] = []
    cls_agg = {c: {"tp": 0, "fp": 0, "fn": 0, "ious": []} for c in CLASSES}
    clip_agg: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"tp": 0, "fp": 0, "fn": 0, "ious": [], "frames": 0, "times": []}
    )

    for fr in gt_frames:
        preds, ms = pred_fn(fr)
        if ms is not None:
            times.append(ms)
        ftp, ffp, ffn, fious, fcls = match_frame(fr["gt_boxes"], preds, iou_thresh=0.5)
        tp += ftp
        fp += ffp
        fn += ffn
        ious.extend(fious)
        sc = fr["scenario_id"]
        clip_agg[sc]["tp"] += ftp
        clip_agg[sc]["fp"] += ffp
        clip_agg[sc]["fn"] += ffn
        clip_agg[sc]["ious"].extend(fious)
        clip_agg[sc]["frames"] += 1
        if ms is not None:
            clip_agg[sc]["times"].append(ms)
        for c in CLASSES:
            cls_agg[c]["tp"] += fcls[c]["tp"]
            cls_agg[c]["fp"] += fcls[c]["fp"]
            cls_agg[c]["fn"] += fcls[c]["fn"]
            cls_agg[c]["ious"].extend(fcls[c]["ious"])

    return {
        "config": name,
        "frames_evaluated": len(gt_frames),
        "avg_inference_ms": round(sum(times) / len(times), 1) if times else None,
        "overall": metrics_from_counts(tp, fp, fn, ious),
        "per_class": {
            c: metrics_from_counts(
                cls_agg[c]["tp"], cls_agg[c]["fp"], cls_agg[c]["fn"], cls_agg[c]["ious"]
            )
            for c in CLASSES
        },
        "per_clip": {
            sc: {
                "frames": v["frames"],
                "avg_inference_ms": round(sum(v["times"]) / len(v["times"]), 1)
                if v["times"]
                else None,
                **metrics_from_counts(v["tp"], v["fp"], v["fn"], v["ious"]),
            }
            for sc, v in sorted(clip_agg.items())
        },
    }


def main() -> None:
    raw_gt = json.loads(GT_JSON.read_text(encoding="utf-8"))
    gt_frames: list[dict[str, Any]] = []
    skipped = 0
    for fr in raw_gt["frames"]:
        if fr.get("boxes") is None:
            skipped += 1
            continue
        fid = fr["frame_id"]
        img_path = next(GT_DIR.rglob(f"{fid}.jpg"))
        im = cv2.imread(str(img_path))
        h, w = im.shape[:2]
        gt_boxes = [
            {"object_type": b["object_type"], "bbox_norm": clip_norm(b["bbox"], w, h)}
            for b in fr["boxes"]
        ]
        gt_frames.append(
            {
                "scenario_id": fr["scenario_id"],
                "frame_id": fid,
                "img_path": img_path,
                "width": w,
                "height": h,
                "gt_boxes": gt_boxes,
            }
        )

    coco = YOLO(str(MODELS_DIR / "yolo11n.pt"))
    visdrone = YOLO(str(MODELS_DIR / "visdrone-yolov8s.pt"))

    # Warmup one frame on each model (not counted in timings)
    dummy = cv2.imread(str(gt_frames[0]["img_path"]))
    coco.predict(dummy, imgsz=640, conf=0.25, verbose=False)
    visdrone.predict(dummy, imgsz=960, conf=0.25, verbose=False)

    # Load deployed capped JSONs for separate comparison
    deployed_map: dict[str, list[dict[str, Any]]] = {}
    for p in PREREC_DIR.glob("*.json"):
        d = json.loads(p.read_text(encoding="utf-8"))
        for f in d["frames"]:
            deployed_map[f["frame_id"]] = [
                {
                    "object_type": o["object_type"],
                    "confidence": o.get("confidence", 0.0) or 0.0,
                    "bbox_norm": o["bbox_norm"],
                }
                for o in f.get("observations", [])
                if o.get("bbox_norm")
            ]

    results = {
        "meta": {
            "annotated_frames": len(gt_frames),
            "skipped_unlabelled_frames": skipped,
            "total_gt_boxes": sum(len(f["gt_boxes"]) for f in gt_frames),
            "iou_threshold": 0.50,
            "matching": "class-aware greedy one-to-one (sorted by confidence desc)",
            "coordinates": "normalized [0..1] bbox_norm",
        },
        "evaluations": [
            evaluate_config(
                "baseline_coco_yolo11n_640_conf025_uncapped",
                gt_frames,
                lambda f: run_detector(coco, COCO_MAP, f["img_path"], 640, 0.25),
            ),
            evaluate_config(
                "baseline_coco_yolo11n_960_conf025_uncapped",
                gt_frames,
                lambda f: run_detector(coco, COCO_MAP, f["img_path"], 960, 0.25),
            ),
            evaluate_config(
                "optimized_hybrid_visdrone_v8s_coco11n_960_conf025_uncapped",
                gt_frames,
                lambda f: (
                    run_detector(coco, COCO_MAP, f["img_path"], 960, 0.25)
                    if f["scenario_id"] == "clip-warehouse"
                    else run_detector(visdrone, VISDRONE_MAP, f["img_path"], 960, 0.25)
                ),
            ),
            evaluate_config(
                "deployed_prerecorded_json_capped50_tracked",
                gt_frames,
                lambda f: (deployed_map.get(f["frame_id"], []), None),
            ),
        ],
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
