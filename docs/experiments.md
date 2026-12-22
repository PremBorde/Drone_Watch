# Experiments (Simulated, Hand-Labelled)

> All counts below are **simulated** and generated directly by `backend/scripts/run_experiments.py`. No results were hand-edited or estimated.

## Experiment 1: Per-Frame Alerts vs. One Alert Per Incident

**Dataset:** 5 hand-labelled simulated visits at `main_gate` (1 frame/s):
- 2 normal brief visits: `25 s`, `45 s` (expected: 0 alerts)
- 3 suspicious loitering incidents: `65 s`, `85 s`, `105 s` (expected: 1 alert each = 3 total)
- Threshold: `60 s` (inclusive)

| Strategy | Total Alerts | Missed Incidents | False Alerts | Duplicate Alerts |
| --- | ---: | ---: | ---: | ---: |
| Naive per-frame alerting | 78 | 0 | 0 | 75 |
| Stateful once-per-incident (`RuleEngine`) | 3 | 0 | 0 | 0 |

**Takeaway:** Both strategies catch all 3 incidents with 0 false alerts, but naive per-frame alerting floods an operator with **75 duplicate alerts** for the same 3 incidents. Stateful per-visit deduplication fires once per incident on the exact frame where the threshold is reached.

---

## Experiment 2: Two Loitering Thresholds (Policy Trade-Off)

**Dataset:** 6 hand-labelled simulated visits (1 frame/s):
- 3 normal visits: `20 s`, `50 s`, `70 s` (borderline wait)
- 3 suspicious visits: `85 s` (midnight case), `95 s`, `120 s`

| Threshold | Total Alerts | Suspicious Caught (of 3) | Suspicious Missed (of 3) | Normal Flagged (of 3) | Normal Quiet (of 3) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `60 s` (stricter) | 4 | 3 | 0 | 1 | 2 |
| `90 s` (relaxed) | 2 | 2 | 1 | 0 | 3 |

**Takeaway:** This is a **policy trade-off**, not a model accuracy improvement.
- At **`60 s`**, all 3 suspicious visits are caught, at the cost of flagging 1 borderline normal visit (`70 s`).
- At **`90 s`**, all 3 normal visits stay quiet, but the `85 s` suspicious midnight visit is missed.
- Making the threshold configurable—and letting a reviewer replay the exact same frames—lets property owners choose their own balance between sensitivity and alert fatigue.

## Reviewer Live Input & Emergency Demo
- To test reviewer input: `POST /api/scenarios/ingest` accepts any new scenario JSON containing observations (and rejects prewritten alerts).
- Emergency scenario included by default: `sim-blocked-exit` (silver sedan passing through emergency exit = 0 alerts; white cargo van stationary 35 s = 1 critical alert at 30 s).
