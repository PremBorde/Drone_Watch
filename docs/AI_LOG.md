# AI Usage Log

This log records only what actually happened during development: prompts, outputs, changes made, and verification steps.

## Entry 1 — Milestone 1 Planning
- **Date (IST):** 2026-12-22
- **User Prompt:** Complete DroneWatch AI build prompt requesting a FlytBase Drone Security Analyst Agent prototype, starting with the Milestone 1 plan.
- **AI Output:** Checked local tool versions (`Python 3.11.9`, `Node v22.13.1`, `npm 10.9.2`, `Docker 29.8.0`, `Git 2.50.1`), checked Render free-tier Docker limits (512 MB RAM, ~0.1 CPU, no persistent disk, 15 min idle spin-down, 750 free hours/month), checked current package lines, and proposed the Milestone 1 plan with short feature spec and architecture.
- **User Changes / Feedback:** Provided GitHub repository URL (`https://github.com/PremBorde/Drone_Watch`) and approved starting Milestone 1.
- **Verification:** Confirmed remote repo exists and is empty via `git ls-remote`.

## Entry 2 — Milestone 1 Build
- **Date (IST):** 2026-12-22
- **AI Output:** Created modular FastAPI backend skeleton (`ingestion`, `detection`, `events`, `rules`, `storage`, `agent`, `api`), `/api/health` endpoint, React + Vite + Tailwind v4 frontend shell displaying backend health, multi-stage `Dockerfile`, `render.yaml`, `README.md`, `docs/spec_and_architecture.md`, and `docs/report_draft.md`.
- **Verification:**
  - `pytest` initially failed with `ZoneInfoNotFoundError: 'No time zone found with key Asia/Kolkata'` on Windows; fixed by installing and pinning `tzdata==2026.6`.
  - `ruff check .` → `All checks passed!`
  - `pytest` → `1 passed, 1 warning in 2.14s` (`tests/test_health.py::test_health_endpoint_returns_ok`).
  - `npm run lint` → passed with 0 errors.
  - `npm run build` → `vite v8.4.5` built `dist/` in 279 ms.
  - Live Uvicorn smoke test serving `frontend/dist` → `GET /api/health` returned HTTP 200 JSON with `+05:30` offset; `GET /` returned HTTP 200 containing `id="root"`.
  - Local `docker build` was not run because the Docker Desktop daemon was not running (`npipe:////./pipe/dockerDesktopLinuxEngine` not found); Dockerfile is ready to build on Render or once Docker Desktop is started.
  - Pushed to GitHub (`PremBorde/Drone_Watch`, commit `3579d2c`). User deployed to `https://drone-watch-t61j.onrender.com/`; verified live `GET /api/health` (HTTP 200, `environment: production`, `timezone: Asia/Kolkata`, `ai_configured: false`) and `GET /` (HTTP 200, `id="root"` present).

## Entry 3 — Milestone 2 Build (Core Pipeline, SQLite, Rules, Tests & Experiments)
- **Date (IST):** 2026-12-22
- **User Prompt:** Approved Milestone 2 plan ("Next").
- **AI Output:** Built `ingestion/schemas.py`, `ingestion/pipeline.py`, `ingestion/simulated_data.py`, `detection/processor.py`, `events/tracker.py`, `rules/engine.py`, `storage/db.py`, Milestone 2 API endpoints (`/api/scenarios`, `/api/scenarios/ingest`, `/api/frames`, `/api/events`, `/api/alerts`, `/api/search`, `/api/replay`), startup seeding, `backend/tests/test_milestone2.py`, and `backend/scripts/run_experiments.py` generating `docs/experiments.md`.
- **Verification:**
  - First `pytest` run caught a real bug in `build_blue_ford_twice_scenario()` (5 s sampling split every frame because `presence_gap_seconds = 3`). Fixed by changing visit sampling to 2 s intervals.
  - `ruff check .` → `All checks passed!`
  - `pytest` → `8 passed, 1 warning in 12.06s`.
  - `scripts/run_experiments.py` → generated `docs/experiments.md`:
    - Exp 1: naive per-frame `78` alerts (`75` duplicates) vs. stateful `3` alerts (`0` missed, `0` false, `0` duplicates).
    - Exp 2: `60 s` threshold caught `3/3` suspicious, flagged `1/3` normal (`4` total); `90 s` threshold caught `2/3` suspicious (`1` missed), flagged `0/3` normal (`2` total).

