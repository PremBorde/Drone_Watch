"""Deterministic security and safety alert rules.

The LLM never decides alerts. Every alert is raised on the exact frame that meets
the rule threshold, once per visit, with a concrete recommendation.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from app.events.tracker import TrackedEvent

VEHICLE_TYPES = frozenset({"truck", "car", "van", "motorcycle"})
EMERGENCY_EXIT_ZONES = frozenset({"emergency_exit", "fire_exit", "emergency_lane"})


def get_implemented_security_rules(
    loitering_threshold_seconds: int = 60,
    blocked_exit_threshold_seconds: int = 30,
    presence_gap_seconds: int = 3,
) -> dict[str, object]:
    """Return authoritative definitions of the deterministic rules implemented by RuleEngine.

    Derived directly from module constants and active threshold settings so the AI Analyst
    always reports the real rule engine behavior without maintaining a separate copy.
    """
    return {
        "rule_engine_source": "app.rules.engine.RuleEngine",
        "session_tracking": {
            "presence_gap_seconds": presence_gap_seconds,
            "behavior": (
                f"Continuous presence is split into a new visit event when the gap between "
                f"consecutive observations exceeds {presence_gap_seconds}s."
            ),
        },
        "implemented_rules": [
            {
                "rule_name": "loitering",
                "severity": "high",
                "object_types": ["person"],
                "zones": "any_zone",
                "threshold_seconds": loitering_threshold_seconds,
                "comparison": "observed_dwell_seconds >= threshold_seconds (inclusive)",
                "deduplication": "once_per_visit_event",
                "description": (
                    f"Triggers when a person remains continuously present in a zone for "
                    f">= {loitering_threshold_seconds}s (once per visit event)."
                ),
            },
            {
                "rule_name": "blocked_emergency_exit",
                "severity": "critical",
                "object_types": sorted(VEHICLE_TYPES),
                "zones": sorted(EMERGENCY_EXIT_ZONES),
                "threshold_seconds": blocked_exit_threshold_seconds,
                "comparison": "stationary_seconds >= threshold_seconds (inclusive)",
                "deduplication": "once_per_visit_event",
                "description": (
                    f"Triggers when a vehicle ({', '.join(sorted(VEHICLE_TYPES))}) remains "
                    f"stationary inside a marked emergency exit zone "
                    f"({', '.join(sorted(EMERGENCY_EXIT_ZONES))}) for "
                    f">= {blocked_exit_threshold_seconds}s. Passing through does not alert."
                ),
            },
        ],
        "scope_note": (
            "Only the rules listed in implemented_rules exist in this prototype. "
            "Other rules (such as unauthorized intrusion, restricted-zone breach, license-plate "
            "recognition, or weapon detection) are NOT implemented."
        ),
    }


@dataclass(frozen=True)
class AlertRecord:
    """Alert generated deterministically when a rule threshold is satisfied."""

    alert_id: str
    scenario_id: str
    event_id: str
    rule_name: str
    severity: str
    triggered_frame_id: str
    triggered_at: datetime
    zone: str
    object_type: str
    dwell_seconds: float
    threshold_seconds: int
    title: str
    message: str
    recommendation: str
    uncertainty_note: str


class RuleEngine:
    """Evaluates deterministic rules incrementally per frame."""

    def __init__(
        self,
        scenario_id: str,
        loitering_threshold_seconds: int = 60,
        blocked_exit_threshold_seconds: int = 30,
    ) -> None:
        self.scenario_id = scenario_id
        self.loitering_threshold_seconds = loitering_threshold_seconds
        self.blocked_exit_threshold_seconds = blocked_exit_threshold_seconds
        self._fired: set[tuple[str, str]] = set()
        self._seq = 0
        self.alerts: list[AlertRecord] = []

    def evaluate_event(
        self,
        event: TrackedEvent,
        frame_id: str,
        timestamp: datetime,
    ) -> list[AlertRecord]:
        """Evaluate rules for a single event on the current frame."""
        new_alerts: list[AlertRecord] = []

        # Rule 1: Person loitering (inclusive threshold, once per visit)
        if event.object_type == "person":
            dwell = event.observed_dwell_seconds
            rule_key = (event.event_id, "loitering")
            if dwell >= self.loitering_threshold_seconds and rule_key not in self._fired:
                self._fired.add(rule_key)
                self._seq += 1
                zone_label = event.zone.replace("_", " ")
                alert = AlertRecord(
                    alert_id=f"{self.scenario_id}-al-{self._seq:04d}",
                    scenario_id=self.scenario_id,
                    event_id=event.event_id,
                    rule_name="loitering",
                    severity="high",
                    triggered_frame_id=frame_id,
                    triggered_at=timestamp,
                    zone=event.zone,
                    object_type=event.object_type,
                    dwell_seconds=dwell,
                    threshold_seconds=self.loitering_threshold_seconds,
                    title=f"Person loitering at {zone_label}",
                    message=(
                        f"Person remained at {zone_label} for {dwell:.0f}s "
                        f"(threshold: {self.loitering_threshold_seconds}s)."
                    ),
                    recommendation=(
                        f"Dispatch on-site security to verify the individual at {zone_label} "
                        "and review frames around the trigger timestamp."
                    ),
                    uncertainty_note=(
                        "Presence is inferred from continuous frame observations; "
                        "track IDs do not prove identity across separate visits."
                    ),
                )
                self.alerts.append(alert)
                new_alerts.append(alert)

        # Rule 2: Blocked emergency exit (stationary vehicle >= threshold, once per visit)
        if (
            event.object_type in VEHICLE_TYPES
            and event.zone in EMERGENCY_EXIT_ZONES
            and event.last_stationary_time is not None
        ):
            stationary_dur = event.stationary_seconds
            rule_key = (event.event_id, "blocked_emergency_exit")
            if (
                stationary_dur >= self.blocked_exit_threshold_seconds
                and rule_key not in self._fired
            ):
                self._fired.add(rule_key)
                self._seq += 1
                zone_label = event.zone.replace("_", " ")
                vehicle_desc = (
                    " ".join(p for p in (event.color, event.model) if p) or event.object_type
                )
                alert = AlertRecord(
                    alert_id=f"{self.scenario_id}-al-{self._seq:04d}",
                    scenario_id=self.scenario_id,
                    event_id=event.event_id,
                    rule_name="blocked_emergency_exit",
                    severity="critical",
                    triggered_frame_id=frame_id,
                    triggered_at=timestamp,
                    zone=event.zone,
                    object_type=event.object_type,
                    dwell_seconds=stationary_dur,
                    threshold_seconds=self.blocked_exit_threshold_seconds,
                    title=f"Blocked emergency exit ({zone_label})",
                    message=(
                        f"{vehicle_desc} stationary in {zone_label} for "
                        f"{stationary_dur:.0f}s "
                        f"(threshold: {self.blocked_exit_threshold_seconds}s)."
                    ),
                    recommendation=(
                        f"Contact driver or property manager immediately to clear {zone_label}; "
                        "confirm exit lane is unobstructed before closing the alert."
                    ),
                    uncertainty_note=(
                        f"Vehicle attributes matched from {event.label_source} labels; "
                        "verify plate/identity directly on site."
                    ),
                )
                self.alerts.append(alert)
                new_alerts.append(alert)

        return new_alerts
