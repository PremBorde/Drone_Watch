# DroneWatch AI — Quantitative Computer Vision Evaluation Results

> **Evaluation status:** Completed on **`9 / 15`** manually annotated human ground-truth frames (`90` GT bounding boxes). The remaining `6 / 15` dense aerial frames (`clip-parking-lot`, `clip-traffic`) were left unlabelled (`boxes: null`) and **cleanly excluded**. No model predictions were used as ground truth, and no metrics are fabricated.

---

## 1. Evaluation Methodology & Reproducibility

- **Ground truth:** Manual bounding boxes exported by the user from `backend/data/gt_frames/annotate.html` into `backend/data/gt_frames/ground_truth_bbox.json` (gitignored).
- **Evaluated frames (`9`):**
  - `clip-bicycle`: `0000`, `0007`, `0014` (`960×540`, `64` GT boxes)
  - `clip-highway`: `0000`, `0006`, `0012` (`960×540`, `20` GT boxes)
  - `clip-warehouse`: `0000`, `0008`, `0016` (`960×540`, `6` GT boxes)
  - Excluded (`null`): `clip-parking-lot` (`0000`, `0011`, `0021`), `clip-traffic` (`0000`, `0009`, `0017`)
- **Coordinates:** Normalized `[x1/W, y1/H, x2/W, y2/H]` clamped to `[0, 1]`.
- **Matching:** Class-aware greedy one-to-one matching (predictions sorted by confidence descending), **`IoU ≥ 0.50`**.
- **Classes:** `person`, `car`, `truck`, `van`, `motorcycle`, `bicycle`.
  - COCO mapping: `bus → van`.
  - VisDrone mapping: `pedestrian/people → person`, `bus → van`, `motor/tricycle → motorcycle`.
- **Prediction cap:** Uncapped (`max_det=300`) for all detector comparisons; deployed capped (`50 obs/frame`) tracked JSONs reported separately.
- **Zero-denominator handling:** Reported explicitly as `N/A` (`null` in JSON).
- **Reproducible command:**
  ```bash
  backend\.venv\Scripts\python.exe backend\scripts\run_cv_eval.py
  ```

---

## 2. Overall Results Comparison (9 Frames, 90 GT Boxes)

| Configuration | Res / Conf | Preds | TP | FP | FN | Precision | Recall | F1 | Mean IoU | Avg ms/frame |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Baseline (orig):** COCO `yolo11n` (uncapped) | `640` / `0.25` | 22 | 6 | 16 | 84 | `27.27%` | `6.67%` | `10.71%` | `0.6439` | `38.4 ms` |
| **Baseline (controlled):** COCO `yolo11n` (uncapped) | `960` / `0.25` | 28 | 9 | 19 | 81 | `32.14%` | `10.00%` | `15.25%` | `0.6353` | `66.5 ms` |
| **Optimized Hybrid:** `visdrone-yolov8s` (outdoor) + `coco-yolo11n` (warehouse), uncapped | `960` / `0.25` | 104 | 22 | 82 | 68 | `21.15%` | `24.44%` | `22.68%` | `0.6492` | `147.7 ms` |
| *Deployed JSON (separate):* tracked + capped 50/frame | `960` / `0.25` | 77 | 8 | 69 | 82 | `10.39%` | `8.89%` | `9.58%` | `0.5903` | — |

### Absolute Percentage-Point Changes (Optimized Hybrid vs. Baselines)

| Comparison | Δ Precision | Δ Recall | Δ F1 |
| --- | ---: | ---: | ---: |
| **Controlled (`@960`, isolates model choice)** | **`-10.99 pp`** | **`+14.44 pp`** | **`+7.43 pp`** |
| **vs. Original Baseline (`@640`)** | **`-6.12 pp`** | **`+17.77 pp`** | **`+11.97 pp`** |

---

## 3. Per-Clip Results (Controlled `@960, conf=0.25`, Uncapped)

| Clip | GT Boxes | Model | TP | FP | FN | Precision | Recall | F1 | Mean IoU | Avg ms/frame |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `clip-bicycle` (3f) | 64 | Baseline `yolo11n` | 4 | 16 | 60 | `20.00%` | `6.25%` | `9.52%` | `0.6050` | `71.5 ms` |
| `clip-bicycle` (3f) | 64 | Optimized `visdrone-yolov8s` | 8 | 64 | 56 | `11.11%` | `12.50%` | `11.76%` | `0.6309` | `169.2 ms` |
| `clip-highway` (3f) | 20 | Baseline `yolo11n` | 1 | 0 | 19 | `100.00%` | `5.00%` | `9.52%` | `0.7128` | `63.1 ms` |
| `clip-highway` (3f) | 20 | Optimized `visdrone-yolov8s` | 10 | 15 | 10 | `40.00%` | `50.00%` | **`44.44%`** | `0.6650` | `177.7 ms` |
| `clip-warehouse` (3f) | 6 | `coco-yolo11n` (same in both) | 4 | 3 | 2 | `57.14%` | `66.67%` | **`61.54%`** | `0.6464` | `64.7 / 96.2 ms` |

