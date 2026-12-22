# DroneWatch AI

Drone Security Analyst Agent prototype for the FlytBase assignment. A docked drone monitors a fixed property daily, indexes video frames and telemetry frame-by-frame in SQLite, tracks events across visits, and raises deterministic, explainable security alerts.

> **Current Status:** Milestone 1 — Deployable skeleton (`GET /api/health` + React status shell + Docker + Render Blueprint). Full simulation, frame index, events, alert rules, and search arrive in Milestone 2.

## Architecture & Spec
See [docs/spec_and_architecture.md](docs/spec_and_architecture.md) for the short feature spec and pipeline diagram.

Backend modules (`backend/app/`):
- `ingestion/` — validate and order incoming telemetry & frames
- `detection/` — normalize detections and build one-line frame descriptions
- `events/` — group continuous presence into separate visit sessions
- `rules/` — deterministic, configurable alert rules (never LLM-decided)
- `storage/` — parameterized SQLite storage
- `agent/` — optional LangGraph + Gemini analyst (Milestone 5)
- `api/` — FastAPI HTTP endpoints

## Local Development

### Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1   # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run checks:
```bash
pytest
ruff check .
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Run checks:
```bash
npm run lint
npm run build
```

## Docker (Single Container)
```bash
docker build -t dronewatch-ai .
docker run --rm -p 8000:8000 -e PORT=8000 dronewatch-ai
```
Open `http://localhost:8000` (UI) or `http://localhost:8000/api/health` (JSON health check).

## Deploy to Render (Free Tier)
1. Push this repository to GitHub (`PremBorde/Drone_Watch`).
2. In Render, choose **New → Blueprint** and select `PremBorde/Drone_Watch` (uses `render.yaml`), or create a **Web Service** using the repo's `Dockerfile`.
3. Render free tier notes: 512 MB RAM, ~0.1 CPU, **ephemeral disk** (SQLite resets on restart/cold start), spins down after 15 minutes of inactivity.

## Planned Next Steps (Not in Prototype)
- Login & role-based access control
- Managed PostgreSQL instead of ephemeral SQLite
- Queues & microservices for multi-drone streams
- Vector database for semantic history search
