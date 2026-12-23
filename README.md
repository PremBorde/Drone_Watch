# DroneWatch AI

<p align="center">
  <img width="1917" height="991" alt="DroneWatch AI Command Center" src="https://github.com/user-attachments/assets/97eef62c-95b1-4f24-bb85-870355fde7b7" />
</p>

<h3 align="center">Drone Security Analyst Agent with Deterministic Alerting, Real-Clip CV Indexing &amp; Read-Only AI Analyst</h3>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11+-3776AB?style=for-the-badge&logo=python&logoColor=white" alt="Python 3.11+" />
  <img src="https://img.shields.io/badge/FastAPI-0.168+-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/LangGraph-Read--Only%20Agent-F59E0B?style=for-the-badge&logo=langchain&logoColor=white" alt="LangGraph" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
  <br />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Database-SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/LLM-Google%20Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white" alt="Google Gemini" />
  <br />
  <img src="https://img.shields.io/badge/CV-OpenCV%20%2B%20YOLO%20%2B%20ByteTrack-1B4D3E?style=for-the-badge&logo=opencv&logoColor=white" alt="OpenCV YOLO ByteTrack" />
  <img src="https://img.shields.io/badge/Deploy-Docker%20%26%20Render-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker and Render" />
</p>

<p align="center">
  <a href="https://drone-watch-t61j.onrender.com/"><strong>Live Demo</strong></a> ·
  <a href="docs/spec_and_architecture.md"><strong>Architecture</strong></a> ·
  <a href="docs/experiments.md"><strong>Experiments</strong></a> ·
  <a href="docs/milestone4_1_results.md"><strong>CV Results</strong></a> ·
  <a href="docs/AI_LOG.md"><strong>AI Log</strong></a>
</p>

---

**Drone Security Analyst Agent** — a modular, explainable security monitoring and evidence investigation platform built for the **FlytBase** assignment.

A docked drone patrols a fixed property daily, indexes telemetry and video frames sequentially in SQLite, tracks separate visitor and vehicle sessions, and raises **deterministic, rule-based security alerts** on the exact frame where a threshold is met. An optional read-only **LangGraph + Gemini** analyst answers follow-up questions with clickable `frame_id` citations—while never deciding alerts.

- **Live Demo:** https://drone-watch-t61j.onrender.com/
- **Repository:** https://github.com/PremBorde/Drone_Watch
- **Display Timezone:** `Asia/Kolkata` (IST, `+05:30`)

---

## Core Capabilities

| Area | What it does |
| --- | --- |
| **Frame-by-frame ingestion** | Processes telemetry and frame observations sequentially in timestamp order. Stores every frame—including empty frames—with idempotent duplicate prevention. |
| **Session & event tracking** | Groups continuous object presence per visitor/vehicle session. A presence gap `> 3 s` closes the visit; exit and re-entry create a new event. |
| **Deterministic alerts** | Configurable rules raise alerts once per incident on the exact triggering frame (loitering `≥ 60 s`, blocked emergency exit `≥ 30 s` stationary) with concrete action recommendations. |
| **5-workspace Command Center** | Single-row horizontal top navigation: **Overview**, **Video Intelligence**, **Investigations**, **Simulation Lab**, and **AI Analyst**, plus a collapsible right panel (**Incidents**, **Evidence**, **Quick Analyst**). |
| **Threshold replay (differentiator)** | Adjust loitering, blocked-exit, and presence-gap thresholds and replay the exact same stored frames to compare baseline vs. experimental alerts. |
| **Combined evidence search** | Parameterized SQL search by free text, object class, zone, scenario, source, and IST start/end timestamps with real pagination (`total_frames`, `offset`, `limit`). |
| **Real-clip CV pipeline (local)** | Preprocessed 5 real clips via OpenCV + YOLO + ByteTrack (`backend/data/prerecorded/*.json`), keeping heavy CV libraries and raw videos out of Docker/Render. |
| **Read-only AI Analyst** | LangGraph + Gemini (`gemini-2.5-flash`) agent with **4 read-only tools** (`search_events`, `get_evidence`, `summarize_scenario`, `get_security_rules`), **bounded multi-turn follow-up context** (last 8 turns / 1,000 chars each, marked untrusted, reset on scenario switch), clickable frame citations, rate limiting (`429`), and deterministic fallback when no API key is configured. |