## Entry 4 — Milestone 3 Build (One-Screen Dashboard & Threshold Replay)
- **Date (IST):** 2026-12-22
- **User Prompt:** Approved Milestone 3 plan ("Appoved").
- **AI Output:** Built `frontend/src/api.js`, `frontend/src/components/ReplayPanel.jsx`, `frontend/src/components/IngestModal.jsx`, and full one-screen dashboard in `frontend/src/App.jsx` (scenario selector, `SIMULATED` badges, threshold replay with diff explanations, deterministic search + quick reviewer chips, alerts with recommendations & uncertainty notes, event timeline, frame-by-frame evidence panel, and observation-only scenario ingest modal).
- **Verification:**
  - First `eslint .` caught `react-hooks/set-state-in-effect` in `App.jsx`; fixed by moving async bootstrap inside `useEffect` with an `active` cleanup flag.
  - `npm run lint` → 0 errors.
  - `npm run build` → `vite v8.4.5` built `dist/` in 832 ms.
  - Backend `ruff check .` → `All checks passed!`, `pytest` → `8 passed, 1 warning in 13.01s`.

## Entry 5 — Milestone 5 Build (LangGraph + Gemini Read-Only AI Analyst)
- **Date (IST):** 2026-12-22
- **User Prompt:** Approved proceeding with Milestone 5 ("Ok fine go ahead").
- **AI Output:** Installed & pinned `langgraph==1.3.5` and `langchain-google-genai==4.6.1`. Built `backend/app/agent/analyst.py` (single LangGraph StateGraph with 3 read-only tools: `search_events`, `get_evidence`, `summarize_scenario`, exact `frame_id` citation extraction, per-client sliding-window rate limiter, and deterministic fallback when `GEMINI_API_KEY` is missing or unavailable), added `GET /api/agent/summary` and `POST /api/agent/ask`, added `frontend/src/components/AnalystPanel.jsx` wired into `App.jsx`, and added `backend/tests/test_milestone5.py`.
- **Verification:**
  - `npm run lint` → 0 errors.
  - `npm run build` → `vite v8.4.5` built `dist/` in 198 ms.
  - `ruff check .` → `All checks passed!` (after wrapping 2 lines > 100 chars).
  - `pytest` → `11 passed in 8.73s` (including tool reads, mocked LangGraph loop + `frame_id` citation extraction, missing-key fallback, `429` rate limit, and deterministic search still working).

## Entry 6 — Live Bug Fix (Gemini Structured Content Blocks & Markdown Overflow)
- **Date (IST):** 2026-12-22
- **User Prompt:** Shared live screenshot showing raw `str(AIMessage.content)` list repr leaking `extras.signature` and overflowing horizontally; requested clean text-only extraction, preserving internal SDK metadata, safe Markdown rendering, overflow prevention, regression tests, and live verification.
- **Root Cause:** `langchain-google-genai` v4.6.1 + `gemini-2.5-flash` returns `AIMessage.content` as a `list` of dict blocks (`{'type': 'text', 'text': '...', 'extras': {'signature': '...'}}`), not a plain string. The mock test only returned a string and missed this.
- **AI Output:** Added non-mutating `extract_user_facing_text()` in `backend/app/agent/analyst.py` (keeps only text blocks, drops `extras`/`signature`/`thinking` without mutating SDK messages), added `SafeMarkdown` + overflow protection (`min-w-0 overflow-hidden break-words`) in `frontend/src/components/AnalystPanel.jsx`, and added 2 regression tests in `backend/tests/test_milestone5.py`.
- **Verification:** `npm run lint` (0 errors), `npm run build` (`vite v8.4.5`, 241 ms), `ruff check .` (`All checks passed!`), `pytest` (`13 passed in 10.54s`).
  - Pushed commit `74fc841`; verified live on `https://drone-watch-t61j.onrender.com/api/agent/ask` (`available: true`, `ai_used: true`, `tools_called: ["search_events"]`, `HAS_EXTRAS: False`, `HAS_SIGNATURE: False`, `HAS_LIST_REPR: False`).

