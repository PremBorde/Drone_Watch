"""Local-only offline Text-to-Speech via Piper TTS (never required in production)."""

from __future__ import annotations

import importlib.util
import io
import logging
import re
import threading
import wave
from pathlib import Path

logger = logging.getLogger("dronewatch.voice.tts")

MAX_TTS_CHARS = 1200
_PIPER_MODELS_DIR = Path(__file__).resolve().parents[2] / "data" / "voice_models" / "piper"

_lock = threading.Lock()
_voice = None
_loaded_model_path: Path | None = None

_MD_CODE_BLOCK = re.compile(r"```[\s\S]*?```")
_MD_INLINE = re.compile(r"[`*_#>\[\]]+")
_MULTI_SPACE = re.compile(r"\s+")


def _find_piper_model() -> Path | None:
    if not _PIPER_MODELS_DIR.is_dir():
        return None
    models = sorted(_PIPER_MODELS_DIR.glob("*.onnx"))
    for model_path in models:
        config_path = model_path.with_suffix(model_path.suffix + ".json")
        if config_path.is_file():
            return model_path
    return None


def is_tts_available() -> bool:
    """Return True when piper-tts is installed and a local .onnx voice model is present."""
    return importlib.util.find_spec("piper") is not None and _find_piper_model() is not None


def clean_text_for_speech(text: str) -> str:
    """Strip Markdown punctuation and cap length so Piper reads natural concise sentences."""
    cleaned = _MD_CODE_BLOCK.sub(" ", text or "")
    cleaned = _MD_INLINE.sub("", cleaned)
    cleaned = _MULTI_SPACE.sub(" ", cleaned).strip()
    return cleaned[:MAX_TTS_CHARS]


def _get_voice():
    global _voice, _loaded_model_path
    model_path = _find_piper_model()
    if model_path is None:
        raise RuntimeError("No local Piper ONNX voice model found.")
    if _voice is None or _loaded_model_path != model_path:
        with _lock:
            if _voice is None or _loaded_model_path != model_path:
                from piper import PiperVoice

                logger.info("Loading local Piper voice model...")
                _voice = PiperVoice.load(str(model_path))
                _loaded_model_path = model_path
    return _voice


def synthesize_speech_wav(text: str) -> bytes:
    """Synthesize spoken audio as WAV bytes locally using a reused PiperVoice singleton."""
    if not is_tts_available():
        raise RuntimeError("Local TTS engine or voice model is not available.")
    spoken = clean_text_for_speech(text)
    if not spoken:
        raise ValueError("No speakable text provided.")

    voice = _get_voice()
    buf = io.BytesIO()
    with _lock, wave.open(buf, "wb") as wav_file:
        if hasattr(voice, "synthesize_wav"):
            voice.synthesize_wav(spoken, wav_file)
        else:
            voice.synthesize(spoken, wav_file)
    return buf.getvalue()