---

## Command Center Workspaces

1. **Overview** — Compact KPI strip, interactive illustrative architectural site plan (clickable zones and buildings), severity-sorted incidents linked to exact evidence frames, and synchronized event timeline.
2. **Video Intelligence** — Supports all 5 prerecorded clips (`clip-bicycle`, `clip-highway`, `clip-parking-lot`, `clip-traffic`, `clip-warehouse`) with bounding boxes (`bbox_norm`), confidence scores, ByteTrack IDs, play/pause, seek, playback speed, class filter, fullscreen, and verified processing metadata.
   - **Local mode (`APP_ENV != production`):** Automatically serves real annotated JPEG frames from local-only `backend/data/annotated_previews/` via `/api/local-media/{scenario_id}/frame/{frame_index}` (gitignored and excluded from Docker).
   - **Public Render mode:** Honestly falls back to the lightweight normalized bounding-box replay canvas (raw MP4s are excluded pending redistribution licensing confirmation).
3. **Investigations** — Combined SQL search across all scenarios, quick reviewer queries (e.g., *Truck visits*, *Midnight gate loitering*, *Emergency exit*), `Events` and `Frames` tabs, 50-row pagination, and shared tracking-uncertainty explanations.
4. **Simulation Lab** — Interactive loitering, blocked-exit, and presence-gap sliders with side-by-side baseline vs. experimental alert diffs, plus inline custom JSON scenario ingestion (observations only—prewritten alerts are rejected with `422`).
5. **AI Analyst** — Dedicated two-column investigation workspace (~70% conversation / ~30% live evidence inspector with real `bbox_norm` or local annotated JPEG preview, telemetry, observations, Prev/Next, and `Video` jump). Shares exact conversation state, selected scenario, and evidence selection with the compact Quick Analyst tab inside the right contextual panel.

---

## Architecture

```text
Telemetry + Frame Observations (simulated JSON or local YOLO + ByteTrack JSON)
        │
        ▼
  [ingestion]   Schema validation, timezone-aware timestamps, upload limits, atomic batch insert
        │
        ▼
  [detection]   Normalize detections, build one-line description per frame
        │
        ▼
   [events]     Track continuous presence per session (gap > 3 s splits visits)
        │
        ▼
   [rules]      Deterministic checks (loitering, blocked exit) evaluated frame by frame
        │
        ▼
  [storage]     SQLite (parameterized queries, WAL disabled / journal_mode=delete)
        │
        ├──▶ [api]    FastAPI endpoints (health, scenarios, frames, events, alerts, search, replay, ingest, agent)
        │       │
        │       ▼
        │    [React + Vite + Tailwind CSS Command Center]
        │
        └──▶ [agent]  Optional read-only LangGraph + Gemini analyst (4 tools, cites frame IDs & live rules)
```

See [docs/spec_and_architecture.md](docs/spec_and_architecture.md) for the short feature spec and design rationale.

---

## Seeded Scenarios (9 Total)

- **4 Simulated Scenarios:**
  - `sim-blue-f150-twice` — Blue Ford F150 entering twice across separate visits (colour/model explicitly marked as simulated labels; track IDs do not prove identity across visits).
  - `sim-midnight-loitering` — Person at main gate `23:59:45` to `00:01:10` IST (`85 s` dwell; single alert at `00:00:45` under `60 s` rule, zero alerts under `90 s` rule).
  - `sim-blocked-exit` — Vehicle stationary in emergency exit for `35 s` (alert at `30 s`) vs. pass-through vehicle (no alert).
  - `sim-mixed-patrol` — Multi-object patrol with empty frames and mixed activity.
- **5 Prerecorded Real-Clip Scenarios** (`60` frames each, `5.0 FPS` sampling, `imgsz=960`, `conf=0.25`, top 50 detections/frame):
  - `clip-bicycle`, `clip-highway`, `clip-parking-lot`, `clip-traffic` — `visdrone-yolov8s` (outdoor aerial).
  - `clip-warehouse` — `coco-yolo11n` (indoor).

> **Note:** Exact ground-truth Precision, Recall, F1, and Mean IoU for the 5 real clips remain **pending** manual human annotation via `backend/data/gt_frames/annotate.html`. No metrics are fabricated.

---

## Measured Experiments (Simulated, Hand-Labelled)