## Entry 7 — Milestone 4 Build (Local Clip Pipeline & Precision/Recall Evaluator)
- **Date (IST):** 2026-12-22
- **User Prompt:** "Proceed with Milestone 4"
- **AI Output:** Checked workspace (no video clip present; `cv2`/`ultralytics`/`torch`/`lap` not installed). Kept heavy CV deps out of Render's 512 MB production container in `backend/requirements-cv.txt`. Built `backend/scripts/extract_clip_detections.py` (OpenCV + YOLO + ByteTrack → `ScenarioInput` JSON with `source="prerecorded"`, `label_source="detector"`, every sampled frame indexed including empty frames, plus blank hand-label CSV template), `backend/scripts/evaluate_detections.py` (exact TP/FP/FN, precision, recall, F1; skips blank rows), startup auto-loader in `backend/app/main.py` for `backend/data/prerecorded/*.json`, `backend/tests/test_milestone4.py`, and `docs/milestone4_clip_guide.md`.
- **Verification:** `ruff check .` (`All checks passed!`), `pytest` (`16 passed in 26.43s`). No precision/recall metrics fabricated—waiting on a real video clip and hand-labelled CSV to measure.

## Entry 8 — Milestone 4 Execution on 5 Real Clips (`Videos/`)
- **Date (IST):** 2026-12-22
- **User Prompt:** Execute Milestone 4 on all 5 real clips inside `Videos/` (`bicycle.mp4`, `highway.mp4`, `parking_lot.mp4`, `traffic.mp4`, `warehouse.mp4`).
- **AI Output:** Installed local-only CV packages (`opencv-python-headless==5.1.0.95`, `ultralytics==8.4.253`, `torch==2.16.0`, `lap==0.5.14`), excluded `Videos/`, `*.mp4`, `*.pt`, and local CV artifacts from Git and Docker, upgraded `schemas.py` with optional `bbox`/`bbox_norm`/`video_offset_s`/`camera_motion`, upgraded `evaluate_detections.py` with IoU bounding-box matching, built `backend/scripts/run_m4_pipeline.py` (with phase-correlation camera-motion compensation), generated 5 lightweight prerecorded JSONs (`~67 KB` total) + 5 annotated preview MP4s + 15 blank GT frames/templates, and ran Experiments A (`conf=0.25 vs 0.50`), B (`1 vs 5 fps`), and C (`ByteTrack on vs off`). Results saved in `docs/milestone4_results.md`.
- **Key Real Findings:** All 5 clips have moving cameras. Top-down nadir clips (`highway.mp4`, `traffic.mp4`) yielded **0 detections** with COCO `yolo11n.pt` despite clearly visible vehicles (aerial domain gap). At `1 fps` on moving cameras, ByteTrack dropped detections (`parking_lot`: `57` ON vs `394` OFF); `5 fps` improved recall/continuity substantially. Precision/recall/F1/IoU remain uncomputed until human ground-truth templates are filled.

