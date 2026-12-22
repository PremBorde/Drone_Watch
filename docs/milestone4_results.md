# Milestone 4 — Real Video Clip Results (Local OpenCV + YOLO11n + ByteTrack)

> All detections and timings below are **measured** from the 5 local clips in `Videos/` using `yolo11n.pt` on CPU. **No precision/recall numbers are fabricated**—precision, recall, F1, and IoU remain pending until a human completes the ground-truth template files under `backend/data/gt_frames/`.

## 1. Video Inspection Summary

| Clip | Size (MB) | Resolution | FPS | Duration (s) | Frames | Mean Cam Shift (320w px) | Camera Motion |
| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| `bicycle.mp4` | 47.19 | 3840×2160 | 23.98 | 15.85 | 380 | 14.24 | `moving` |
| `highway.mp4` | 3.38 | 1280×720 | 25.0 | 13.84 | 346 | 50.48 | `moving` |
| `parking_lot.mp4` | 129.81 | 3840×2160 | 59.94 | 22.46 | 1346 | 73.45 | `moving` |
| `traffic.mp4` | 12.41 | 1080×1920 | 60.0 | 18.18 | 1091 | 19.49 | `moving` |
| `warehouse.mp4` | 39.97 | 3840×2160 | 25.0 | 17.08 | 427 | 8.41 | `moving` |

## 2. Main Baseline Pass (1 fps, conf=0.35, ByteTrack ON, cap=90 frames)

| Clip | Scenario ID | Sampled Frames | Empty Frames | Detections | Unique Track IDs | Classes | Wall Time (s) | Proc. FPS |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |
| `bicycle.mp4` | `clip-bicycle` | 16 | 15 | 8 | 8 | car:8 | 11.64 | 1.37 |
| `highway.mp4` | `clip-highway` | 14 | 14 | 0 | 0 | none | 1.53 | 9.15 |
| `parking_lot.mp4` | `clip-parking-lot` | 23 | 5 | 57 | 21 | car:54, van:3 | 30.61 | 0.75 |
| `traffic.mp4` | `clip-traffic` | 19 | 19 | 0 | 0 | none | 6.89 | 2.76 |
| `warehouse.mp4` | `clip-warehouse` | 18 | 11 | 10 | 5 | person:7, truck:3 | 10.21 | 1.76 |

## 3. Experiment A — Confidence Threshold (0.25 vs 0.50, 1 fps, ByteTrack)

