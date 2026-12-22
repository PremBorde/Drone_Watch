"""Compute real precision, recall, and F1 on hand-labelled clip frames (Milestone 4).

Compares detector output counts in a DroneWatch `ScenarioInput` JSON against a
hand-labelled ground-truth CSV (`frame_id,object_type,expected_count`).
Never invents or estimates metrics—rows with blank expected_count are skipped
and reported explicitly.
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path
from typing import Any


def compute_precision_recall(
    detections_json: dict[str, Any],
    labels_rows: list[dict[str, str]],
) -> dict[str, Any]:
    """Calculate TP, FP, FN, precision, recall, and F1 overall and per class."""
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

    def _metrics(tp: int, fp: int, fn: int) -> dict[str, Any]:
        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (
            2 * precision * recall / (precision + recall)
            if (precision + recall) > 0
            else 0.0
        )
        return {
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
        }

    total_tp = sum(c["tp"] for c in per_class.values())
    total_fp = sum(c["fp"] for c in per_class.values())
    total_fn = sum(c["fn"] for c in per_class.values())

    return {
        "scenario_id": detections_json.get("scenario_id"),
        "labelled_rows_used": labelled_rows_used,
        "skipped_blank_rows": skipped_blank,
        "overall": _metrics(total_tp, total_fp, total_fn),
        "per_class": {
            cls: _metrics(c["tp"], c["fp"], c["fn"]) for cls, c in sorted(per_class.items())
        },
    }


def render_markdown_report(result: dict[str, Any]) -> str:
    """Format real evaluation metrics as a Markdown table."""
    ov = result["overall"]
    lines = [
        "# Real Clip Detection Evaluation (Prerecorded, Hand-Labelled)",
        "",
        f"- **Scenario ID:** `{result['scenario_id']}`",
        f"- **Labelled rows evaluated:** {result['labelled_rows_used']}",
        f"- **Skipped blank rows:** {result['skipped_blank_rows']}",
        "",
        "| Class | TP | FP | FN | Precision | Recall | F1 |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        f"| **Overall** | {ov['tp']} | {ov['fp']} | {ov['fn']} | "
        f"{ov['precision']:.4f} | {ov['recall']:.4f} | {ov['f1']:.4f} |",
    ]
    for cls, m in result["per_class"].items():
        lines.append(
            f"| `{cls}` | {m['tp']} | {m['fp']} | {m['fn']} | "
            f"{m['precision']:.4f} | {m['recall']:.4f} | {m['f1']:.4f} |"
        )
    lines.append("")
    return "\n".join(lines)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Evaluate prerecorded YOLO+ByteTrack detections against hand-labelled CSV."
    )
    parser.add_argument("--detections", type=Path, required=True, help="Preprocessed JSON path")
    parser.add_argument("--labels", type=Path, required=True, help="Hand-labelled CSV path")
    parser.add_argument("--out-md", type=Path, default=None, help="Optional Markdown report path")
    args = parser.parse_args()

    detections_json = json.loads(args.detections.read_text(encoding="utf-8"))
    with args.labels.open("r", encoding="utf-8") as f:
        labels_rows = list(csv.DictReader(f))

    result = compute_precision_recall(detections_json, labels_rows)
    report = render_markdown_report(result)
    print(report)
    if args.out_md is not None:
        args.out_md.parent.mkdir(parents=True, exist_ok=True)
        args.out_md.write_text(report, encoding="utf-8")
        print(f"Wrote {args.out_md}")


if __name__ == "__main__":
    main()
