"""Milestone 5 tests for the read-only LangGraph analyst tools, fallback, and rate limit."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app.agent.analyst import SlidingWindowRateLimiter, ask_analyst, build_read_only_tools
from app.main import create_app


class _FakeLLM:
    """Minimal mock LLM implementing bind_tools and invoke for offline graph tests."""

    def __init__(self) -> None:
        self.step = 0

    def bind_tools(self, _tools):
        return self

    def invoke(self, _messages):
        self.step += 1
        if self.step == 1:
            return AIMessage(
                content="",
                tool_calls=[
                    {
                        "id": "call_1",
                        "name": "search_events",
                        "args": {"scenario_id": "sim-midnight-loitering"},
                    }
                ],
            )
        return AIMessage(
            content=(
                "A person loitered at main gate; the deterministic alert fired at "
                "frame mid-060 (simulated labels)."
            )
        )


def test_read_only_tools_return_real_sqlite_data(tmp_path: Path) -> None:
    """All three LangGraph tools read real seeded SQLite rows without mutating data."""
    app = create_app(db_path=tmp_path / "tools.db", seed=True)
    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 200
        tools = {t.name: t for t in build_read_only_tools(app.state.db)}
        assert set(tools.keys()) == {"search_events", "get_evidence", "summarize_scenario"}

        ev_res = tools["search_events"].invoke(
            {"scenario_id": "sim-blue-f150-twice", "object_type": "truck"}
        )
        assert ev_res["events_count"] == 2

        mid_ev = tools["search_events"].invoke({"scenario_id": "sim-midnight-loitering"})
        event_id = mid_ev["events"][0]["event_id"]
        evidence = tools["get_evidence"].invoke(
            {"scenario_id": "sim-midnight-loitering", "event_id": event_id, "limit": 5}
        )
        assert len(evidence["alerts"]) == 1
        assert any(f["frame_id"] == "mid-060" for f in evidence["frames"])

        summary = tools["summarize_scenario"].invoke({"scenario_id": "sim-blocked-exit"})
        assert summary["alerts_count"] == 1
        assert summary["events_count"] == 2


def test_langgraph_agent_loop_calls_tool_and_cites_frame_id(tmp_path: Path) -> None:
    """LangGraph agent invokes a read-only tool and extracts verified frame_id citations."""
    app = create_app(db_path=tmp_path / "graph.db", seed=True)
    with TestClient(app):
        res = ask_analyst(
            db=app.state.db,
            question="When did the midnight alert trigger?",
            scenario_id="sim-midnight-loitering",
            api_key="fake-key-for-mock",
            model_name="gemini-2.5-flash",
            llm_override=_FakeLLM(),
        )
        assert res["available"] is True
        assert res["ai_used"] is True
        assert "search_events" in res["tools_called"]
        assert "mid-060" in res["cited_frame_ids"]


def test_ai_unavailable_fallback_and_rate_limit(tmp_path: Path, monkeypatch) -> None:
    """When GEMINI_API_KEY is missing, fallback responds cleanly and rate limit enforces 429."""
    monkeypatch.setenv("GEMINI_API_KEY", "")
    # Reset cached settings so monkeypatched env takes effect
    from app.config import get_settings

    get_settings.cache_clear()
    try:
        app = create_app(db_path=tmp_path / "fallback.db", seed=True)
        app.state.ai_rate_limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        with TestClient(app) as client:
            s_res = client.get(
                "/api/agent/summary", params={"scenario_id": "sim-midnight-loitering"}
            )
            assert s_res.status_code == 200
            s_data = s_res.json()
            assert s_data["ai_used"] is False
            assert "mid-060" in s_data["cited_frame_ids"]

            a_res = client.post("/api/agent/ask", json={"question": "Show truck events"})
            assert a_res.status_code == 200
            assert a_res.json()["available"] is False

            # 3rd call inside window hits 429
            rl_res = client.post("/api/agent/ask", json={"question": "One more"})
            assert rl_res.status_code == 429

            # Deterministic search still works even when AI is unavailable & rate-limited
            search_res = client.get("/api/search", params={"object_type": "truck"})
            assert search_res.status_code == 200
            assert search_res.json()["events_count"] == 2
    finally:
        get_settings.cache_clear()
