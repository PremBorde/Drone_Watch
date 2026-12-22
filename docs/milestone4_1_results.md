# Milestone 4.1 — CV Accuracy Optimization Experiments

> All numbers below are **measured** on the exact same **15 representative frames** (3 per clip from `Videos/`). **No precision, recall, F1, or IoU metrics are fabricated**—higher detection counts are NOT treated as proof of better accuracy until validated against human ground-truth annotations.

## 1. Camera-Motion Compensation Verification

- **Test image:** `backend\data\gt_frames\parking_lot\clip-parking-lot-0000.jpg`
- **Injected shift:** `[24.0, -12.0]` px (320×180 grayscale)
- **Recovered shift (`cv2.phaseCorrelate`):** `[23.973, -11.997]` px (response=0.732)
- **Recovery error:** `0.0274` px
- **Residual stationary displacement after compensation:** `0.0274` px
- **Check passed (`error < 1.0 px`):** **`True`**

## 2. Phase 1 — COCO `yolo11n.pt` (No Tracker, 15 Frames)

| `imgsz` | `conf` | Total Dets | `bicycle` | `highway` | `parking_lot` | `traffic` | `warehouse` | ms/frame |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 640 | 0.15 | 158 | 24 | 0 | 126 | 0 | 8 | 263.3 |
| 640 | 0.25 | 77 | 15 | 0 | 55 | 0 | 7 | 41.3 |
| 640 | 0.35 | 49 | 9 | 0 | 36 | 0 | 4 | 52.7 |
| 960 | 0.15 | 310 | 29 | 2 | 270 | 0 | 9 | 72.0 |
| 960 | 0.25 | 194 | 20 | 1 | 166 | 0 | 7 | 66.0 |
| 960 | 0.35 | 138 | 13 | 0 | 119 | 0 | 6 | 65.3 |
| 1280 | 0.15 | 462 | 41 | 0 | 407 | 0 | 14 | 124.0 |
| 1280 | 0.25 | 353 | 33 | 0 | 309 | 0 | 11 | 119.3 |
| 1280 | 0.35 | 261 | 21 | 0 | 232 | 0 | 8 | 137.3 |

## 3. Phase 2 — Pretrained VisDrone Checkpoints (No Tracker, 15 Frames)

| Model | `imgsz` | `conf` | Total Dets | `bicycle` | `highway` | `parking_lot` | `traffic` | `warehouse` | ms/frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `visdrone-yolo11n` | 640 | 0.15 | 1075 | 41 | 30 | 627 | 366 | 11 | 42.0 |
| `visdrone-yolo11n` | 640 | 0.25 | 868 | 27 | 26 | 493 | 315 | 7 | 40.0 |
| `visdrone-yolo11n` | 640 | 0.35 | 725 | 21 | 25 | 424 | 249 | 6 | 45.3 |
| `visdrone-yolo11n` | 960 | 0.15 | 1271 | 68 | 28 | 745 | 419 | 11 | 68.7 |
| `visdrone-yolo11n` | 960 | 0.25 | 1049 | 46 | 26 | 595 | 372 | 10 | 66.7 |
| `visdrone-yolo11n` | 960 | 0.35 | 894 | 40 | 22 | 503 | 322 | 7 | 68.7 |
| `visdrone-yolo11n` | 1280 | 0.15 | 1314 | 76 | 27 | 799 | 396 | 16 | 131.3 |
| `visdrone-yolo11n` | 1280 | 0.25 | 1127 | 56 | 25 | 666 | 367 | 13 | 162.0 |
| `visdrone-yolo11n` | 1280 | 0.35 | 1000 | 47 | 24 | 580 | 338 | 11 | 116.7 |
| `visdrone-yolov8s` | 640 | 0.15 | 1071 | 57 | 27 | 639 | 343 | 5 | 92.0 |
| `visdrone-yolov8s` | 640 | 0.25 | 899 | 43 | 26 | 533 | 293 | 4 | 83.3 |
| `visdrone-yolov8s` | 640 | 0.35 | 780 | 32 | 22 | 464 | 258 | 4 | 84.0 |
| `visdrone-yolov8s` | 960 | 0.15 | 1262 | 94 | 26 | 760 | 374 | 8 | 174.0 |
| `visdrone-yolov8s` | 960 | 0.25 | 1104 | 71 | 25 | 649 | 353 | 6 | 174.7 |
| `visdrone-yolov8s` | 960 | 0.35 | 992 | 55 | 25 | 582 | 325 | 5 | 170.0 |
| `visdrone-yolov8s` | 1280 | 0.15 | 1352 | 109 | 23 | 846 | 366 | 8 | 308.7 |
| `visdrone-yolov8s` | 1280 | 0.25 | 1196 | 81 | 22 | 731 | 356 | 6 | 300.7 |
| `visdrone-yolov8s` | 1280 | 0.35 | 1080 | 63 | 20 | 657 | 336 | 4 | 303.3 |

## 4. Phase 2b — Tiled / SAHI-Style Inference (5 Mid-Frames, 640px Tiles, 20% Overlap, `conf=0.25`)

