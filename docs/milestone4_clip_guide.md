# Milestone 4 — Optional Real Video Clip Guide (OpenCV + YOLO + ByteTrack)

> **Status:** Local preprocessing & evaluation pipeline is built and unit-tested. No video clip is bundled in the repo yet, and **no precision/recall numbers have been fabricated**.

Because Render's free tier has a **512 MB RAM** limit, heavy computer-vision packages (`opencv-python-headless`, `ultralytics`, `lap`) stay **local-only** in `backend/requirements-cv.txt`. The deployed app replays the lightweight preprocessed detection JSON (`source: "prerecorded"`, `label_source: "detector"`).

## 1. Install local CV dependencies
```bash
cd backend
.venv\Scripts\python.exe -m pip install -r requirements-cv.txt
```

## 2. Extract frame-by-frame detections from a real clip
```bash
cd backend
.venv\Scripts\python.exe scripts\extract_clip_detections.py `
  --video path\to\your_clip.mp4 `
  --scenario-id clip-gate-demo `
  --name "Real Clip — Main Gate" `
  --zone main_gate `
  --sample-fps 1 `
  --model yolo11n.pt `
  --out data\prerecorded\clip-gate-demo.json `
  --label-template data\prerecorded\clip-gate-demo_labels.csv
```
- Every sampled frame is indexed, including empty frames (`observations: []`).
- No prewritten alerts are written—alerts come strictly from the deterministic `RuleEngine`.

## 3. Hand-label & compute real precision/recall
1. Open `backend/data/prerecorded/clip-gate-demo_labels.csv`.
2. Fill in `expected_count` (`0`, `1`, `2`, …) for the frames you manually inspect.
3. Run the evaluator:
```bash
cd backend
.venv\Scripts\python.exe scripts\evaluate_detections.py `
  --detections data\prerecorded\clip-gate-demo.json `
  --labels data\prerecorded\clip-gate-demo_labels.csv `
  --out-md ..\docs\clip_evaluation.md
```

## 4. Replay in the deployed app
- Either click **+ Add Scenario** in the live dashboard and paste the contents of `clip-gate-demo.json`, **or**
- Commit `backend/data/prerecorded/clip-gate-demo.json` and push—`backend/app/main.py` automatically loads any `*.json` file in `backend/data/prerecorded/` on startup.
