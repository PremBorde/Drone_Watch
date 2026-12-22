# DroneWatch AI — Report Draft

> Living report updated at every milestone. All results will be labeled as **simulated**, **prerecorded**, or **live** as appropriate.

## 1. Approach
*To be finalized in Milestone 6. Notes so far:*
- Built incrementally by milestone with tests, checks, and deployment from Milestone 1.
- One modular app (React + Vite + Tailwind frontend served by FastAPI, SQLite storage) to minimize complexity and keep every component explainable in an interview.
- Deterministic rule engine for all alerts; AI (added in Milestone 5) is strictly read-only for Q&A and summaries.

## 2. Architecture
See [spec_and_architecture.md](spec_and_architecture.md) for the short feature spec and pipeline diagram (`ingestion` → `detection` → `events` → `rules` → `storage` → `api` → React UI, plus optional `agent`).

## 3. Assumptions
- Fixed single property monitored by a docked drone.
- Timezone-aware timestamps throughout; default display timezone is `Asia/Kolkata`.
- Render free-tier hosting has ephemeral storage (no persistent disk), so SQLite is initialized on startup for the prototype.
- No login, queues, microservices, or vector DB in this prototype.

## 4. Tool Choices
- **Backend:** FastAPI + Uvicorn + Pydantic v2 on Python 3.11, Pytest, Ruff.
- **Frontend:** React + Vite + Tailwind CSS v4 + ESLint on Node 22.
- **Database:** SQLite with parameterized queries.
- **Deployment:** Single multi-stage Docker image deployed to Render free tier (`render.yaml`).

## 5. Testing
- **Milestone 1 (verified 2026-12-22):**
  - `ruff check .` — All checks passed.
  - `pytest` — `1 passed, 1 warning in 2.14s` (after adding `tzdata==2026.6` for `Asia/Kolkata` on Windows).
  - `npm run lint` — passed with 0 errors.
  - `npm run build` — succeeded (`vite v8.4.5`, 279 ms).
  - Local Uvicorn smoke test serving built `frontend/dist` — `GET /api/health` returned 200 JSON (`timezone: Asia/Kolkata`, `+05:30`), `GET /` returned 200 with SPA `id="root"`.
  - **Deployed & verified live:** `https://drone-watch-t61j.onrender.com/` (`GET /api/health` HTTP 200, `environment: production`, `ai_configured: false`; `GET /` HTTP 200).
- **Milestone 2 (verified 2026-12-22):**
  - `ruff check .` — All checks passed.
  - `pytest` — `8 passed, 1 warning in 12.06s` (59/60/61 s boundaries, midnight IST case + 90 s replay, >3 s gap split, blocked exit vs pass-through, two truck visits + uncertainty note, empty & multi-object frames, re-import idempotency, missing telemetry, combined search, no results, malformed/prewritten-alert 422 rejection, AI-unavailable fallback).
- **Milestone 3 (verified 2026-12-22):**
  - `npm run lint` — passed with 0 errors (fixed React 19 `react-hooks/set-state-in-effect` rule by placing async init inside `useEffect`).
  - `npm run build` — succeeded (`vite v8.4.5`, 832 ms).
  - Backend `ruff check .` + `pytest` — `8 passed, 1 warning in 13.01s`.
- **Milestone 5 (verified 2026-12-22):**
  - `npm run lint` — 0 errors; `npm run build` — `vite v8.4.5` in 198 ms.
  - `ruff check .` — All checks passed.
  - `pytest` — **`11 passed in 8.73s`**, adding tests for all 3 read-only LangGraph tools, tool-calling loop with verified `frame_id` citation extraction (mocked offline), graceful fallback when `GEMINI_API_KEY` is unset, `429` rate limit, and deterministic search remaining unaffected.
  - **Live Gemini bug fix (`74fc841`):** Caught raw `str(AIMessage.content)` leaking `extras.signature` on Render; added non-mutating `extract_user_facing_text()` + `SafeMarkdown` + overflow protection + 2 regression tests. Verified live on `https://drone-watch-t61j.onrender.com/api/agent/ask`.
