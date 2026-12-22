"""Health endpoint smoke tests for Milestone 1."""

from datetime import datetime

from fastapi.testclient import TestClient

from app.main import app


def test_health_endpoint_returns_ok() -> None:
    """GET /api/health returns 200 with timezone-aware timestamp and safe fields."""
    client = TestClient(app)
    response = client.get("/api/health")
    assert response.status_code == 200

    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "DroneWatch AI"
    assert payload["timezone"] == "Asia/Kolkata"
    assert "gemini_api_key" not in payload
    assert payload["thresholds"] == {
        "loitering_seconds": 60,
        "blocked_exit_seconds": 30,
        "presence_gap_seconds": 3,
    }

    parsed = datetime.fromisoformat(payload["timestamp"])
    assert parsed.tzinfo is not None
