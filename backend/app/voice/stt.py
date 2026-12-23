"""Local-only offline Speech-to-Text via Faster-Whisper (never required in production)."""

from __future__ import annotations

import importlib.util
import logging
import os
import tempfile
import threading
from pathlib import Path

logger = logging.getLogger("dronewatch.voice.stt")

ALLOWED_AUDIO_EXTENSIONS = frozenset({".webm", ".wav", ".ogg", ".mp3", ".m4a", ".mp4"})
MAX_AUDIO_BYTES = 10 * 1024 * 1024  # 10 MiB
DEFAULT_WHISPER_MODEL = os.environ.get("WHISPER_MODEL_SIZE", "base")

_lock = threading.Lock()
_model = None


def is_stt_available() -> bool:
    """Return True when faster-whisper is installed locally."""
    return importlib.util.find_spec("faster_whisper") is not None


def _get_model():
    global _model
    if _model is None:
        with _lock:
            if _model is None:
                from faster_whisper import WhisperModel

                model_dir = (
                    Path(__file__).resolve().parents[2] / "data" / "voice_models" / "whisper"
                )
                model_dir.mkdir(parents=True, exist_ok=True)
                logger.info(
                    "Loading Faster-Whisper model '%s' (int8, cpu)...",
                    DEFAULT_WHISPER_MODEL,
                )
                _model = WhisperModel(
                    DEFAULT_WHISPER_MODEL,
                    device="cpu",
                    compute_type="int8",
                    download_root=str(model_dir),
                )
    return _model


def transcribe_audio_bytes(audio_bytes: bytes, filename: str) -> str:
    """Transcribe uploaded audio bytes locally using a reused singleton WhisperModel."""
    if not is_stt_available():
        raise RuntimeError("Local STT engine is not installed.")
    if not audio_bytes:
        raise ValueError("Uploaded audio file is empty.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise ValueError(f"Audio exceeds maximum allowed size of {MAX_AUDIO_BYTES} bytes.")

    suffix = Path(filename or "recording.webm").suffix.lower()
    if suffix not in ALLOWED_AUDIO_EXTENSIONS:
        raise ValueError(
            f"Unsupported audio format '{suffix or 'unknown'}'. "
            f"Allowed: {', '.join(sorted(ALLOWED_AUDIO_EXTENSIONS))}."
        )

    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
            tmp.write(audio_bytes)
            tmp_path = Path(tmp.name)

        model = _get_model()
        with _lock:
            segments, _info = model.transcribe(
                str(tmp_path),
                beam_size=1,
                vad_filter=True,
                language="en",
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
        return text
    finally:
        if tmp_path is not None and tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                logger.warning("Failed to remove temporary audio file")
