# DroneWatch AI — Release Test Results (Milestone 6 Audit)

All results below were **actually executed** on `2026-12-22`. Nothing is fabricated or extrapolated.

---

## 1. Automated Code Quality & Unit/Integration Tests (Local)

| Check | Command | Result |
| --- | --- | --- |
| Backend lint | `backend\.venv\Scripts\ruff.exe check backend` | **PASS** — `All checks passed!` |
| Backend tests | `backend\.venv\Scripts\pytest.exe backend -v` | **PASS** — **`26 passed in 17.03s`** |
| Frontend lint | `npm --prefix frontend run lint` | **PASS** — 0 errors, 0 warnings |
| Frontend build | `npm --prefix frontend run build` | **PASS** — `vite v8.4.5`, `3.39s` (`dist/assets/index-BdcRIugS.js 461.25 kB`) |

### Test Coverage Breakdown (22/22 Passed)
- **Batch SQLite ingestion (4):** WAL disabled (`journal_mode=delete`), mid-batch rollback, duplicate prevention & mixed counts, chronological ordering & unchanged alerts.
- **Health (1):** `GET /api/health` returns `ok`, timezone `Asia/Kolkata`.
- **Core rules & scenarios (7):** Loitering boundaries (`59s / 60s / 61s`), midnight IST case (`85s` dwell, alert at `mid-060`, `0` alerts at `90s`), gap `> 3s` session split, blocked emergency exit stationary vs pass-through, two blue Ford F150 visits with context notes, idempotent re-import, combined search / empty frames / missing telemetry / malformed & prewritten-alert `422` rejection / AI-unavailable fallback.
- **M4 CV helpers & pagination (5):** COCO mapping & stationary displacement, prerecorded payload validation preserving empty frames, count-based P/R/F1 evaluator math, IoU bbox evaluator math, `/api/frames` pagination (`total_frames`, `offset`, `limit`, `source`) + `bbox_norm` persistence.
- **M5 AI Analyst (9):** Read-only SQLite tools (`search_events`, `get_evidence`, `summarize_scenario`, `get_security_rules`), LangGraph tool-calling loop with frame ID citation extraction, `extract_user_facing_text()` regression (string + structured content blocks), structured Gemini response test, AI-unavailable fallback & `429` rate limit, **bounded multi-turn history marked untrusted + `422` over 8 turns**, **ingest `429` rate limit & accurate `/api/health` `data_mode`**, **`get_security_rules` live RuleEngine grounding (all 6 questions offline)**, and **system-prompt zero-alert / unsupported-rule guardrails**.

---

## 2. Live Production Verification (`https://drone-watch-t61j.onrender.com`)

Executed directly against the deployed Render free-tier service (no localhost):

| Endpoint | HTTP / Payload Verified | Measured Latency |
| --- | --- | --- |
| `GET /api/health` *(cold start)* | `ok`, `env=production`, `ai=True`, `scenarios_loaded=9` | `21,034 ms` |
| `GET /api/scenarios` | `9` scenarios (4 simulated + 5 prerecorded) | `1,051 ms` |
| `GET /api/events?scenario_id=sim-blue-f150-twice&object_type=truck` | `2` events (`sim-blue-f150-twice-ev-0001`, `ev-0002`) | `278 ms` |
| `GET /api/alerts?scenario_id=sim-midnight-loitering` | `1` alert at `mid-060`, `dwell=60.0s` | `293 ms` |
| `GET /api/alerts?scenario_id=sim-blocked-exit` | `1` alert at `exit-block-030`, `dwell=30.0s` | `279 ms` |
| `POST /api/replay` (`loitering_threshold_seconds=90` on midnight) | `alerts_count=0` | `954 ms` |
| `GET /api/frames?limit=50&offset=0` | `returned=50`, `total_frames=452` | `508 ms` |
| `GET /api/local-media/clip-parking-lot/frame/0` *(production)* | **`404`** (properly disabled in production) | — |
| `GET /api/local-media/clip-parking-lot/frame/0` *(local `development`)* | **`200 OK`**, `image/jpeg`, `178,070 bytes` | Verified via `TestClient` |
| `GET /api/agent/summary?scenario_id=sim-midnight-loitering` | `ai_used=True`, cited `mid-000,mid-060,mid-085` | `11,025 ms` |
| `POST /api/agent/ask` (Blue Ford F150 twice) | `ai_used=True`, `model=gemini-2.5-flash`, `tools=summarize_scenario`, cited `f150-v1-000,f150-v1-004,f150-v2-000,f150-v2-003`, `has_extras=False` | `3,139 ms` |

