"""Milestone 5 tests for the read-only LangGraph analyst tools, fallback, and rate limit."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app.agent.analyst import (
    SlidingWindowRateLimiter,
    ask_analyst,
    build_read_only_tools,
    extract_user_facing_text,
)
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


def test_extract_user_facing_text_regression_string_and_structured() -> None:
    """Regression test: handle both plain strings and structured Gemini content block lists."""
    # Plain string
    assert extract_user_facing_text("  Hello world.  ") == "Hello world."

    # Structured Gemini 2.5 content blocks with extras.signature and thinking block
    structured_msg = AIMessage(
        content=[
            {"type": "thinking", "thinking": "Internal reasoning trace..."},
            {
                "type": "text",
                "text": "Yes, the simulated blue Ford F150 entered twice, not",
            },
            {
                "type": "text",
                "text": " verified plates.\n\n- First: `f150-v1-000`\n- Second: `f150-v2-003`",
                "extras": {"signature": "EqQBCqEBAVjVB3s0M4bgK9zNNSIGSECRET"},
            },
        ]
    )
    extracted = extract_user_facing_text(structured_msg.content)
    assert "not verified plates." in extracted
    assert "\n\n- First: `f150-v1-000`" in extracted
    assert "EqQBCqEBAVjVB3s0M4bgK9zNNSIGSECRET" not in extracted
    assert "extras" not in extracted
    assert "signature" not in extracted
    assert "Internal reasoning trace" not in extracted
    # Original SDK message metadata MUST remain intact for internal LangGraph/SDK use
    assert structured_msg.content[2]["extras"]["signature"] == "EqQBCqEBAVjVB3s0M4bgK9zNNSIGSECRET"


def test_ask_analyst_with_structured_gemini_blocks(tmp_path: Path) -> None:
    """End-to-end ask_analyst strips signatures while preserving frame_id citations."""

    class _StructuredFakeLLM:
        def bind_tools(self, _tools):
            return self

        def invoke(self, _messages):
            return AIMessage(
                content=[
                    {
                        "type": "text",
                        "text": "Two visits detected: `f150-v1-000` and `f150-v2-003`.",
                        "extras": {"signature": "BASE64_SIGNATURE_MUST_NOT_LEAK"},
                    }
                ]
            )

    app = create_app(db_path=tmp_path / "structured.db", seed=True)
    with TestClient(app):
        res = ask_analyst(
            db=app.state.db,
            question="Did the truck enter twice?",
            scenario_id="sim-blue-f150-twice",
            api_key="fake-key",
            model_name="gemini-2.5-flash",
            llm_override=_StructuredFakeLLM(),
        )
        assert res["available"] is True
        assert res["ai_used"] is True
        assert "BASE64_SIGNATURE_MUST_NOT_LEAK" not in res["answer"]
        assert "extras" not in res["answer"]
        assert res["answer"] == "Two visits detected: `f150-v1-000` and `f150-v2-003`."
        assert "f150-v1-000" in res["cited_frame_ids"]
        assert "f150-v2-003" in res["cited_frame_ids"]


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
            search_res = client.get(
                "/api/search",
                params={"scenario_id": "sim-blue-f150-twice", "object_type": "truck"},
            )
            assert search_res.status_code == 200
            assert search_res.json()["events_count"] == 2

            # Verify all 5 real prerecorded clips auto-loaded alongside simulated scenarios
            sc_res = client.get("/api/scenarios").json()
            ids = {s["scenario_id"] for s in sc_res["scenarios"]}
            for clip_id in (
                "clip-bicycle",
                "clip-highway",
                "clip-parking-lot",
                "clip-traffic",
                "clip-warehouse",
            ):
                assert clip_id in ids
    finally:
        get_settings.cache_clear()


def test_contextual_history_is_bounded_and_marked_untrusted(tmp_path: Path) -> None:
    """Bounded prior turns are passed as untrusted context; facts remain grounded in tools."""
    captured: list[str] = []

    class _CapturingLLM:
        def bind_tools(self, _tools):
            return self

        def invoke(self, messages):
            captured.extend(str(m.content) for m in messages)
            return AIMessage(
                content="The second blue Ford F150 entry was at `f150-v2-000` (simulated labels)."
            )

    app = create_app(db_path=tmp_path / "ctx.db", seed=True)
    with TestClient(app):
        res = ask_analyst(
            db=app.state.db,
            question="When was the second visit?",
            scenario_id="sim-blue-f150-twice",
            api_key="fake-key",
            model_name="gemini-2.5-flash",
            llm_override=_CapturingLLM(),
            history=[
                {"role": "user", "content": "Did the blue Ford F150 enter twice?"},
                {"role": "assistant", "content": "Yes, first `f150-v1-000`, second `f150-v2-000`."},
            ],
        )
        assert res["ai_used"] is True
        assert "f150-v2-000" in res["cited_frame_ids"]
        joined = "\n".join(captured)
        assert "Untrusted prior conversation context" in joined
        assert "Did the blue Ford F150 enter twice?" in joined
        assert "When was the second visit?" in joined

    # Validate API rejects >8 history messages with 422
    with TestClient(app) as client:
        too_many = [{"role": "user", "content": f"q{i}"} for i in range(9)]
        bad = client.post(
            "/api/agent/ask",
            json={"question": "Follow up?", "history": too_many},
        )
        assert bad.status_code == 422


def test_ingest_rate_limit_and_health_data_mode(tmp_path: Path) -> None:
    """Health reports mixed data_mode accurately and ingest enforces per-client 429 rate limit."""
    app = create_app(db_path=tmp_path / "hardening.db", seed=True)
    app.state.ingest_rate_limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
    valid_payload = {
        "scenario_id": "rl-test-1",
        "name": "Rate limit test",
        "source": "reviewer_input",
        "frames": [
            {
                "frame_id": "rl-001",
                "timestamp": "2026-12-22T10:00:00+05:30",
                "observations": [],
            }
        ],
    }
    with TestClient(app) as client:
        health = client.get("/api/health").json()
        assert health["data_mode"] == "simulated-and-prerecorded-sqlite"

        r1 = client.post("/api/scenarios/ingest", json=valid_payload)
        assert r1.status_code == 200
        r2 = client.post("/api/scenarios/ingest", json=valid_payload)
        assert r2.status_code == 200
        r3 = client.post("/api/scenarios/ingest", json=valid_payload)
        assert r3.status_code == 429