- **Milestone 4 (verified 2026-12-22):**
  - Built local-only OpenCV + YOLO + ByteTrack extractor (`backend/scripts/extract_clip_detections.py`), separate `backend/requirements-cv.txt` (to stay inside Render's 512 MB RAM limit), hand-labelled precision/recall evaluator (`backend/scripts/evaluate_detections.py`), startup auto-loader for `backend/data/prerecorded/*.json`, and `docs/milestone4_clip_guide.md`.
  - `ruff check .` — All checks passed; `pytest` — **`16 passed in 26.43s`**.
  - *Honest note:* No real clip is bundled yet, so no precision/recall numbers are claimed until you run the script on a clip and hand-label the CSV.
  - **Executed on 5 real clips (`Videos/`, 2026-12-22):** See [milestone4_results.md](milestone4_results.md) for measured inspection, camera-motion, confidence (`0.25 vs 0.50`), sampling-rate (`1 vs 5 fps`), and tracking (`ByteTrack on vs off`) results. Key finding: COCO-pretrained `yolo11n.pt` gave `0` detections on top-down nadir clips (`highway.mp4`, `traffic.mp4`), highlighting aerial domain gap and `1 fps` ByteTrack drop on moving cameras. Preprocessed JSONs (`~67 KB` total) auto-load on Render while raw videos (`~233 MB`) and model weights remain excluded from Git and Docker. Human GT annotation for exact Precision/Recall/F1/IoU remains pending.
  - **Milestone 4.1 Optimization (2026-12-22):** See [milestone4_1_results.md](milestone4_1_results.md). Verified `phaseCorrelate` (`0.0274 px` error), compared `640/960/1280` × `0.15/0.25/0.35`, tiled inference, and two VisDrone checkpoints (`dronefreak/visdrone-yolo11n`, `dronefreak/visdrone-yolov8s`). Visual before/after inspection confirmed `visdrone-yolov8s@960, conf=0.25` resolved the outdoor nadir failure (`highway` `0→7`, `traffic` `0→88`, `bicycle` `2→27`, `parking_lot` `10→130`), while `coco-yolo11n` remained better on indoor `warehouse`. Default `bytetrack.yaml` outperformed stricter `bytetrack_aerial.yaml` at 5 FPS. Offline HTML annotator (`backend/data/gt_frames/annotate.html`) built for manual Precision/Recall/F1/IoU evaluation.
  - **SQLite Batch-Ingestion Speedup (2026-12-22, WAL disabled):** Replaced per-row SQLite connections with one atomic transaction per scenario (`insert_frames_and_observations_batch`). `pytest` dropped from **`150.65 s` → `4.61 s`** (**21 passed**, **32.7× faster**); full cold startup seeding of all 9 scenarios takes **`0.547 s`** with `journal_mode=delete`. Verified rollback, duplicate prevention, mixed counts, chronological ordering, and unchanged alert behavior.
  - **Milestone 3.5 — Final Command Center (2026-12-22):** Horizontal top-nav Command Center (no permanent left sidebar) with four workspaces (`Overview`, `Video Intelligence`, `Investigations`, `Simulation Lab`), collapsible right contextual panel (`Incidents`, `Evidence`, `Analyst`), persistent `bbox_norm` replay across all 5 prerecorded clips, and real `/api/frames` pagination (`total_frames`, `offset`, `limit`). `npm run lint` (0 errors), `npm run build` (`vite v8.4.5`, 2.27 s), local API smoke tests (`452` total frames paginated, `300` prerecorded frames, real `bbox_norm` verified), and `ruff` + `pytest` regression test added (`test_frames_pagination_and_bbox_norm_persistence`). *Honest note:* Automated browser screenshots could not be captured because Chrome remote debugging (`DevToolsActivePort`) is disabled locally; raw video clips remain excluded pending licensing confirmation.
  - **Milestone 6 — Final Release Audit (2026-12-22):** See [test_results.md](test_results.md) for all measured results. Verified `ruff` (pass), `pytest` (`22 passed in 25.30s`), `eslint` (0 errors), `vite build` (`3.39s`), live Render endpoints (`21.0s` cold start, `278–1,051 ms` warm, `11.0s` Gemini summary, `3.1s` Gemini Q&A citing exact frame IDs with `has_extras=False`), and Option A `/api/local-media/clip-parking-lot/frame/0` (`200 OK, 178,070 bytes` in `development`, `404` in `production`). Fixed `README.md` route typo (`POST /api/ingest` → `POST /api/scenarios/ingest`) and documented stateless single-turn AI analyst calls honestly.
  - **Milestone 6.1 — Final Release Hardening (2026-12-22):** Added bounded multi-turn conversation history (`max 8` turns / `1,000` chars, marked untrusted context, reset on scenario switch in `AnalystPanel.jsx`), added per-client `SlidingWindowRateLimiter` (`429`) to `POST /api/scenarios/ingest`, corrected `/api/health` `data_mode` dynamically (`simulated-and-prerecorded-sqlite`), and verified all 15/15 GT frames align with `frame_id`s/timestamps in `backend/data/prerecorded/*.json` (use `bbox_norm`). Full suite: `ruff` pass, `pytest` **`24 passed in 26.69s`**.
  - **Final Quantitative CV Evaluation (2026-12-22):** See [cv_evaluation_results.md](cv_evaluation_results.md). Evaluated on `9 / 15` manually annotated human GT frames (`90` boxes; `6` dense aerial frames excluded). Controlled `@960, conf=0.25` uncapped: Baseline COCO `yolo11n` P `32.14%`, R `10.00%`, F1 **`15.25%`** (`66.5 ms/f`) vs Optimized Hybrid (`visdrone-yolov8s` outdoor + `yolo11n` warehouse) P `21.15%`, R `24.44%`, F1 **`22.68%`** (`147.7 ms/f`; **`+7.43 pp` F1**, **`+34.92 pp` F1 on `clip-highway`**, **`+28.96 pp` F1 on `car`**; `-10.99 pp` overall Precision mainly from cyclist `person` vs `bicycle` taxonomy mismatch).

## 6. Results & Experiments
See [experiments.md](experiments.md) for the full measured tables (**simulated**, hand-labelled):
- **Experiment 1 (per-frame vs. once-per-incident):** Naive per-frame alerting produced **78 alerts (75 duplicates)** on 3 incidents; stateful `RuleEngine` produced **3 alerts (0 missed, 0 false, 0 duplicates)**.
- **Experiment 2 (60 s vs. 90 s loitering threshold):** Policy trade-off—`60 s` caught `3/3` suspicious visits and flagged `1/3` normal (`70 s`), while `90 s` kept all `3/3` normal visits quiet but missed the `85 s` midnight incident.

## 7. AI Usage
Tracked in [AI_LOG.md](AI_LOG.md).

## 8. Next Steps (Out of Scope for Prototype)
- Authentication & role-based access control (guard vs. property owner).
- Managed PostgreSQL (replacing ephemeral SQLite) + object storage for video clips/snapshots.
- Message queue (e.g., Redis/Kafka) for multi-drone ingestion and background workers.
- Vector database for semantic search over long-term patrol history.

## 9. Learnings
- *Milestone 1:* Starting with a deployable single-container skeleton (FastAPI serving the built Vite SPA) avoids CORS mismatch issues and catches Docker/env bugs early.
