"""Deterministic simulated drone scenarios (labeled source='simulated').

Scenarios cover:
1. Blue Ford F150 entering twice today (two separate visits, cross-visit context).
2. Person loitering near main gate across midnight (23:59:45 to 00:01:10 Asia/Kolkata).
3. Blocked emergency exit (35 s stationary vehicle) + passing-through vehicle (no alert).
4. Mixed patrol with empty frames, multiple objects, gap > 3 s split, and missing telemetry.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.ingestion.schemas import FrameInput, ObservationInput, ScenarioInput, Telemetry

IST = ZoneInfo("Asia/Kolkata")


def build_blue_ford_twice_scenario() -> ScenarioInput:
    """Two separate visits by a blue Ford F150 truck on the same day."""
    frames: list[FrameInput] = []
    # Visit 1: 09:10:00 -> 09:10:08 (1 frame every 2 s, <= 3 s gap => 1 continuous visit)
    t1 = datetime(2026, 12, 22, 9, 10, 0, tzinfo=IST)
    for i in range(5):
        ts = t1 + timedelta(seconds=i * 2)
        frames.append(
            FrameInput(
                frame_id=f"f150-v1-{i:03d}",
                timestamp=ts,
                camera_id="drone-01",
                location="main_gate",
                telemetry=Telemetry(altitude_m=22, battery_pct=94 - i * 0.1, heading_deg=180),
                observations=[
                    ObservationInput(
                        object_type="truck",
                        zone="main_gate",
                        track_id="trk-f150-am",
                        color="blue",
                        model="Ford F150",
                        stationary=(i in (1, 2, 3)),
                        confidence=0.92,
                        label_source="simulated",
                    )
                ],
            )
        )

    # Empty patrol frame between visits
    frames.append(
        FrameInput(
            frame_id="f150-gap-001",
            timestamp=datetime(2026, 12, 22, 12, 0, 0, tzinfo=IST),
            camera_id="drone-01",
            location="main_gate",
            telemetry=Telemetry(altitude_m=24, battery_pct=88, heading_deg=175),
            observations=[],
        )
    )

    # Visit 2: 16:40:00 -> 16:40:06 (1 frame every 2 s, <= 3 s gap => 1 continuous visit)
    t2 = datetime(2026, 12, 22, 16, 40, 0, tzinfo=IST)
    for i in range(4):
        ts = t2 + timedelta(seconds=i * 2)
        frames.append(
            FrameInput(
                frame_id=f"f150-v2-{i:03d}",
                timestamp=ts,
                camera_id="drone-01",
                location="main_gate",
                telemetry=Telemetry(altitude_m=21, battery_pct=79 - i * 0.1, heading_deg=182),
                observations=[
                    ObservationInput(
                        object_type="truck",
                        zone="main_gate",
                        track_id="trk-f150-pm",
                        color="blue",
                        model="Ford F150",
                        stationary=(i in (1, 2)),
                        confidence=0.91,
                        label_source="simulated",
                    )
                ],
            )
        )

    return ScenarioInput(
        scenario_id="sim-blue-f150-twice",
        name="Blue Ford F150 — Two Visits Today",
        description=(
            "Simulated patrol showing a blue Ford F150 truck entering twice on the same day "
            "with an empty midday frame between visits."
        ),
        source="simulated",
        timezone="Asia/Kolkata",
        frames=frames,
    )


def build_midnight_loitering_scenario() -> ScenarioInput:
    """Person at main gate, 1 frame/s from 23:59:45 to 00:01:10 Asia/Kolkata (86 frames, 85 s)."""
    start = datetime(2026, 12, 22, 23, 59, 45, tzinfo=IST)
    frames: list[FrameInput] = []
    for sec in range(86):  # 0..85 inclusive => 23:59:45..00:01:10
        ts = start + timedelta(seconds=sec)
        # Include one frame with missing telemetry to exercise fallback formatting
        telemetry = (
            None
            if sec == 42
            else Telemetry(altitude_m=18, battery_pct=round(82 - sec * 0.05, 1), heading_deg=90)
        )
        frames.append(
            FrameInput(
                frame_id=f"mid-{sec:03d}",
                timestamp=ts,
                camera_id="drone-01",
                location="main_gate",
                telemetry=telemetry,
                observations=[
                    ObservationInput(
                        object_type="person",
                        zone="main_gate",
                        track_id="trk-mid-01",
                        stationary=True,
                        confidence=0.89,
                        label_source="simulated",
                    )
                ],
            )
        )

    return ScenarioInput(
        scenario_id="sim-midnight-loitering",
        name="Midnight Loitering — Main Gate",
        description=(
            "Simulated 1 fps sequence crossing midnight (23:59:45 to 00:01:10 Asia/Kolkata). "
            "Observed dwell is 85 s; triggers one loitering alert at 00:00:45 at 60 s threshold."
        ),
        source="simulated",
        timezone="Asia/Kolkata",
        frames=frames,
    )


def build_blocked_emergency_exit_scenario() -> ScenarioInput:
    """One vehicle passing through (no alert) and one stationary 35 s (1 alert)."""
    frames: list[FrameInput] = []

    # Vehicle A passes through emergency_exit moving (15 s total, never stationary)
    t_pass = datetime(2026, 12, 22, 14, 0, 0, tzinfo=IST)
    for sec in range(0, 16, 1):
        frames.append(
            FrameInput(
                frame_id=f"exit-pass-{sec:03d}",
                timestamp=t_pass + timedelta(seconds=sec),
                camera_id="drone-01",
                location="emergency_exit",
                telemetry=Telemetry(altitude_m=20, battery_pct=75, heading_deg=270),
                observations=[
                    ObservationInput(
                        object_type="car",
                        zone="emergency_exit",
                        track_id="trk-pass-01",
                        color="silver",
                        model="sedan",
                        stationary=False,
                        confidence=0.87,
                        label_source="simulated",
                    )
                ],
            )
        )

    # Vehicle B stops and blocks emergency_exit for 35 s (triggers at 30 s)
    t_block = datetime(2026, 12, 22, 14, 5, 0, tzinfo=IST)
    for sec in range(0, 36, 1):
        frames.append(
            FrameInput(
                frame_id=f"exit-block-{sec:03d}",
                timestamp=t_block + timedelta(seconds=sec),
                camera_id="drone-01",
                location="emergency_exit",
                telemetry=Telemetry(altitude_m=19, battery_pct=74, heading_deg=268),
                observations=[
                    ObservationInput(
                        object_type="van",
                        zone="emergency_exit",
                        track_id="trk-block-01",
                        color="white",
                        model="cargo van",
                        stationary=True,
                        confidence=0.93,
                        label_source="simulated",
                    )
                ],
            )
        )

    return ScenarioInput(
        scenario_id="sim-blocked-exit",
        name="Emergency Exit — Pass-Through vs Blocked",
        description=(
            "Simulated safety scenario: a silver sedan passes through the emergency exit "
            "(no alert), followed by a white cargo van stationary for 35 s (alert at 30 s)."
        ),
        source="simulated",
        timezone="Asia/Kolkata",
        frames=frames,
    )


def build_mixed_patrol_scenario() -> ScenarioInput:
    """Multi-object frame, empty frame, and a 5 s gap splitting one track into two visits."""
    base = datetime(2026, 12, 22, 18, 20, 0, tzinfo=IST)
    frames: list[FrameInput] = [
        # Empty frame
        FrameInput(
            frame_id="mix-000",
            timestamp=base,
            camera_id="drone-01",
            location="courtyard",
            telemetry=Telemetry(altitude_m=25, battery_pct=70, heading_deg=45),
            observations=[],
        ),
        # Multi-object frame (person + car)
        FrameInput(
            frame_id="mix-001",
            timestamp=base + timedelta(seconds=2),
            camera_id="drone-01",
            location="courtyard",
            telemetry=Telemetry(altitude_m=25, battery_pct=70, heading_deg=45),
            observations=[
                ObservationInput(
                    object_type="person",
                    zone="courtyard",
                    track_id="trk-p-mix",
                    stationary=True,
                    confidence=0.88,
                    label_source="simulated",
                ),
                ObservationInput(
                    object_type="car",
                    zone="parking_lot",
                    track_id="trk-c-mix",
                    color="red",
                    model="hatchback",
                    stationary=True,
                    confidence=0.90,
                    label_source="simulated",
                ),
            ],
        ),
        # Person still there (2 s gap -> same visit)
        FrameInput(
            frame_id="mix-002",
            timestamp=base + timedelta(seconds=4),
            camera_id="drone-01",
            location="courtyard",
            telemetry=Telemetry(altitude_m=25, battery_pct=70, heading_deg=45),
            observations=[
                ObservationInput(
                    object_type="person",
                    zone="courtyard",
                    track_id="trk-p-mix",
                    stationary=True,
                    confidence=0.88,
                    label_source="simulated",
                )
            ],
        ),
        # 5 s gap (> 3 s cutoff) -> new visit event for person
        FrameInput(
            frame_id="mix-003",
            timestamp=base + timedelta(seconds=9),
            camera_id="drone-01",
            location="courtyard",
            telemetry=None,
            observations=[
                ObservationInput(
                    object_type="person",
                    zone="courtyard",
                    track_id="trk-p-mix",
                    stationary=True,
                    confidence=0.86,
                    label_source="simulated",
                )
            ],
        ),
    ]
    return ScenarioInput(
        scenario_id="sim-mixed-patrol",
        name="Mixed Patrol — Multi-Object & Gap Split",
        description=(
            "Simulated patrol exercising empty frames, multiple objects in one frame, "
            "missing telemetry, and a 5 s presence gap splitting visits."
        ),
        source="simulated",
        timezone="Asia/Kolkata",
        frames=frames,
    )


def get_default_simulated_scenarios() -> list[ScenarioInput]:
    """Return all default simulated scenarios seeded on startup."""
    return [
        build_blue_ford_twice_scenario(),
        build_midnight_loitering_scenario(),
        build_blocked_emergency_exit_scenario(),
        build_mixed_patrol_scenario(),
    ]
