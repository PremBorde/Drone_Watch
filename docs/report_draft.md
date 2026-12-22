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
  - *Pending:* Local `docker build` (Docker Desktop daemon was not running) and live Render URL check.

## 6. Results & Experiments
- *Pending Milestones 2–6. Both required experiments will live in `docs/experiments.md`.*

## 7. AI Usage
Tracked in [AI_LOG.md](AI_LOG.md).

## 8. Next Steps (Out of Scope for Prototype)
- Authentication & role-based access control (guard vs. property owner).
- Managed PostgreSQL (replacing ephemeral SQLite) + object storage for video clips/snapshots.
- Message queue (e.g., Redis/Kafka) for multi-drone ingestion and background workers.
- Vector database for semantic search over long-term patrol history.

## 9. Learnings
- *Milestone 1:* Starting with a deployable single-container skeleton (FastAPI serving the built Vite SPA) avoids CORS mismatch issues and catches Docker/env bugs early.