---

## 3. Prerecorded Computer Vision Audit (`backend/data/prerecorded/*.json`)

| Scenario | Frames | Empty Frames | Total Observations | `bbox_norm` Present | Unique Track IDs | Classes | Model |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `clip-bicycle` | 60 | 18 | 241 | 241 | 58 | `bicycle`, `car`, `motorcycle`, `person`, `truck`, `van` | `visdrone-yolov8s` |
| `clip-highway` | 60 | 0 | 200 | 200 | 21 | `car`, `truck`, `van` | `visdrone-yolov8s` |
| `clip-parking-lot` | 60 | 0 | 3,000 | 3,000 | 241 | `car`, `truck`, `van` | `visdrone-yolov8s` |
| `clip-traffic` | 60 | 0 | 2,999 | 2,999 | 159 | `car`, `motorcycle`, `truck`, `van` | `visdrone-yolov8s` |
| `clip-warehouse` | 60 | 3 | 143 | 143 | 12 | `person`, `truck` | `coco-yolo11n` |

**Ground-truth annotation status:** Completed for **`9 / 15`** manually annotated frames (`90` GT boxes; `clip-parking-lot` and `clip-traffic` left `null` and excluded). See [cv_evaluation_results.md](cv_evaluation_results.md) for full measured results. Controlled `@960, conf=0.25` uncapped: Baseline `yolo11n` F1 **`15.25%`** (P `32.14%`, R `10.00%`) vs Optimized Hybrid F1 **`22.68%`** (P `21.15%`, R `24.44%`; **`+7.43 pp` F1**, **`+28.96 pp` F1 on `car`**, **`+34.92 pp` F1 on `clip-highway`**). Deployed tracked JSON (`bytetrack_aerial.yaml`) scored F1 `9.58%` due to track confirmation lag/drift.

---

## 4. Verified Gaps & Known Limitations (Honest Disclosure)

1. **In-memory rate limiting:** Both `/api/agent/*` and `/api/scenarios/ingest` enforce `SlidingWindowRateLimiter` (`10 req/min` default, returning `429`). In-memory state is single-process only; multi-instance production deployments should use a shared store (e.g., Redis) or API gateway.
2. **Private-browser visual / console / responsive verification:** Automated Chrome inspection (`DevToolsActivePort`) was unavailable on this machine, so automated console-error and viewport checks across all 4 workspaces were **not** executed here. (User manually reviewed live screenshots during M3.5 and approved fixes.)
3. **Human CV ground-truth metrics pending:** All 15/15 JPEGs in `backend/data/gt_frames/` are verified to match exact `frame_id`s and timestamps in `backend/data/prerecorded/*.json` (`960×540` landscape; `960×1706` portrait for `traffic`). Because prediction `bbox` values are full-resolution, **`bbox_norm` (`[0..1]`)** must be used for IoU matching after manual annotation in `annotate.html`. Exact Precision, Recall, F1, and Mean IoU are **not** fabricated.
4. **Raw video redistribution:** Raw MP4s (`Videos/`) and annotated previews are excluded from Git and Render pending licensing confirmation; public Render uses honest bounding-box replay. Local development serves real annotated frames via `/api/local-media/*` (`404` in production).