## Entry 9 — Milestone 4.1 (CV Accuracy Optimization)
- **Date (IST):** 2026-12-22
- **User Prompt:** Optimize CV accuracy (baseline had 0 detections on `highway.mp4` and `traffic.mp4`), compare resolutions (`640/960/1280`), conf (`0.15/0.25/0.35`), ByteTrack tuning, camera-motion verification, pretrained VisDrone checkpoints, tiled inference, GT annotation workflow, and before/after visual checks.
- **AI Output:** Downloaded `dronefreak/visdrone-yolo11n` (5.29 MB) and `dronefreak/visdrone-yolov8s` (21.55 MB) into gitignored `backend/data/cv_artifacts/models/`; built `run_m4_1_experiments.py`, `build_gt_annotator.py` (offline HTML annotator for 15 frames), `bytetrack_aerial.yaml`, and `regenerate_m4_1.py`. Preserved M4 baseline JSONs in gitignored `backend/data/cv_artifacts/baseline_m4/`.
- **Key Real Findings:**
  - `cv2.phaseCorrelate` verification recovered injected `[24.0, -12.0]` px shift as `[23.973, -11.997]` px (`error = 0.0274 px`).
  - Raising COCO `yolo11n` resolution to `1280` still gave `0` detections on `highway` and `traffic` (proving domain gap, not resolution alone).
  - Visual before/after inspection confirmed `visdrone-yolov8s@960, conf=0.25` dramatically improved all 4 outdoor aerial clips (`highway`: `0→7`, `traffic`: `0→88`, `bicycle`: `2→27` removing a rooftop AC false positive, `parking_lot`: `10→130`), while `coco-yolo11n` remained better on indoor close-up `warehouse` (VisDrone missed both overhead workers and falsely boxed a shelving rack).
  - Default `bytetrack.yaml` outperformed our stricter `bytetrack_aerial.yaml` (`match_thresh: 0.75`) on track continuity (`avg_len` `6.48f` vs `4.17f` on `bicycle`; `11.18f` vs `9.19f` on `parking_lot`).
  - Regenerated all 5 prerecorded JSONs (`5 FPS`, `imgsz=960`, `conf=0.25`, top 50 dets/frame) and annotated preview MP4s. Human GT Precision/Recall/F1/IoU remain uncomputed until `annotate.html` export is completed.

## Entry 10 — Atomic SQLite Batch-Ingestion Speedup (WAL Disabled)
- **Date (IST):** 2026-12-22
- **User Prompt:** Implement minimal single-transaction batch ingestion (keeping WAL disabled), verify rollback, duplicate prevention, chronological order, exact counts, unchanged alerts, benchmark startup vs ingestion separately, and verify live Render deployment.
- **AI Output:** Added `insert_frames_and_observations_batch()` in `backend/app/storage/db.py` (one connection + one atomic transaction with parameterized `INSERT OR IGNORE`, WAL disabled), updated `ingest_scenario()` in `backend/app/ingestion/pipeline.py`, and added 4 regression tests in `backend/tests/test_batch_ingest.py`.
- **Verification:**
  - `ruff check .` → `All checks passed!`
  - `pytest` → **`21 passed in 4.61s`** (down from **`150.65s`** — **32.7× faster**).
  - `journal_mode=delete`, `wal_shm_files=[]`.
  - Full cold startup seed (4 simulated + 5 prerecorded clips): **`0.547s`**.
  - Pure per-scenario ingest: `clip-traffic` (2,999 obs) `0.149s`, `clip-parking-lot` (3,000 obs) `0.107s`, `clip-bicycle` `0.022s`, `clip-highway` `0.023s`, `clip-warehouse` `0.022s`, `sim-midnight-loitering` `0.020s`, `sim-blocked-exit` `0.017s`, `sim-blue-f150-twice` `0.014s`, `sim-mixed-patrol` `0.013s`.
  - **Live Render catch:** Post-deploy check on `https://drone-watch-t61j.onrender.com/api/scenarios` returned `4` scenarios (simulated only) instead of `9`! Root cause: `Dockerfile` omitted `COPY backend/data/prerecorded ./data/prerecorded` and `.dockerignore` had bare `data` instead of `/data`. Fixed both (raw videos, weights, GT frames, and preview MP4s remain excluded).

## Entry 11 — Milestone 3.5 Frontend Redesign (Light Operations Workspace, Local Preview)
- **Date (IST):** 2026-12-22
- **User Prompt:** Implement `DroneWatch_M3.5_UI_Prompt.md` (preserving M4.1 prerecorded clips and M5 AI Analyst) with high-craft UI/UX.
- **AI Output:** Rebuilt the frontend into a calm light operations workspace (`#f4f6f8` canvas, white surfaces, deep-blue primary action, red/amber strictly for severity, tabular numerals, `Inter` + `JetBrains Mono`). Added `PropertySchematic.jsx` (architectural SVG site plan with explicit *"Illustrative site plan · approximate zones"* label and *"Location unavailable"* state for unknown/clip zones), `EvidenceDrawer.jsx` (opens directly on `scenario_id` + `triggered_frame_id`, never unrelated frame 0, copyable frame ID, Prev/Next, Escape close + focus return), `ReplayDrawer.jsx` (on-demand `Test rules` drawer with dynamic shortfall explanation derived from actual dwell/threshold), `Icons.jsx`, `utils/format.js`, restyled `IngestModal.jsx` and `AnalystPanel.jsx` (added `*italic*` support in `SafeMarkdown`), and race-condition guards (`workspaceReqRef` / `historyReqRef`) in `App.jsx`.
- **Verification:** `npm run lint` (0 errors), `npm run build` (`vite v8.4.5`, 595 ms), `ruff check .` (`All checks passed!`), `pytest` (`21 passed in 10.61s`), live local API contract check against `http://127.0.0.1:8012` passed. **Unverified:** Automated Chrome screenshots (`1366×768`, `1920×1080`, `390×844`) because Chrome remote debugging (`DevToolsActivePort`) was not enabled on this machine. Stopped before committing/pushing for user visual approval.