Full tables and methodology are recorded in [docs/experiments.md](docs/experiments.md).

1. **Per-frame alerting vs. once-per-incident alerting** (3 incidents):
   - Naive per-frame: **78 alerts** (`75` duplicates)
   - Stateful `RuleEngine`: **3 alerts** (`0` missed, `0` false, `0` duplicates)
2. **Loitering threshold trade-off (`60 s` vs. `90 s`)** on normal and suspicious visits:
   - `60 s` caught `3/3` suspicious visits and flagged `1/3` normal (`70 s` visit)
   - `90 s` kept `3/3` normal visits quiet, but missed the `85 s` midnight incident
3. **SQLite batch ingestion optimization** (WAL disabled, atomic single-transaction insert per scenario):
   - Full `pytest` suite dropped from **`150.65 s` → `4.61 s`** (**32.7× faster**)
   - Cold startup seeding of all 9 scenarios: **`0.547 s`**

Additional CV benchmarks are in [docs/milestone4_results.md](docs/milestone4_results.md) and [docs/milestone4_1_results.md](docs/milestone4_1_results.md).

---

## Key API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health status, version, timezone, active thresholds, AI status, loaded scenarios count |
| `GET` | `/api/scenarios` | List all loaded scenarios (simulated, prerecorded, custom) |
| `GET` | `/api/frames` | Paginated frame index (`total_frames`, `offset`, `limit`, `source`, `zone`, `object_type`, `start_time`, `end_time`, `include_observations`) |
| `GET` | `/api/events` | Tracked visitor/vehicle events with context notes and dwell times |
| `GET` | `/api/alerts` | Deterministic security alerts sorted by priority |
| `GET` | `/api/search` | Combined deterministic SQL search across events and frames |
| `POST` | `/api/scenarios/ingest` | Ingest a custom JSON scenario (observations only; rejects prewritten alerts with `422`, max `5 MB` / `413`, rate-limited `429`) |
| `POST` | `/api/replay` | Replay stored frames with custom thresholds and return alert diffs vs. baseline |
| `GET` | `/api/agent/summary` | One-sentence scenario summary (Gemini or deterministic fallback) |
| `POST` | `/api/agent/ask` | Read-only LangGraph + Gemini Q&A citing exact `frame_id`s |
| `GET` | `/api/local-media/{scenario_id}/frame/{frame_index}` | Local-only annotated JPEG preview frame (always `404` when `APP_ENV=production`) |

---

## Project Structure

```text
DroneWatch/
├── backend/
│   ├── app/
│   │   ├── agent/          # LangGraph + Gemini read-only analyst & rate limiter
│   │   ├── api/            # FastAPI routes
│   │   ├── detection/      # Detection normalization & frame descriptions
│   │   ├── events/         # Session tracking (gap > 3 s split)
│   │   ├── ingestion/      # Pydantic schemas, batch pipeline, simulated fixtures
│   │   ├── rules/          # Deterministic alert rules engine
│   │   ├── storage/        # Parameterized SQLite storage & migrations
│   │   ├── config.py       # Environment configuration
│   │   └── main.py         # App factory, startup seeding, SPA static serving
│   ├── data/prerecorded/   # Lightweight preprocessed M4.1 JSON detections (~3.5 MB)
│   ├── scripts/            # Local CV extraction, evaluator, and experiment runners
│   ├── tests/              # Pytest suite (rules, batch ingest, M4 CV helpers, M5 agent)
│   ├── requirements.txt    # Lightweight production dependencies
│   └── requirements-cv.txt # Local-only CV dependencies (OpenCV, Ultralytics, lap)
├── frontend/
│   ├── public/             # Custom vector DroneWatch logo SVG
│   └── src/
│       ├── components/     # VideoIntelligence, InvestigationsView, SimulationLabView,
│       │                   # PropertySchematic, InteractiveTimeline, AnalystPanel
│       ├── utils/          # IST formatting, zone/source labels
│       ├── api.js          # Backend API client
│       └── App.jsx         # Single-row top-nav Command Center shell
├── docs/                   # Architecture, experiments, CV results, report draft, AI log
├── Dockerfile              # Multi-stage build (Node 22 → Python 3.11 slim)
├── render.yaml             # Render free-tier Blueprint
└── .env.example            # Environment variable reference
```