| Model | Total Dets (5 mid) | `bicycle` | `highway` | `parking_lot` | `traffic` | `warehouse` | ms/frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `coco-yolo11n` | 61 | 7 | 0 | 51 | 0 | 3 | 206.0 |
| `visdrone-yolo11n` | 299 | 18 | 10 | 132 | 134 | 5 | 188.0 |
| `visdrone-yolov8s` | 308 | 29 | 9 | 142 | 126 | 2 | 512.0 |

## 5. Licensing Notes

- **Ultralytics YOLO11 / YOLOv8:** AGPL-3.0 (commercial closed-source use requires Enterprise license).
- **VisDrone-trained checkpoints (`dronefreak/visdrone-yolo11n`, `dronefreak/visdrone-yolov8s`):** Trained on VisDrone (CC BY-NC-SA 3.0 — **non-commercial research/assignment use only**). Documented as a limitation for production deployment.
- Model weights (`*.pt`) and raw clips remain excluded from Git and Docker.

## 6. ByteTrack Default vs Tuned Aerial Config (5 FPS, `imgsz=960`, `conf=0.25`, 30 frames)

| Clip | Tracker | Detections | Unique Track IDs | Avg Track Length (frames) | Wall Time (s) |
| --- | --- | ---: | ---: | ---: | ---: |
| `bicycle.mp4` | `default` | 324 | 50 | 6.48 | 12.36 |
| `bicycle.mp4` | `tuned_aerial` | 225 | 54 | 4.17 | 9.69 |
| `parking_lot.mp4` | `default` | 4236 | 379 | 11.18 | 13.83 |
| `parking_lot.mp4` | `tuned_aerial` | 3962 | 431 | 9.19 | 13.96 |

> **Honest tuning takeaway:** Default Ultralytics `bytetrack.yaml` **outperformed** our `bytetrack_aerial.yaml` (`match_thresh: 0.75`) on both clips—yielding longer average tracks (`6.48f` vs `4.17f` on `bicycle`, `11.18f` vs `9.19f` on `parking_lot`) and fewer fragmented track IDs. Recommended configuration uses default `bytetrack.yaml` at `5 FPS`.

## 7. Selected Final Configuration & Regenerated Prerecorded Clips (5 FPS, `imgsz=960`, `conf=0.25`, cap=60 frames)

> Selection based on **visual inspection + measured speed/tracking**, NOT blind detection count: `visdrone-yolov8s.pt` clearly excelled on all 4 outdoor aerial clips (including turning `highway` and `traffic` from `0` detections to accurate vehicle boxes and removing the rooftop AC false positive on `bicycle`), while `coco-yolo11n.pt` was retained for indoor close-up `warehouse.mp4` because VisDrone missed both overhead workers and falsely boxed a shelving rack.

| Clip | Model | Frames | Empty | Total Dets | Unique Tracks | Avg Track Len (f) | Classes | Wall Time (s) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| `bicycle.mp4` | `visdrone-yolov8s` | 60 | 18 | 241 | 58 | 4.16 | bicycle:4, car:191, motorcycle:1, person:27, truck:4, van:14 | 19.71 |
| `highway.mp4` | `visdrone-yolov8s` | 60 | 0 | 200 | 21 | 9.52 | car:135, truck:42, van:23 | 11.72 |
| `parking_lot.mp4` | `visdrone-yolov8s` | 60 | 0 | 6137 | 615 | 9.98 | car:5223, motorcycle:36, person:848, truck:8, van:22 | 27.88 |
| `traffic.mp4` | `visdrone-yolov8s` | 60 | 0 | 3468 | 194 | 17.88 | car:2580, motorcycle:13, person:31, truck:43, van:801 | 16.64 |
| `warehouse.mp4` | `coco-yolo11n` | 60 | 3 | 143 | 12 | 11.92 | person:109, truck:34 | 11.25 |

## 8. Ground-Truth Annotation Workflow (No Fabricated Metrics)

1. Open `backend/data/gt_frames/annotate.html` directly in Chrome (self-contained offline tool with all 15 frames).
2. Draw bounding boxes using the consistent class buttons (`person`, `car`, `truck`, `van`, `motorcycle`, `bicycle`).
3. Click **Export ground_truth_bbox.json**.
4. Run IoU-based evaluation against any model JSON:
```bash
cd backend
.venv\Scripts\python.exe scripts\evaluate_detections.py --detections data\prerecorded\clip-parking-lot.json --gt-json data\gt_frames\ground_truth_bbox.json --iou-threshold 0.5
```

## 9. Remaining Limitations

- **Human GT metrics pending:** Exact Precision, Recall, F1, and Mean IoU remain uncomputed until you annotate the 15 frames in `annotate.html`.
- **VisDrone licensing:** `dronefreak/visdrone-yolov8s` is non-commercial (VisDrone CC BY-NC-SA 3.0 + Ultralytics AGPL-3.0). Suitable for this prototype/assignment; commercial use requires commercial-licensed weights.
- **Raw clip licensing & Render video playback:** Confirm redistribution rights for the 5 clips before hosting compressed video previews publicly.
- **Domain split:** No single lightweight checkpoint excelled across both outdoor aerial nadir clips and indoor close-up warehouse clips; production should route by camera profile (aerial vs indoor fixed camera).
