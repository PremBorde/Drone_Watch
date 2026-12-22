"""Parameterized SQLite storage for frames, observations, events, alerts, and replays."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

from app.events.tracker import TrackedEvent
from app.rules.engine import AlertRecord

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS scenarios (
    scenario_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL,
    timezone TEXT NOT NULL,
    frame_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS frames (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scenario_id TEXT NOT NULL,
    frame_id TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    timestamp_epoch REAL NOT NULL,
    camera_id TEXT NOT NULL,
    location TEXT NOT NULL,
    telemetry_json TEXT,
    description TEXT NOT NULL,
    observation_count INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL,
    UNIQUE(scenario_id, frame_id),
    FOREIGN KEY(scenario_id) REFERENCES scenarios(scenario_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_frames_time ON frames(timestamp_epoch);
CREATE INDEX IF NOT EXISTS idx_frames_scenario ON frames(scenario_id);

CREATE TABLE IF NOT EXISTS observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scenario_id TEXT NOT NULL,
    frame_id TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    timestamp_epoch REAL NOT NULL,
    object_type TEXT NOT NULL,
    zone TEXT NOT NULL,
    track_id TEXT,
    color TEXT,
    model TEXT,
    stationary INTEGER NOT NULL DEFAULT 1,
    confidence REAL,
    notes TEXT,
    label_source TEXT NOT NULL,
    display_label TEXT NOT NULL,
    bbox_norm_json TEXT,
    UNIQUE(scenario_id, frame_id, object_type, zone, track_id, color, model),
    FOREIGN KEY(scenario_id) REFERENCES scenarios(scenario_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_obs_obj ON observations(object_type);
CREATE INDEX IF NOT EXISTS idx_obs_zone ON observations(zone);
CREATE INDEX IF NOT EXISTS idx_obs_time ON observations(timestamp_epoch);

CREATE TABLE IF NOT EXISTS events (
    event_id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    object_type TEXT NOT NULL,
    zone TEXT NOT NULL,
    track_id TEXT,
    color TEXT,
    model TEXT,
    label_source TEXT NOT NULL,
    start_time TEXT NOT NULL,
    start_epoch REAL NOT NULL,
    last_seen_time TEXT NOT NULL,
    last_seen_epoch REAL NOT NULL,
    first_frame_id TEXT NOT NULL,
    last_frame_id TEXT NOT NULL,
    frame_count INTEGER NOT NULL,
    observed_dwell_seconds REAL NOT NULL,
    stationary_seconds REAL NOT NULL,
    ever_moving INTEGER NOT NULL DEFAULT 0,
    visit_number_today INTEGER NOT NULL DEFAULT 1,
    context_note TEXT NOT NULL,
    FOREIGN KEY(scenario_id) REFERENCES scenarios(scenario_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_events_obj ON events(object_type);
CREATE INDEX IF NOT EXISTS idx_events_time ON events(start_epoch, last_seen_epoch);

CREATE TABLE IF NOT EXISTS alerts (
    alert_id TEXT PRIMARY KEY,
    scenario_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    rule_name TEXT NOT NULL,
    severity TEXT NOT NULL,
    triggered_frame_id TEXT NOT NULL,
    triggered_at TEXT NOT NULL,
    triggered_epoch REAL NOT NULL,
    zone TEXT NOT NULL,
    object_type TEXT NOT NULL,
    dwell_seconds REAL NOT NULL,
    threshold_seconds INTEGER NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    recommendation TEXT NOT NULL,
    uncertainty_note TEXT NOT NULL,
    FOREIGN KEY(scenario_id) REFERENCES scenarios(scenario_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_alerts_rule ON alerts(rule_name);
CREATE INDEX IF NOT EXISTS idx_alerts_time ON alerts(triggered_epoch);

CREATE TABLE IF NOT EXISTS replay_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scenario_id TEXT,
    loitering_threshold_seconds INTEGER NOT NULL,
    blocked_exit_threshold_seconds INTEGER NOT NULL,
    presence_gap_seconds INTEGER NOT NULL,
    alert_count INTEGER NOT NULL,
    summary_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


class Database:
    """Thin SQLite wrapper enforcing parameterized queries."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.init_schema()

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(SCHEMA_SQL)
            # Additive migration for existing DB files without bbox_norm_json
            cols = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(observations)").fetchall()
            }
            if "bbox_norm_json" not in cols:
                conn.execute("ALTER TABLE observations ADD COLUMN bbox_norm_json TEXT")

    def scenario_exists(self, scenario_id: str) -> bool:
        with self.connect() as conn:
            row = conn.execute(
                "SELECT 1 FROM scenarios WHERE scenario_id = ?",
                (scenario_id,),
            ).fetchone()
            return row is not None

    def count_scenarios(self) -> int:
        with self.connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM scenarios").fetchone()
            return int(row["cnt"]) if row else 0

    def upsert_scenario(
        self,
        scenario_id: str,
        name: str,
        description: str,
        source: str,
        timezone: str,
        frame_count: int,
        created_at: str,
    ) -> None:
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO scenarios (
                    scenario_id, name, description, source, timezone, frame_count, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(scenario_id) DO UPDATE SET
                    name = excluded.name,
                    description = excluded.description,
                    source = excluded.source,
                    timezone = excluded.timezone,
                    frame_count = excluded.frame_count
                """,
                (scenario_id, name, description, source, timezone, frame_count, created_at),
            )

    def clear_derived_for_scenario(self, scenario_id: str) -> None:
        with self.connect() as conn:
            conn.execute("DELETE FROM alerts WHERE scenario_id = ?", (scenario_id,))
            conn.execute("DELETE FROM events WHERE scenario_id = ?", (scenario_id,))

    def insert_frame_if_new(
        self,
        scenario_id: str,
        frame_id: str,
        timestamp: str,
        timestamp_epoch: float,
        camera_id: str,
        location: str,
        telemetry: dict[str, Any] | None,
        description: str,
        observation_count: int,
        source: str,
    ) -> bool:
        """Insert frame row; returns True if inserted, False if already existed."""
        with self.connect() as conn:
            cursor = conn.execute(
                """
                INSERT OR IGNORE INTO frames (
                    scenario_id, frame_id, timestamp, timestamp_epoch, camera_id,
                    location, telemetry_json, description, observation_count, source
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    scenario_id,
                    frame_id,
                    timestamp,
                    timestamp_epoch,
                    camera_id,
                    location,
                    json.dumps(telemetry) if telemetry is not None else None,
                    description,
                    observation_count,
                    source,
                ),
            )
            return cursor.rowcount > 0

    def insert_observation_if_new(
        self,
        scenario_id: str,
        frame_id: str,
        timestamp: str,
        timestamp_epoch: float,
        object_type: str,
        zone: str,
        track_id: str | None,
        color: str | None,
        model: str | None,
        stationary: bool,
        confidence: float | None,
        notes: str | None,
        label_source: str,
        display_label: str,
    ) -> bool:
        with self.connect() as conn:
            cursor = conn.execute(
                """
                INSERT OR IGNORE INTO observations (
                    scenario_id, frame_id, timestamp, timestamp_epoch,
                    object_type, zone, track_id, color, model, stationary,
                    confidence, notes, label_source, display_label
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    scenario_id,
                    frame_id,
                    timestamp,
                    timestamp_epoch,
                    object_type,
                    zone,
                    track_id or "",
                    color or "",
                    model or "",
                    1 if stationary else 0,
                    confidence,
                    notes,
                    label_source,
                    display_label,
                ),
            )
            return cursor.rowcount > 0

    def insert_frames_and_observations_batch(
        self,
        frame_rows: list[tuple[Any, ...]],
        observation_rows: list[tuple[Any, ...]],
    ) -> tuple[int, int, int]:
        """Insert all frames and observations atomically in ONE SQLite transaction (WAL disabled).

        Uses parameterized INSERT OR IGNORE statements so duplicate prevention and
        per-row insertion counts remain exact. Any exception rolls back the entire batch.
        Returns (frames_inserted, frames_skipped_duplicate, observations_inserted).
        """
        frames_inserted = 0
        frames_skipped = 0
        observations_inserted = 0

        with self.connect() as conn:
            for row in frame_rows:
                cursor = conn.execute(
                    """
                    INSERT OR IGNORE INTO frames (
                        scenario_id, frame_id, timestamp, timestamp_epoch, camera_id,
                        location, telemetry_json, description, observation_count, source
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    row,
                )
                if cursor.rowcount > 0:
                    frames_inserted += 1
                else:
                    frames_skipped += 1

            for row in observation_rows:
                if len(row) == 14:
                    row = (*row, None)
                cursor = conn.execute(
                    """
                    INSERT OR IGNORE INTO observations (
                        scenario_id, frame_id, timestamp, timestamp_epoch,
                        object_type, zone, track_id, color, model, stationary,
                        confidence, notes, label_source, display_label, bbox_norm_json
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    row,
                )
                if cursor.rowcount > 0:
                    observations_inserted += 1

        return (frames_inserted, frames_skipped, observations_inserted)

    def save_events_and_alerts(
        self,
        events: list[TrackedEvent],
        alerts: list[AlertRecord],
    ) -> None:
        with self.connect() as conn:
            for ev in events:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO events (
                        event_id, scenario_id, object_type, zone, track_id, color, model,
                        label_source, start_time, start_epoch, last_seen_time, last_seen_epoch,
                        first_frame_id, last_frame_id, frame_count, observed_dwell_seconds,
                        stationary_seconds, ever_moving, visit_number_today, context_note
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        ev.event_id,
                        ev.scenario_id,
                        ev.object_type,
                        ev.zone,
                        ev.track_id,
                        ev.color,
                        ev.model,
                        ev.label_source,
                        ev.start_time.isoformat(),
                        ev.start_time.timestamp(),
                        ev.last_seen_time.isoformat(),
                        ev.last_seen_time.timestamp(),
                        ev.first_frame_id,
                        ev.last_frame_id,
                        ev.frame_count,
                        ev.observed_dwell_seconds,
                        ev.stationary_seconds,
                        1 if ev.ever_moving else 0,
                        ev.visit_number_today,
                        ev.context_note,
                    ),
                )
            for al in alerts:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO alerts (
                        alert_id, scenario_id, event_id, rule_name, severity,
                        triggered_frame_id, triggered_at, triggered_epoch, zone,
                        object_type, dwell_seconds, threshold_seconds,
                        title, message, recommendation, uncertainty_note
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        al.alert_id,
                        al.scenario_id,
                        al.event_id,
                        al.rule_name,
                        al.severity,
                        al.triggered_frame_id,
                        al.triggered_at.isoformat(),
                        al.triggered_at.timestamp(),
                        al.zone,
                        al.object_type,
                        al.dwell_seconds,
                        al.threshold_seconds,
                        al.title,
                        al.message,
                        al.recommendation,
                        al.uncertainty_note,
                    ),
                )

    def record_replay_run(
        self,
        scenario_id: str | None,
        loitering_threshold_seconds: int,
        blocked_exit_threshold_seconds: int,
        presence_gap_seconds: int,
        alert_count: int,
        summary: dict[str, Any],
        created_at: str,
    ) -> None:
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO replay_runs (
                    scenario_id, loitering_threshold_seconds,
                    blocked_exit_threshold_seconds, presence_gap_seconds,
                    alert_count, summary_json, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    scenario_id,
                    loitering_threshold_seconds,
                    blocked_exit_threshold_seconds,
                    presence_gap_seconds,
                    alert_count,
                    json.dumps(summary),
                    created_at,
                ),
            )

    def list_scenarios(self) -> list[dict[str, Any]]:
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT s.*,
                    (SELECT COUNT(*) FROM frames f
                        WHERE f.scenario_id = s.scenario_id) AS stored_frames,
                    (SELECT COUNT(*) FROM events e
                        WHERE e.scenario_id = s.scenario_id) AS event_count,
                    (SELECT COUNT(*) FROM alerts a
                        WHERE a.scenario_id = s.scenario_id) AS alert_count
                FROM scenarios s
                ORDER BY s.created_at ASC, s.scenario_id ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def load_frames_with_observations(
        self,
        scenario_id: str | None = None,
    ) -> list[dict[str, Any]]:
        with self.connect() as conn:
            params: list[Any] = []
            where = ""
            if scenario_id:
                where = "WHERE scenario_id = ?"
                params.append(scenario_id)
            frame_rows = conn.execute(
                f"""
                SELECT * FROM frames {where}
                ORDER BY scenario_id ASC, timestamp_epoch ASC, frame_id ASC
                """,
                params,
            ).fetchall()
            obs_rows = conn.execute(
                f"""
                SELECT * FROM observations {where}
                ORDER BY scenario_id ASC, timestamp_epoch ASC, frame_id ASC, id ASC
                """,
                params,
            ).fetchall()

        obs_by_key: dict[tuple[str, str], list[dict[str, Any]]] = {}
        for row in obs_rows:
            key = (row["scenario_id"], row["frame_id"])
            obs_by_key.setdefault(key, []).append(dict(row))

        result: list[dict[str, Any]] = []
        for fr in frame_rows:
            item = dict(fr)
            item["telemetry"] = (
                json.loads(item["telemetry_json"]) if item["telemetry_json"] else None
            )
            item["observations"] = obs_by_key.get((fr["scenario_id"], fr["frame_id"]), [])
            result.append(item)
        return result

    def _build_frame_where(
        self,
        scenario_id: str | None = None,
        source: str | None = None,
        start_epoch: float | None = None,
        end_epoch: float | None = None,
        object_type: str | None = None,
        zone: str | None = None,
        query: str | None = None,
    ) -> tuple[str, list[Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if scenario_id:
            clauses.append("f.scenario_id = ?")
            params.append(scenario_id)
        if source:
            clauses.append("LOWER(f.source) = LOWER(?)")
            params.append(source)
        if start_epoch is not None:
            clauses.append("f.timestamp_epoch >= ?")
            params.append(start_epoch)
        if end_epoch is not None:
            clauses.append("f.timestamp_epoch <= ?")
            params.append(end_epoch)
        if zone:
            clauses.append("LOWER(f.location) = LOWER(?)")
            params.append(zone)
        if object_type:
            clauses.append(
                """
                EXISTS (
                    SELECT 1 FROM observations o
                    WHERE o.scenario_id = f.scenario_id
                      AND o.frame_id = f.frame_id
                      AND LOWER(o.object_type) = LOWER(?)
                )
                """
            )
            params.append(object_type)
        if query:
            like = f"%{query.strip()}%"
            clauses.append("(f.description LIKE ? OR f.location LIKE ? OR f.frame_id LIKE ?)")
            params.extend([like, like, like])

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        return where, params

    def count_frames(
        self,
        scenario_id: str | None = None,
        source: str | None = None,
        start_epoch: float | None = None,
        end_epoch: float | None = None,
        object_type: str | None = None,
        zone: str | None = None,
        query: str | None = None,
    ) -> int:
        where, params = self._build_frame_where(
            scenario_id=scenario_id,
            source=source,
            start_epoch=start_epoch,
            end_epoch=end_epoch,
            object_type=object_type,
            zone=zone,
            query=query,
        )
        with self.connect() as conn:
            row = conn.execute(
                f"SELECT COUNT(*) AS cnt FROM frames f {where}",
                params,
            ).fetchone()
            return int(row["cnt"]) if row else 0

    def query_frames(
        self,
        scenario_id: str | None = None,
        source: str | None = None,
        start_epoch: float | None = None,
        end_epoch: float | None = None,
        object_type: str | None = None,
        zone: str | None = None,
        query: str | None = None,
        limit: int = 200,
        offset: int = 0,
        include_observations: bool = False,
    ) -> list[dict[str, Any]]:
        where, params = self._build_frame_where(
            scenario_id=scenario_id,
            source=source,
            start_epoch=start_epoch,
            end_epoch=end_epoch,
            object_type=object_type,
            zone=zone,
            query=query,
        )
        query_params = [*params, limit, offset]
        with self.connect() as conn:
            rows = conn.execute(
                f"""
                SELECT f.* FROM frames f
                {where}
                ORDER BY f.timestamp_epoch ASC, f.frame_id ASC
                LIMIT ? OFFSET ?
                """,
                query_params,
            ).fetchall()
            out: list[dict[str, Any]] = []
            keys: list[tuple[str, str]] = []
            for r in rows:
                d = dict(r)
                d["telemetry"] = json.loads(d["telemetry_json"]) if d["telemetry_json"] else None
                del d["telemetry_json"]
                out.append(d)
                keys.append((d["scenario_id"], d["frame_id"]))

            if include_observations and out:
                obs_by_key: dict[tuple[str, str], list[dict[str, Any]]] = {}
                sc_ids = sorted({k[0] for k in keys})
                placeholders = ",".join("?" for _ in sc_ids)
                obs_rows = conn.execute(
                    f"""
                    SELECT scenario_id, frame_id, object_type, zone, track_id, color, model,
                           stationary, confidence, notes, label_source, display_label,
                           bbox_norm_json
                    FROM observations
                    WHERE scenario_id IN ({placeholders})
                    ORDER BY id ASC
                    """,
                    sc_ids,
                ).fetchall()
                key_set = set(keys)
                for obs in obs_rows:
                    k = (obs["scenario_id"], obs["frame_id"])
                    if k not in key_set:
                        continue
                    od = dict(obs)
                    od["stationary"] = bool(od["stationary"])
                    od["bbox_norm"] = (
                        json.loads(od["bbox_norm_json"]) if od.get("bbox_norm_json") else None
                    )
                    del od["bbox_norm_json"]
                    obs_by_key.setdefault(k, []).append(od)
                for item in out:
                    item["observations"] = obs_by_key.get(
                        (item["scenario_id"], item["frame_id"]), []
                    )
            return out

    def query_events(
        self,
        scenario_id: str | None = None,
        start_epoch: float | None = None,
        end_epoch: float | None = None,
        object_type: str | None = None,
        zone: str | None = None,
        color: str | None = None,
        model: str | None = None,
        query: str | None = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if scenario_id:
            clauses.append("scenario_id = ?")
            params.append(scenario_id)
        if start_epoch is not None:
            clauses.append("last_seen_epoch >= ?")
            params.append(start_epoch)
        if end_epoch is not None:
            clauses.append("start_epoch <= ?")
            params.append(end_epoch)
        if object_type:
            clauses.append("LOWER(object_type) = LOWER(?)")
            params.append(object_type)
        if zone:
            clauses.append("LOWER(zone) = LOWER(?)")
            params.append(zone)
        if color:
            clauses.append("LOWER(COALESCE(color, '')) = LOWER(?)")
            params.append(color)
        if model:
            clauses.append("LOWER(COALESCE(model, '')) LIKE LOWER(?)")
            params.append(f"%{model.strip()}%")
        if query:
            like = f"%{query.strip()}%"
            clauses.append(
                "(context_note LIKE ? OR object_type LIKE ? OR zone LIKE ? "
                "OR COALESCE(color, '') LIKE ? OR COALESCE(model, '') LIKE ?)"
            )
            params.extend([like, like, like, like, like])

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self.connect() as conn:
            rows = conn.execute(
                f"""
                SELECT * FROM events
                {where}
                ORDER BY start_epoch ASC, event_id ASC
                """,
                params,
            ).fetchall()
            out = []
            for r in rows:
                d = dict(r)
                d["ever_moving"] = bool(d["ever_moving"])
                out.append(d)
            return out

    def query_alerts(
        self,
        scenario_id: str | None = None,
        rule_name: str | None = None,
        start_epoch: float | None = None,
        end_epoch: float | None = None,
        object_type: str | None = None,
        query: str | None = None,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if scenario_id:
            clauses.append("scenario_id = ?")
            params.append(scenario_id)
        if rule_name:
            clauses.append("LOWER(rule_name) = LOWER(?)")
            params.append(rule_name)
        if start_epoch is not None:
            clauses.append("triggered_epoch >= ?")
            params.append(start_epoch)
        if end_epoch is not None:
            clauses.append("triggered_epoch <= ?")
            params.append(end_epoch)
        if object_type:
            clauses.append("LOWER(object_type) = LOWER(?)")
            params.append(object_type)
        if query:
            like = f"%{query.strip()}%"
            clauses.append(
                "(title LIKE ? OR message LIKE ? OR zone LIKE ? OR recommendation LIKE ?)"
            )
            params.extend([like, like, like, like])

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self.connect() as conn:
            rows = conn.execute(
                f"""
                SELECT * FROM alerts
                {where}
                ORDER BY triggered_epoch ASC, alert_id ASC
                """,
                params,
            ).fetchall()
            return [dict(r) for r in rows]
