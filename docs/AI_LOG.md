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