| Clip | Conf | Frames | Detections | Empty Frames | Unique Track IDs | Wall Time (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `bicycle.mp4` | 0.25 | 16 | 12 | 15 | 12 | 7.85 |
| `bicycle.mp4` | 0.5 | 16 | 3 | 15 | 3 | 7.87 |
| `highway.mp4` | 0.25 | 14 | 0 | 14 | 0 | 1.4 |
| `highway.mp4` | 0.5 | 14 | 0 | 14 | 0 | 1.63 |
| `parking_lot.mp4` | 0.25 | 23 | 90 | 4 | 34 | 26.95 |
| `parking_lot.mp4` | 0.5 | 23 | 29 | 8 | 13 | 27.5 |
| `traffic.mp4` | 0.25 | 19 | 0 | 19 | 0 | 6.12 |
| `traffic.mp4` | 0.5 | 19 | 0 | 19 | 0 | 6.13 |
| `warehouse.mp4` | 0.25 | 18 | 14 | 7 | 7 | 9.1 |
| `warehouse.mp4` | 0.5 | 18 | 6 | 13 | 3 | 10.4 |

## 4. Experiment B — Sampling Rate (1 fps vs 5 fps, conf=0.35, ByteTrack)

| Clip | Sample FPS | Frames | Detections | Unique Track IDs | Wall Time (s) | Proc. FPS |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `bicycle.mp4` | 1.0 | 16 | 8 | 8 | 7.75 | 2.06 |
| `bicycle.mp4` | 5.0 | 76 | 39 | 11 | 11.72 | 6.48 |
| `highway.mp4` | 1.0 | 14 | 0 | 0 | 1.54 | 9.09 |
| `highway.mp4` | 5.0 | 70 | 0 | 0 | 8.85 | 7.91 |
| `parking_lot.mp4` | 1.0 | 23 | 57 | 21 | 44.41 | 0.52 |
| `parking_lot.mp4` | 5.0 | 100 | 879 | 92 | 27.99 | 3.57 |
| `traffic.mp4` | 1.0 | 19 | 0 | 0 | 6.35 | 2.99 |
| `traffic.mp4` | 5.0 | 91 | 0 | 0 | 9.78 | 9.3 |
| `warehouse.mp4` | 1.0 | 18 | 10 | 5 | 10.71 | 1.68 |
| `warehouse.mp4` | 5.0 | 86 | 111 | 10 | 12.92 | 6.66 |

## 5. Experiment C — With ByteTrack vs Without ByteTrack (1 fps, conf=0.35)

| Clip | Tracker | Frames | Detections | Unique Track IDs | Wall Time (s) |
| --- | --- | ---: | ---: | ---: | ---: |
| `bicycle.mp4` | `bytetrack` | 16 | 8 | 8 | 7.57 |
| `bicycle.mp4` | `none` | 16 | 37 | 0 | 7.66 |
| `highway.mp4` | `bytetrack` | 14 | 0 | 0 | 1.42 |
| `highway.mp4` | `none` | 14 | 0 | 0 | 1.47 |
| `parking_lot.mp4` | `bytetrack` | 23 | 57 | 21 | 25.52 |
| `parking_lot.mp4` | `none` | 23 | 394 | 0 | 23.89 |
| `traffic.mp4` | `bytetrack` | 19 | 0 | 0 | 6.29 |
| `traffic.mp4` | `none` | 19 | 0 | 0 | 6.2 |
| `warehouse.mp4` | `bytetrack` | 18 | 10 | 5 | 8.3 |
| `warehouse.mp4` | `none` | 18 | 33 | 0 | 8.6 |

## 6. Ground-Truth Annotation Status (No Fabricated Metrics)

- Extracted **15 representative frames** (3 per clip) to `backend/data/gt_frames/<clip>/` (gitignored).
- Blank templates ready for manual human annotation:
  - Count CSV: `backend/data/gt_frames/ground_truth_template.csv`
  - Bounding-box IoU JSON: `backend/data/gt_frames/ground_truth_bbox_template.json`
- Run `backend/scripts/evaluate_detections.py --detections ... --gt-json ...` (or `--labels ...`) after filling human labels to compute real Precision, Recall, F1, and Mean IoU.

## 6b. Qualitative Visual Inspection Findings (Mid-Frames)

- **`highway.mp4` (`clip-highway-0006.jpg`, top-down nadir):** Clearly shows multiple cars, a pickup towing a trailer, and a bus — **yet COCO-pretrained `yolo11n.pt` detected 0 objects** even at `conf=0.25`. Textbook nadir/top-down aerial domain gap.
- **`traffic.mp4` (`clip-traffic-0009.jpg`, vertical high-altitude top-down):** Clearly shows dozens of cars, vans, and buses — **yet `yolo11n.pt` detected 0 objects** even at `conf=0.25`.
- **`bicycle.mp4` (`clip-bicycle-0007.jpg`, oblique aerial):** Shows many small cyclists/people plus a white pickup and cars on the road; `yolo11n.pt` caught only the larger vehicles (`8` dets with ByteTrack ON vs `37` OFF at `1 fps`) and missed the small cyclists.
- **`parking_lot.mp4` (`clip-parking-lot-0011.jpg`, oblique aerial):** Dense parked cars, motorcycles, and walking people; best performance of the 5 clips (`57` dets with ByteTrack ON, `394` OFF at `1 fps`; `879` dets at `5 fps`).
- **`warehouse.mp4` (`clip-warehouse-0008.jpg`, elevated indoor):** Two workers near shelving and a pallet jack; `yolo11n.pt` detected `7` `person` instances and `3` likely false-positive `truck` detections on the pallet/rack.
- **ByteTrack at `1 fps` finding:** On moving drone cameras, ByteTrack dropped many valid detections at `1 fps` (`bicycle`: `8` vs `37`; `parking_lot`: `57` vs `394`; `warehouse`: `10` vs `33`) because large inter-frame camera jumps break track association between sampled frames. Running ByteTrack at `5 fps` dramatically increased track continuity (`parking_lot`: `57` → `879` detections; `warehouse`: `10` → `111`).

## 7. Licensing & Deployment Blockers

- Raw clips in `Videos/` (`~233 MB` total) and `yolo11n.pt` weights are **excluded from Git and Docker**.
- **Action required before publishing video assets:** confirm licensing/redistribution rights for all 5 clips before committing or hosting even compressed previews publicly.
- Preprocessed detection JSONs in `backend/data/prerecorded/*.json` are tiny text files safe for Render's 512 MB free tier.