---

## 4. Per-Class Results (Controlled `@960, conf=0.25`, Uncapped)

| Class | GT Count | Baseline P / R / F1 | Optimized P / R / F1 | Δ F1 | Key Observation |
| --- | ---: | --- | --- | ---: | --- |
| **`car`** | 32 | `26.32%` / `15.62%` / `19.61%` | **`44.74%` / `53.12%` / `48.57%`** | **`+28.96 pp`** | Biggest real improvement (aerial vehicles) |
| **`person`** | 6 | `50.00%` / `66.67%` / `57.14%` | `8.33%` / `66.67%` / `14.81%` | `-42.33 pp` | **40 FPs** from `visdrone-yolov8s` detecting cyclists as `person` while GT labelled cyclists as `bicycle` |
| **`bicycle`** | 48 | `N/A` / `0.00%` / `N/A` | `20.00%` / `2.08%` / `3.77%` | — | Very small top-down bikes; riders triggered `person` instead of `bicycle` |
| **`van`** | 3 | `N/A` / `0.00%` / `N/A` | `0.00%` / `0.00%` / `N/A` | — | Predicted boxes likely classified as `car`/`truck` or `< 0.50` IoU |
| **`truck`** | 1 | `0.00%` / `0.00%` / `N/A` | `0.00%` / `0.00%` / `N/A` | — | Single GT sample; not statistically meaningful |
| **`motorcycle`** | 0 | `N/A` / `N/A` / `N/A` | `0.00%` / `N/A` / `N/A` | — | 3 FPs on `clip-bicycle` (VisDrone `motor`/`tricycle` vs `bicycle`) |

---

## 5. Honest Analysis & Key Findings

1. **Detection count ≠ accuracy:** Optimized Hybrid produced **3.7× more predictions** (`104` vs `28`), raising Recall (`+14.44 pp`) and F1 (`+7.43 pp`), **while dropping overall Precision (`-10.99 pp`)**.
2. **Where VisDrone genuinely won:** On **`clip-highway`** (`+34.92 pp` F1: `9.52% → 44.44%`, Recall `5% → 50%`) and the **`car`** class overall (`+28.96 pp` F1: `19.61% → 48.57%`, **both** Precision and Recall jumped substantially!).
3. **Why overall Precision fell (label-taxonomy mismatch):** In `clip-bicycle`, the human annotator boxed riders as `bicycle` (48 boxes, `0` `person` boxes), whereas VisDrone `yolov8s` fired **`pedestrian`/`people` (`person`)** on top of those riders — creating `40+` class-mismatch false positives! A cyclist-aware annotation guideline (boxing rider and bike separately, or merging `rider`/`bicycle` explicitly) would isolate detector error from taxonomy mismatch.
4. **Why deployed tracked JSON scored lower (`F1 = 9.58%` vs `22.68%`):** The deployed `backend/data/prerecorded/*.json` files were produced with `bytetrack_aerial.yaml` at 5 FPS. Track confirmation lag and moving-camera box shift caused `clip-highway` to drop from `10` raw TPs → `0` tracked TPs at `IoU ≥ 0.50`! This confirms our earlier M4.1 finding that raw detections and tracker tuning should be evaluated independently.
5. **Latency trade-off:** Switching `yolo11n@640` → `visdrone-yolov8s@960` raised CPU inference time from `38.4 ms/frame` → `147.7 ms/frame` (`3.8×` slower).

## 6. Limitations

- **Small sample size:** `9` evaluated frames (`90` GT boxes across `3` clips). Results are directional engineering evidence, not production SLA benchmarks.
- **Dense aerial clips excluded:** `clip-parking-lot` and `clip-traffic` (`6` frames) were skipped rather than half-labelled.
- **Single-annotator labels:** No inter-annotator agreement measured; cyclist vs. pedestrian boundary affected `clip-bicycle` sharply.
- **No model tuning on GT frames:** Thresholds (`conf=0.25`, `imgsz=960`) were fixed before annotation.