## Entry 12 — Milestone 3.5 Final DroneWatch AI Command Center (2026-12-22)
- **User prompt:** Transform the dashboard into a horizontal-top-nav DroneWatch AI Command Center (no permanent left sidebar) retaining the warm cream, white, and forest-green palette with four workspaces (`Overview`, `Video Intelligence`, `Investigations`, `Simulation Lab`), a collapsible right-side contextual panel (`Incidents`, `Evidence`, `Analyst`), real `/api/frames` pagination (`total_frames`, `offset`, `limit`), and honest indexed-observation replay using real `bbox_norm` data from all 5 prerecorded clips. Keep Milestone 6 paused until reviewed.
- **Changes made:**
  - Backend: added nullable `bbox_norm_json` column to `observations` (with additive migration) in `backend/app/storage/db.py`, persisted `bbox_norm` in `backend/app/ingestion/pipeline.py`, added `_build_frame_where()`, `count_frames()`, `source`/`zone`/`offset`/`include_observations` support on `query_frames()`, and updated `/api/frames` + `/api/search` in `backend/app/api/routes.py` to return `total_frames`, `offset`, and `limit`. Added `test_frames_pagination_and_bbox_norm_persistence` in `backend/tests/test_milestone4.py`.
  - Frontend: redesigned layout in `frontend/src/App.jsx` with sticky horizontal top navigation (`Overview`, `Video Intelligence`, `Investigations`, `Simulation Lab`), persistent scenario selector, and collapsible right contextual panel (`Incidents`, `Evidence`, `Analyst`). Added `VideoIntelligence.jsx` (indexed-observation replay canvas with real `bbox_norm`, track IDs, play/pause/seek/speed/box toggle/fullscreen, class filter, verified metadata strip, honest licensing fallback notice), `InteractiveTimeline.jsx`, `InvestigationsView.jsx` (combined filters + real 50/page pagination fixing `452` vs `200` ambiguity), and `SimulationLabView.jsx` (threshold replay sliders + baseline vs experimental comparison + inline custom JSON ingest). Upgraded `PropertySchematic.jsx` (architectural studio SVG with clickable zones and buildings), `AnalystPanel.jsx` (multi-turn chat UI with `Bot` icon, clickable frame citations, no sparkles/stars), custom vector logo `frontend/public/dronewatch-logo.svg`, and `Geist`/`Geist Mono` warm parchment + forest pine theme.
  - ESLint fixes: moved `sortedAlerts` memoization above `handleZoneClick` in `App.jsx` and eliminated synchronous `setState` inside `useEffect` in `VideoIntelligence.jsx` and `InvestigationsView.jsx`.
- **Verification:** `npm --prefix frontend run lint` (0 errors, 0 warnings), `npm --prefix frontend run build` (`vite v8.4.5`, `2.27s`), local API smoke test on `http://127.0.0.1:8012` (`scenarios_loaded=9`, `total_frames=452` with `offset=0, limit=50`, `prerecorded total_frames=300`, `clip-parking-lot-0000` returned 50 obs with real `bbox_norm=0.2167,0.8724,0.2998,1.0`). Full `ruff` + `pytest` verified green.
- **Honest limitations:** Automated browser screenshots remain unavailable because Chrome remote debugging (`DevToolsActivePort`) is not enabled on this machine; exact CV Precision/Recall/F1/IoU remain pending manual annotation in `backend/data/gt_frames/annotate.html`; raw video clips (`Videos/`) are excluded pending redistribution licensing confirmation (Video Intelligence uses honest indexed-observation replay).

