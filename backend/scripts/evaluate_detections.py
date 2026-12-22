"""Evaluate prerecorded YOLO+ByteTrack detections (count-based and IoU bbox matching).

Supports two ground-truth formats (never invents labels or uses model predictions as GT):
1. Count CSV: `frame_id,object_type,expected_count`
2. Bounding-box JSON:
   {
     "scenario_id": "...",
     "frames": [
       {"frame_id": "...", "boxes": [{"object_type": "person", "bbox": [x1, y1, x2, y2]}]}
     ]
   }
Rows/frames without human labels are skipped and reported explicitly.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
from typing import Any


def compute_iou(box_a: list[float], box_b: list[float]) -> float:
    """Compute Intersection-over-Union (IoU) for two [x1, y1, x2, y2] boxes."""
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b

    inter_x1 = max(ax1, bx1)
    inter_y1 = max(ay1, by1)
    inter_x2 = min(ax2, bx2)
    inter_y2 = min(ay2, by2)

    inter_w = max(0.0, inter_x2 - inter_x1)
    inter_h = max(0.0, inter_y2 - inter_y1)
    inter_area = inter_w * inter_h

    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter_area
    if union <= 0.0:
        return 0.0
    return inter_area / union


def _metrics(tp: int, fp: int, fn: int, ious: list[float] | None = None) -> dict[str, Any]:
    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0
    out: dict[str, Any] = {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
    }
    if ious is not None:
        out["mean_iou"] = round(sum(ious) / len(ious), 4) if ious else 0.0
    return out


def compute_precision_recall(
    detections_json: dict[str, Any],
    labels_rows: list[dict[str, str]],
) -> dict[str, Any]:
    """Count-based TP, FP, FN, precision, recall, and F1 overall and per class."""
    predicted_counts: dict[tuple[str, str], int] = defaultdict(int)
    for fr in detections_json.get("frames", []):
        fid = fr["frame_id"]
        for obs in fr.get("observations", []):
            predicted_counts[(fid, obs["object_type"].strip().lower())] += 1

    per_class: dict[str, dict[str, int]] = defaultdict(lambda: {"tp": 0, "fp": 0, "fn": 0})
    labelled_rows_used = 0
    skipped_blank = 0

    for row in labels_rows:
        raw_expected = (row.get("expected_count") or "").strip()
        if raw_expected == "":
            skipped_blank += 1
            continue
        expected = int(raw_expected)
        fid = row["frame_id"].strip()
        obj_type = row["object_type"].strip().lower()
        predicted = predicted_counts.get((fid, obj_type), 0)

        tp = min(predicted, expected)
        fp = max(0, predicted - expected)
        fn = max(0, expected - predicted)

        per_class[obj_type]["tp"] += tp
        per_class[obj_type]["fp"] += fp
        per_class[obj_type]["fn"] += fn
        labelled_rows_used += 1

    total_tp = sum(c["tp"] for c in per_class.values())
    total_fp = sum(c["fp"] for c in per_class.values())
    total_fn = sum(c["fn"] for c in per_class.values())

    return {
        "mode": "count",
        "scenario_id": detections_json.get("scenario_id"),
        "labelled_rows_used": labelled_rows_used,
        "skipped_blank_rows": skipped_blank,
        "overall": _metrics(total_tp, total_fp, total_fn),
        "per_class": {
            cls: _metrics(c["tp"], c["fp"], c["fn"]) for cls, c in sorted(per_class.items())
        },
    }


def compute_iou_precision_recall(
    detections_json: dict[str, Any],
    gt_json: dict[str, Any],
    iou_threshold: float = 0.5,
) -> dict[str, Any]:
    """IoU-based greedy matching per frame and per class (requires human bbox GT)."""
    pred_by_frame: dict[str, dict[str, list[tuple[list[float], float]]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for fr in detections_json.get("frames", []):
        fid = fr["frame_id"]
        for obs in fr.get("observations", []):
            bbox = obs.get("bbox")
            if not bbox or len(bbox) != 4:
                continue
            conf = float(obs.get("confidence") or 0.0)
            obj_type = obs["object_type"].strip().lower()
            pred_by_frame[fid][obj_type].append(([float(v) for v in bbox], conf))

    per_class: dict[str, dict[str, Any]] = defaultdict(
        lambda: {"tp": 0, "fp": 0, "fn": 0, "ious": []}
    )
    labelled_frames = 0
    skipped_unlabelled = 0

    for gt_fr in gt_json.get("frames", []):
        boxes = gt_fr.get("boxes")
        if boxes is None:
            skipped_unlabelled += 1
            continue
        fid = gt_fr["frame_id"]
        labelled_frames += 1

        gt_by_cls: dict[str, list[list[float]]] = defaultdict(list)
        for b in boxes:
            cls = b["object_type"].strip().lower()
            gt_by_cls[cls].append([float(v) for v in b["bbox"]])

        all_classes = set(gt_by_cls.keys()) | set(pred_by_frame.get(fid, {}).keys())
        for cls in all_classes:
            gt_list = gt_by_cls.get(cls, [])
            preds = sorted(
                pred_by_frame.get(fid, {}).get(cls, []),
                key=lambda item: item[1],
                reverse=True,
            )
            matched_gt: set[int] = set()
            for p_box, _conf in preds:
                best_idx = -1
                best_iou = 0.0
                for idx, g_box in enumerate(gt_list):
                    if idx in matched_gt:
                        continue
                    score = compute_iou(p_box, g_box)
                    if score > best_iou:
                        best_iou = score
                        best_idx = idx
                if best_idx >= 0 and best_iou >= iou_threshold:
                    matched_gt.add(best_idx)
                    per_class[cls]["tp"] += 1
                    per_class[cls]["ious"].append(best_iou)
                else:
                    per_class[cls]["fp"] += 1
            unmatched_fn = len(gt_list) - len(matched_gt)
            per_class[cls]["fn"] += unmatched_fn

    total_tp = sum(c["tp"] for c in per_class.values())
    total_fp = sum(c["fp"] for c in per_class.values())
    total_fn = sum(c["fn"] for c in per_class.values())
    all_ious = [v for c in per_class.values() for v in c["ious"]]

    return {
        "mode": f"iou@{iou_threshold}",
        "scenario_id": detections_json.get("scenario_id"),
        "iou_threshold": iou_threshold,
        "labelled_frames": labelled_frames,
        "skipped_unlabelled_frames": skipped_unlabelled,
        "overall": _metrics(total_tp, total_fp, total_fn, ious=all_ious),
        "per_class": {
            cls: _metrics(c["tp"], c["fp"], c["fn"], ious=c["ious"])
            for cls, c in sorted(per_class.items())
        },
    }


def render_markdown_report(result: dict[str, Any]) -> str:
    """Format real evaluation metrics as a Markdown table."""
    ov = result["overall"]
    mode = result.get("mode", "count")
    has_iou = "mean_iou" in ov
    lines = [
        "# Real Clip Detection Evaluation (Prerecorded, Hand-Labelled)",
        "",
        f"- **Scenario ID:** `{result['scenario_id']}`",
        f"- **Evaluation mode:** `{mode}`",
    ]
    if "labelled_rows_used" in result:
        lines.append(f"- **Labelled rows evaluated:** {result['labelled_rows_used']}")
        lines.append(f"- **Skipped blank rows:** {result['skipped_blank_rows']}")
    if "labelled_frames" in result:
        lines.append(f"- **Labelled frames evaluated:** {result['labelled_frames']}")
        lines.append(f"- **Skipped unlabelled frames:** {result['skipped_unlabelled_frames']}")

    lines.append("")
    if has_iou:
        lines.append("| Class | TP | FP | FN | Precision | Recall | F1 | Mean IoU |")
        lines.append("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |")
        lines.append(
            f"| **Overall** | {ov['tp']} | {ov['fp']} | {ov['fn']} | "
            f"{ov['precision']:.4f} | {ov['recall']:.4f} | {ov['f1']:.4f} | {ov['mean_iou']:.4f} |"
        )
        for cls, m in result["per_class"].items():
            lines.append(
                f"| `{cls}` | {m['tp']} | {m['fp']} | {m['fn']} | "
                f"{m['precision']:.4f} | {m['recall']:.4f} | {m['f1']:.4f} | {m['mean_iou']:.4f} |"
            )
    else:
        lines.append("| Class | TP | FP | FN | Precision | Recall | F1 |")
        lines.append("| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
        lines.append(
            f"| **Overall** | {ov['tp']} | {ov['fp']} | {ov['fn']} | "
            f"{ov['precision']:.4f} | {ov['recall']:.4f} | {ov['f1']:.4f} |"
        )
        for cls, m in result["per_class"].items():
            lines.append(
                f"| `{cls}` | {m['tp']} | {m['fp']} | {m['fn']} | "
                f"{m['precision']:.4f} | {m['recall']:.4f} | {m['f1']:.4f} |"
            )
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Evaluate prerecorded YOLO+ByteTrack detections against human ground truth."
    )
    parser.add_argument("--detections", type=Path, required=True, help="Preprocessed JSON path")
    parser.add_argument("--labels", type=Path, default=None, help="Hand-labelled CSV path")
    parser.add_argument("--gt-json", type=Path, default=None, help="Hand-labelled bbox JSON path")
    parser.add_argument("--iou-threshold", type=float, default=0.5, help="IoU matching threshold")
    parser.add_argument("--out-md", type=Path, default=None, help="Optional Markdown report path")
    args = parser.parse_args()

    detections_json = json.loads(args.detections.read_text(encoding="utf-8"))
    if args.gt_json is not None:
        gt_json = json.loads(args.gt_json.read_text(encoding="utf-8"))
        result = compute_iou_precision_recall(
            detections_json, gt_json, iou_threshold=args.iou_threshold
        )
    elif args.labels is not None:
        with args.labels.open("r", encoding="utf-8") as f:
            labels_rows = list(csv.DictReader(f))
        result = compute_precision_recall(detections_json, labels_rows)
    else:
        raise SystemExit("Provide either --labels <csv> or --gt-json <json>.")

    report = render_markdown_report(result)
    print(report)
    if args.out_md is not None:
        args.out_md.parent.mkdir(parents=True, exist_ok=True)
        args.out_md.write_text(report, encoding="utf-8")
        print(f"Wrote {args.out_md}")


if __name__ == "__main__":
    main()
