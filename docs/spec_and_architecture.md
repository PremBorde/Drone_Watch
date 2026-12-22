# Feature Spec & Simple Architecture

## Short Feature Spec

### Value to a Property Owner
A docked security drone patrols a fixed property every day, producing far more video and telemetry than a human can watch live. **DroneWatch AI** turns that stream into immediate, explainable security alerts and a searchable frame-by-frame index. Instead of scrubbing hours of footage after an incident, a property owner or guard sees **what happened, when, where, why it triggered an alert, and what to do next**—while still knowing which details come from simulated labels or uncertain matches.

### Key Requirements
1. **Frame-by-frame ingestion & indexing:** Process telemetry and video frames (text-described or preprocessed detections) one at a time in timestamp order. Store every frame—including empty frames—in SQLite so nothing is silently dropped, and prevent duplicate rows on re-import.
2. **Event tracking & deterministic alerts:** Group continuous object presence into distinct visitor/vehicle sessions (a gap > 3 s ends presence; exit and re-entry create a new event). Raise rule-based alerts immediately on the triggering frame (e.g., loitering ≥ 60 s, blocked emergency exit ≥ 30 s) with a concrete recommendation. The LLM never decides alerts.
3. **Search & threshold replay:** Query indexed frames and events by time window, object type/attributes, or both (e.g., all truck events). Change the loitering threshold and replay the exact same frames to show how and why the resulting alerts change.

## Simple Architecture

```text
Telemetry + Frame Observations (JSON: simulated or preprocessed detections)
        │
        ▼
  [ingestion]   Validate schema, timezone-aware timestamps, upload size, order frames
        │
        ▼
  [detection]   Normalize objects, build one-line description per frame
        │
        ▼
   [events]     Track continuous presence per session (gap > 3 s splits visits)
        │
        ▼
   [rules]      Deterministic checks (loitering, blocked exit) on each frame as it arrives
        │
        ▼
  [storage]     SQLite with parameterized queries (frames, events, alerts, replay runs)
        │
        ├──▶ [api]    FastAPI endpoints (health, scenarios/ingest, replay, search, events, alerts, local-media* dev-only)
        │       │
        │       ▼
        │    [React + Vite + Tailwind Command Center]
        │    (Top nav: Overview · Video Intelligence · Investigations · Simulation Lab · AI Analyst)
        │    (Collapsible right panel: Incidents · Evidence · Quick Analyst — synced with AI Analyst tab)
        │
        └──▶ [agent]  Optional LangGraph + Gemini analyst (Milestone 5, read-only tools)
```

### Pipeline, Storage, and Alerting Choices
- **Pipeline:** Frames are replayed sequentially so each alert fires on the exact frame where a rule is met, matching real-time drone operation.
- **Storage:** SQLite keeps the prototype self-contained with zero external database setup. Because Render's free tier uses ephemeral disk, the database is recreated and seeded on startup; managed PostgreSQL is listed as a production next step.
- **Rate Limiting:** Both `/api/agent/*` and `/api/scenarios/ingest` use an in-memory per-client `SlidingWindowRateLimiter` (`AI_RATE_LIMIT_PER_MINUTE=10`, `INGEST_RATE_LIMIT_PER_MINUTE=10`). In a multi-instance production deployment, rate limiting should move to a shared store (e.g., Redis) or API gateway.
- **Contextual AI Memory:** `AnalystPanel` sends at most the last 8 prior `{role, content}` turns (`<= 1,000` chars each) to `POST /api/agent/ask` and clears history whenever `selectedScenario` changes. The backend treats prior turns strictly as *untrusted context* for resolving references and requires all factual claims to be re-verified via the four read-only tools (`search_events`, `get_evidence`, `summarize_scenario`, `get_security_rules`).
- **Rule Grounding:** `get_security_rules` reads live definitions, thresholds, object types, and zones directly from `app.rules.engine.RuleEngine` and computes per-scenario applicability so the analyst never equates zero alerts with zero configured rules or claims unsupported rules exist.
- **Alerting:** Alert decisions live purely in deterministic Python code with configurable thresholds (`LOITERING_THRESHOLD_SECONDS`, `BLOCKED_EXIT_THRESHOLD_SECONDS`, `PRESENCE_GAP_SECONDS`). This keeps behavior reproducible, testable, and auditable.
- **AI Sanity Check (Milestone 1):** Checked against the assignment requirements—no queue, vector DB, or microservice split is needed for a single-property prototype. One modular FastAPI + React container minimizes deployment failure modes and keeps interview explanations straightforward.