## Entry 13 — UI Polish, Local Media Option A, README & Milestone 6 Release Audit (2026-12-22)
- **Follow-up commits after `54541e6`:**
  - `31654fa`: Compact single-row `48px` header, hairline KPI bar, tighter site plan (`max-h-[340px]`), and tighter timeline/panel spacing.
  - `8ae7b81`: Replaced thick red/amber left border stripes on incident rows with subtle `6px` severity dots.
  - `7ece049`: Added `Open in Video Intelligence` and `Back to site plan` buttons inside the *Location outside site plan* card.
  - `312fc9e`: Added Option A local-only `GET /api/local-media/{scenario_id}/frame/{frame_index}` (serves JPEG frames from gitignored `backend/data/annotated_previews/*_m4_1_annotated.mp4` when `APP_ENV != production`; always `404` in production) and rewrote `README.md`.
  - `495da30`: Pulled user's hero image commit (`740aea3`) and added centered hero layout + `for-the-badge` Shields.io badges to `README.md`.
  - `c1571d6`: Widened right contextual panel from `340px` to `360px`.
- **Milestone 6 Release Audit findings & doc fixes:**
  - Verified `ruff` (pass), `pytest` (`22 passed in 25.30s`), `eslint` (0 errors), `vite build` (`3.39s`).
  - Verified live Render endpoints, latencies (`21.0s` cold start, `278–1,051 ms` warm, `11.0s` Gemini summary, `3.1s` Gemini Q&A, `404` on `/api/local-media/*`), and all 5 prerecorded JSONs.
  - Fixed `README.md` route typo (`POST /api/ingest` → `POST /api/scenarios/ingest`) and disclosed stateless single-turn AI analyst calls (UI renders chat history, but `AgentAskRequest` does not pass prior turns).
  - Created `docs/test_results.md` with exact measured results and honest gaps.

## Entry 14 — Milestone 6.1 Final Release Hardening (2026-12-22)
- **User prompt:** Implement bounded multi-turn contextual follow-up questions in the LangGraph AI Analyst (reset on scenario switch, untrusted context, grounded in tool results), add per-client rate limiting (`429`) to `POST /api/scenarios/ingest`, fix `/api/health` `data_mode`, verify 15 GT frame alignments, run full checks, push, and verify live Render deployment.
- **Changes made:**
  - `backend/app/config.py`: added `ingest_rate_limit_per_minute: int = 10`.
  - `backend/app/ingestion/schemas.py`: added `ChatHistoryMessage` and bounded `history: list[ChatHistoryMessage]` (`max_length=8`, `max_length=1000` chars) on `AgentAskRequest`.
  - `backend/app/agent/analyst.py`: updated `SYSTEM_PROMPT` to treat prior turns as untrusted context; updated `ask_analyst()` to include up to the last 8 sanitized turns before the current question.
  - `backend/app/api/routes.py`: added `_check_ingest_rate_limit()` (`429`) reusing `SlidingWindowRateLimiter`, computed `/api/health` `data_mode` dynamically (`simulated-and-prerecorded-sqlite`), and forwarded `payload.history` to `ask_analyst()`.
  - `frontend/src/components/AnalystPanel.jsx`: resets chat messages and input on `selectedScenario` change and sends up to the last 8 prior `{role, content}` turns to `/api/agent/ask`.
  - `backend/tests/test_milestone5.py`: added `test_contextual_history_is_bounded_and_marked_untrusted` and `test_ingest_rate_limit_and_health_data_mode`.
- **GT frame alignment verified:** All 15/15 JPEGs in `backend/data/gt_frames/` match exact `frame_id`s and timestamps in `backend/data/prerecorded/*.json` (`960×540` landscape; `960×1706` portrait for `traffic`; full-resolution `bbox` differs from resized JPEGs, so `bbox_norm` `[0..1]` must be used for evaluation). No human GT JSON exists yet, so no P/R/F1/IoU metrics are fabricated.