---

## Local Development

### 1. Backend
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

*(Optional, local CV & local annotated frame previews only)*:
```bash
pip install -r requirements-cv.txt
```

*(Optional, local offline STT/TTS voice interaction — excluded from Render free tier due to 512 MB RAM)*:
```bash
pip install -r requirements-voice.txt
python -m piper.download_voices --download-dir data/voice_models/piper en_US-lessac-medium
# Faster-Whisper ('base', int8, CPU) downloads automatically on first local /api/voice/transcribe call
# into gitignored backend/data/voice_models/whisper/
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

### 3. Single-process build (same as Docker/Render)
```bash
cd frontend && npm run build
cd ..
# PowerShell:
$env:STATIC_DIR = (Resolve-Path frontend\dist).Path
backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --port 8000
```

### Environment Variables
Copy `.env.example` to `.env` as needed:
- `APP_ENV` (`development` | `production`) — disables `/api/local-media/*` when `production`.
- `DEFAULT_TIMEZONE` (default `Asia/Kolkata`).
- `DATABASE_PATH` (default `./data/dronewatch.db`).
- `LOITERING_THRESHOLD_SECONDS` (`60`), `BLOCKED_EXIT_THRESHOLD_SECONDS` (`30`), `PRESENCE_GAP_SECONDS` (`3`).
- `GEMINI_API_KEY` (optional; deterministic fallback used if unset), `GEMINI_MODEL` (`gemini-2.5-flash`), `AI_RATE_LIMIT_PER_MINUTE` (`10`).
- `MAX_UPLOAD_BYTES` (`5242880`).

---

## Verification & Checks

```bash
# Backend
backend/.venv/Scripts/ruff.exe check backend
backend/.venv/Scripts/pytest.exe backend

# Frontend
npm --prefix frontend run lint
npm --prefix frontend run build
```

---

## Docker & Render Deployment

```bash
docker build -t dronewatch-ai .
docker run --rm -p 8000:8000 -e PORT=8000 -e APP_ENV=production dronewatch-ai
```

Deploy on Render via **New → Blueprint** using `render.yaml`, or as a **Web Service** using the root `Dockerfile`. On Render free tier (512 MB RAM, ephemeral disk), SQLite is recreated and seeded with all 9 scenarios on startup in under a second.

---

## Documentation

- [docs/spec_and_architecture.md](docs/spec_and_architecture.md) — Feature spec, pipeline diagram, and engineering trade-offs
- [docs/experiments.md](docs/experiments.md) — Measured alerting & threshold trade-off experiments
- [docs/milestone4_results.md](docs/milestone4_results.md) — Initial COCO YOLO11n real-clip evaluation
- [docs/milestone4_1_results.md](docs/milestone4_1_results.md) — VisDrone optimization & tracking comparison
- [docs/milestone4_clip_guide.md](docs/milestone4_clip_guide.md) — How to run the local CV pipeline and evaluate detections
- [docs/report_draft.md](docs/report_draft.md) — Living assignment report draft
- [docs/AI_LOG.md](docs/AI_LOG.md) — Verifiable log of AI-assisted development and verification

---

## Honest Limitations & Out-of-Scope Next Steps

**Current Limitations**
- **Ground-truth CV metrics pending:** Precision, Recall, F1, and Mean IoU for the 5 real clips require manual human bounding-box annotation (`backend/data/gt_frames/annotate.html`).
- **Video licensing:** Raw MP4s (`Videos/`), model weights (`*.pt`), and annotated previews are excluded from Git and Render pending redistribution permission; public Render uses indexed bounding-box replay.
- **Simulated attributes:** Colour and model attributes in simulated scenarios (e.g., *blue Ford F150*) come from simulated labels and are not verified plates or cross-visit identities.
- **In-memory rate limiting:** Per-client sliding-window rate limits on `/api/agent/*` and `/api/scenarios/ingest` live in process memory (`SlidingWindowRateLimiter`). In a multi-instance deployment behind a load balancer, replace with a shared store (e.g., Redis).

**Production Next Steps**
- Authentication & role-based access control (guard vs. property owner)
- Managed PostgreSQL + object storage for video clips and snapshots
- Message queue (e.g., Redis/Kafka) for multi-drone ingestion and background workers
- Vector database for semantic search across long-term patrol history
