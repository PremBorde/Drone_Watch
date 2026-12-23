"""Tests for optional local-only offline STT (Faster-Whisper) and TTS (Piper) endpoints."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import create_app
from app.voice.stt import MAX_AUDIO_BYTES, transcribe_audio_bytes
from app.voice.tts import MAX_TTS_CHARS, clean_text_for_speech


def test_clean_text_for_speech_strips_markdown_and_caps_length() -> None:
    raw = "### Alert: **Person** loitering at `mid-060`!\n```json\n{\"a\": 1}\n```\n" + ("x" * 2000)
    cleaned = clean_text_for_speech(raw)
    assert "###" not in cleaned
    assert "**" not in cleaned
    assert "`" not in cleaned
    assert "{" not in cleaned
    assert len(cleaned) <= MAX_TTS_CHARS


def test_voice_endpoints_disabled_in_production(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    get_settings.cache_clear()
    try:
        app = create_app(db_path=tmp_path / "voice_prod.db", seed=False)
        with TestClient(app) as client:
            st = client.get("/api/voice/status")
            assert st.status_code == 200
            assert st.json() == {"stt_available": False, "tts_available": False}

            tr = client.post(
                "/api/voice/transcribe",
                files={"file": ("clip.wav", b"RIFF0000WAVEfmt ", "audio/wav")},
            )
            assert tr.status_code == 503

            sp = client.post("/api/voice/speak", json={"text": "Hello property owner."})
            assert sp.status_code == 503
    finally:
        get_settings.cache_clear()


def test_transcribe_validates_extension_empty_and_size(monkeypatch) -> None:
    import app.voice.stt as stt_mod

    monkeypatch.setattr(stt_mod, "is_stt_available", lambda: True)
    try:
        transcribe_audio_bytes(b"", "test.wav")
        raise AssertionError("Expected ValueError for empty audio")
    except ValueError as exc:
        assert "empty" in str(exc).lower()

    try:
        transcribe_audio_bytes(b"1234", "malware.exe")
        raise AssertionError("Expected ValueError for unsupported extension")
    except ValueError as exc:
        assert "unsupported" in str(exc).lower()

    try:
        transcribe_audio_bytes(b"x" * (MAX_AUDIO_BYTES + 1), "big.wav")
        raise AssertionError("Expected ValueError for oversized audio")
    except ValueError as exc:
        assert "maximum" in str(exc).lower()