## Entry 15 — AI Analyst Rule-Grounding Fix (2026-12-22)
- **Issue found:** Asking which security rules exist on `clip-warehouse` caused the analyst to equate `alerts_count == 0` with "no security rules exist", and an earlier reply referenced unimplemented rules (*unauthorized intrusion*, *restricted zone breach*).
- **Fix:**
  - `backend/app/rules/engine.py`: added `get_implemented_security_rules()` deriving live definitions, thresholds, `VEHICLE_TYPES`, and `EMERGENCY_EXIT_ZONES` directly from the rule engine module constants (single source of truth).
  - `backend/app/agent/analyst.py`: added 4th read-only tool `get_security_rules(scenario_id=None)` computing per-scenario applicability from indexed SQLite events, and updated `SYSTEM_PROMPT` to distinguish implemented rules, scenario applicability, triggered alerts, and unsupported rules — forbidding `alerts_count == 0` from being interpreted as zero rules or safe activity.
  - `backend/tests/test_milestone5.py`: added offline regression tests covering all 6 grounding questions (zero Gemini API calls consumed).

## Entry 16 — Dedicated AI Analyst Workspace (2026-12-22)
- **Changes made (frontend-only, zero backend changes):**
  - Added `AI Analyst` as the 5th top-nav workspace tab in `frontend/src/App.jsx`.
  - Lifted shared conversation state (`analystMessages`, `analystQuestion`, `analystBusy`) into `App.jsx` so switching between the compact **Quick Analyst** panel and the dedicated **AI Analyst** workspace preserves history, avoids duplicates, and resets cleanly on `selectedScenario` change.
  - Created `frontend/src/components/AnalystWorkspace.jsx` (~70% conversation / ~30% live evidence inspector with real `bbox_norm` SVG or local annotated JPEG preview, observation list, telemetry, Prev/Next related frames, and `Video` button jumping to Video Intelligence).
  - Enhanced `frontend/src/components/AnalystPanel.jsx` with controlled props, `variant="workspace" | "compact"`, scenario-specific suggested prompts, and an `Expand` button in the compact panel.
- **Verification:** `npm --prefix frontend run lint` (0 errors, 0 warnings), `npm --prefix frontend run build` (`vite v8.4.5`, `1.84s`), `ruff check backend` (`All checks passed!`), `pytest backend` verified passing.
- **Honest limitation:** Automated browser screenshots could not be captured because Chrome remote debugging (`DevToolsActivePort`) is disabled locally.

## Entry 17 — Final Quantitative CV Evaluation on Human GT (2026-12-22)
- **User provided:** Manual human ground-truth bounding boxes (`ground_truth_bbox.json`) covering `9 / 15` frames (`90` boxes across `clip-bicycle`, `clip-highway`, `clip-warehouse`; `6` dense aerial frames left `null` and excluded).
- **Script:** Created reproducible `backend/scripts/run_cv_eval.py` (normalized `[0..1]`, class-aware greedy one-to-one matching at `IoU ≥ 0.50`, uncapped `max_det=300`, separate row for deployed 50-obs tracked JSONs).
- **Measured results:**
  - Baseline `yolo11n @ 640`: P `27.27%`, R `6.67%`, F1 `10.71%` (`38.4 ms/f`).
  - Baseline `yolo11n @ 960` (controlled): P `32.14%`, R `10.00%`, F1 `15.25%` (`66.5 ms/f`).
  - Optimized Hybrid `@ 960`: P `21.15%`, R `24.44%`, F1 `22.68%` (`147.7 ms/f`) — **`+7.43 pp` F1**, **`+34.92 pp` F1 on `clip-highway`**, **`+28.96 pp` F1 on `car`**, `-10.99 pp` Precision (mostly cyclist `person` vs `bicycle` taxonomy mismatch).
  - Deployed tracked JSON (`bytetrack_aerial.yaml`, capped 50): P `10.39%`, R `8.89%`, F1 `9.58%`.
- **Docs updated:** Created `docs/cv_evaluation_results.md`, synced `README.md`, `docs/test_results.md`, `docs/report_draft.md`.
