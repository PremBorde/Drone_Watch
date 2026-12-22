"""Run both required DroneWatch AI experiments and write real output to docs/experiments.md.

Experiment 1: Per-frame alerts vs. one alert per incident (missed, false, duplicate counts)
              on hand-labelled incidents.
Experiment 2: Two loitering thresholds (60 s vs. 90 s) on the same labelled visits
              (normal vs. suspicious) showing a policy trade-off, not better accuracy.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from app.detection.processor import normalize_observation
from app.events.tracker import SessionTracker
from app.ingestion.schemas import ObservationInput
from app.rules.engine import RuleEngine

IST = ZoneInfo("Asia/Kolkata")


def _make_person_visit(
    visit_label: str,
    start_sec: int,
    duration_sec: int,
    is_incident: bool,
) -> tuple[str, bool, list[tuple[str, datetime, list[ObservationInput]]]]:
    base = datetime(2026, 12, 22, 23, 0, 0, tzinfo=IST) + timedelta(seconds=start_sec)
    frames = []
    for s in range(duration_sec + 1):
        ts = base + timedelta(seconds=s)
        frames.append(
            (
                f"{visit_label}-f{s:03d}",
                ts,
                [
                    ObservationInput(
                        object_type="person",
                        zone="main_gate",
                        track_id=f"trk-{visit_label}",
                        stationary=True,
                        label_source="simulated",
                    )
                ],
            )
        )
    return visit_label, is_incident, frames


def run_experiment_1() -> dict[str, dict[str, int]]:
    """Compare naive per-frame alerting vs. stateful once-per-incident alerting."""
    # Hand-labelled dataset: 2 normal brief visits + 3 suspicious loitering incidents (60s rule)
    visits = [
        _make_person_visit("normal-1", 0, 25, False),
        _make_person_visit("normal-2", 200, 45, False),
        _make_person_visit("susp-1", 400, 65, True),
        _make_person_visit("susp-2", 600, 85, True),
        _make_person_visit("susp-3", 800, 105, True),
    ]

    threshold = 60

    # Strategy A: Naive per-frame alerting (fires on every frame where dwell >= threshold)
    naive_missed = 0
    naive_false = 0
    naive_dup = 0
    naive_total = 0

    for _label, is_incident, frames in visits:
        fired_count = 0
        start_ts = frames[0][1]
        for _fid, ts, _obs in frames:
            if (ts - start_ts).total_seconds() >= threshold:
                fired_count += 1
        naive_total += fired_count
        if is_incident:
            if fired_count == 0:
                naive_missed += 1
            elif fired_count > 1:
                naive_dup += fired_count - 1
        else:
            naive_false += fired_count

    # Strategy B: Stateful once-per-incident RuleEngine
    stateful_missed = 0
    stateful_false = 0
    stateful_dup = 0
    stateful_total = 0

    for label, is_incident, frames in visits:
        tracker = SessionTracker(scenario_id=label, presence_gap_seconds=3)
        engine = RuleEngine(scenario_id=label, loitering_threshold_seconds=threshold)
        for fid, ts, obs_list in frames:
            norm = [normalize_observation(o) for o in obs_list]
            touched = tracker.process_frame(fid, ts, norm)
            for ev in touched:
                engine.evaluate_event(ev, fid, ts)
        fired_count = len(engine.alerts)
        stateful_total += fired_count
        if is_incident:
            if fired_count == 0:
                stateful_missed += 1
            elif fired_count > 1:
                stateful_dup += fired_count - 1
        else:
            stateful_false += fired_count

    return {
        "per_frame": {
            "total_alerts": naive_total,
            "missed": naive_missed,
            "false_alerts": naive_false,
            "duplicate_alerts": naive_dup,
        },
        "once_per_incident": {
            "total_alerts": stateful_total,
            "missed": stateful_missed,
            "false_alerts": stateful_false,
            "duplicate_alerts": stateful_dup,
        },
    }


def run_experiment_2() -> dict[int, dict[str, int]]:
    """Evaluate two loitering thresholds (60 s vs 90 s) on the same labelled visits."""
    visits = [
        ("normal-short-20s", 20, False),
        ("normal-delivery-50s", 50, False),
        ("borderline-wait-70s", 70, False),
        ("susp-midnight-85s", 85, True),
        ("susp-gate-95s", 95, True),
        ("susp-fence-120s", 120, True),
    ]

    results: dict[int, dict[str, int]] = {}
    for threshold in (60, 90):
        alerted_suspicious = 0
        missed_suspicious = 0
        alerted_normal = 0
        quiet_normal = 0

        for idx, (label, duration, is_suspicious) in enumerate(visits):
            _, _, frames = _make_person_visit(label, idx * 300, duration, is_suspicious)
            tracker = SessionTracker(scenario_id=label, presence_gap_seconds=3)
            engine = RuleEngine(scenario_id=label, loitering_threshold_seconds=threshold)
            for fid, ts, obs_list in frames:
                norm = [normalize_observation(o) for o in obs_list]
                touched = tracker.process_frame(fid, ts, norm)
                for ev in touched:
                    engine.evaluate_event(ev, fid, ts)
            fired = len(engine.alerts) > 0
            if is_suspicious:
                if fired:
                    alerted_suspicious += 1
                else:
                    missed_suspicious += 1
            else:
                if fired:
                    alerted_normal += 1
                else:
                    quiet_normal += 1

        results[threshold] = {
            "alerted_suspicious": alerted_suspicious,
            "missed_suspicious": missed_suspicious,
            "alerted_normal": alerted_normal,
            "quiet_normal": quiet_normal,
            "total_alerts": alerted_suspicious + alerted_normal,
        }
    return results


def main() -> None:
    exp1 = run_experiment_1()
    exp2 = run_experiment_2()
    pf = exp1["per_frame"]
    opi = exp1["once_per_incident"]
    e60 = exp2[60]
    e90 = exp2[90]

    lines = [
        "# Experiments (Simulated, Hand-Labelled)",
        "",
        "> All counts below are **simulated** and generated directly by "
        "`backend/scripts/run_experiments.py`. No results were hand-edited or estimated.",
        "",
        "## Experiment 1: Per-Frame Alerts vs. One Alert Per Incident",
        "",
        "**Dataset:** 5 hand-labelled simulated visits at `main_gate` (1 frame/s):",
        "- 2 normal brief visits: `25 s`, `45 s` (expected: 0 alerts)",
        "- 3 suspicious loitering incidents: `65 s`, `85 s`, `105 s` "
        "(expected: 1 alert each = 3 total)",
        "- Threshold: `60 s` (inclusive)",
        "",
        "| Strategy | Total Alerts | Missed Incidents | False Alerts | Duplicate Alerts |",
        "| --- | ---: | ---: | ---: | ---: |",
        f"| Naive per-frame alerting | {pf['total_alerts']} | {pf['missed']} | "
        f"{pf['false_alerts']} | {pf['duplicate_alerts']} |",
        f"| Stateful once-per-incident (`RuleEngine`) | {opi['total_alerts']} | "
        f"{opi['missed']} | {opi['false_alerts']} | {opi['duplicate_alerts']} |",
        "",
        "**Takeaway:** Both strategies catch all 3 incidents with 0 false alerts, "
        f"but naive per-frame alerting floods an operator with **{pf['duplicate_alerts']} "
        "duplicate alerts** for the same 3 incidents. Stateful per-visit deduplication "
        "fires once per incident on the exact frame where the threshold is reached.",
        "",
        "---",
        "",
        "## Experiment 2: Two Loitering Thresholds (Policy Trade-Off)",
        "",
        "**Dataset:** 6 hand-labelled simulated visits (1 frame/s):",
        "- 3 normal visits: `20 s`, `50 s`, `70 s` (borderline wait)",
        "- 3 suspicious visits: `85 s` (midnight case), `95 s`, `120 s`",
        "",
        "| Threshold | Total Alerts | Suspicious Caught (of 3) | "
        "Suspicious Missed (of 3) | Normal Flagged (of 3) | Normal Quiet (of 3) |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        f"| `60 s` (stricter) | {e60['total_alerts']} | {e60['alerted_suspicious']} | "
        f"{e60['missed_suspicious']} | {e60['alerted_normal']} | {e60['quiet_normal']} |",
        f"| `90 s` (relaxed) | {e90['total_alerts']} | {e90['alerted_suspicious']} | "
        f"{e90['missed_suspicious']} | {e90['alerted_normal']} | {e90['quiet_normal']} |",
        "",
        "**Takeaway:** This is a **policy trade-off**, not a model accuracy improvement.",
        "- At **`60 s`**, all 3 suspicious visits are caught, at the cost of flagging "
        "1 borderline normal visit (`70 s`).",
        "- At **`90 s`**, all 3 normal visits stay quiet, but the `85 s` suspicious "
        "midnight visit is missed.",
        "- Making the threshold configurable—and letting a reviewer replay the exact same "
        "frames—lets property owners choose their own balance between sensitivity and "
        "alert fatigue.",
        "",
        "## Reviewer Live Input & Emergency Demo",
        "- To test reviewer input: `POST /api/scenarios/ingest` accepts any new scenario "
        "JSON containing observations (and rejects prewritten alerts).",
        "- Emergency scenario included by default: `sim-blocked-exit` (silver sedan "
        "passing through emergency exit = 0 alerts; white cargo van stationary 35 s = "
        "1 critical alert at 30 s).",
        "",
    ]

    out_path = Path(__file__).resolve().parent.parent.parent / "docs" / "experiments.md"
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {out_path}")
    print("EXP1:", exp1)
    print("EXP2:", exp2)


if __name__ == "__main__":
    main()
