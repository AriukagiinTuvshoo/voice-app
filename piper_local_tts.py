"""
Native Offline Piper ONNX Voice Engine for VOICE Desktop.

Loads user-trained Mongolian (or multilingual) Piper VITS `.onnx` + `.onnx.json`
models stored in `%APPDATA%\\VOICE\\models\\tts\\`, caches loaded ONNX sessions,
and synthesizes 100% offline WAV audio with optional speed & broadcast DSP.
"""

from __future__ import annotations

import io
import json
import os
import re
import threading
import wave
from pathlib import Path
from typing import Any, Optional

import numpy as np
import soundfile as sf

_SAFE_MODEL_ID_RE = re.compile(r"[^A-Za-z0-9_-]+")
_MODEL_CACHE: dict[str, Any] = {}
_CACHE_LOCK = threading.Lock()


def get_piper_models_dir(user_data_dir: str) -> Path:
    d = Path(user_data_dir) / "models" / "tts"
    d.mkdir(parents=True, exist_ok=True)
    return d


def sanitize_model_stem(raw_name: str) -> str:
    stem = Path(raw_name or "custom_mn_voice").stem
    cleaned = _SAFE_MODEL_ID_RE.sub("_", stem).strip("_").lower()
    return (cleaned or "custom_mn_voice")[:48]


def list_piper_models(user_data_dir: str) -> list[dict]:
    models_dir = get_piper_models_dir(user_data_dir)
    out: list[dict] = []
    for onnx_path in sorted(models_dir.glob("*.onnx")):
        stem = onnx_path.stem
        cfg_path = models_dir / f"{onnx_path.name}.json"
        if not cfg_path.is_file():
            cfg_path = models_dir / f"{stem}.json"
        meta_path = models_dir / f"{stem}.meta.json"
        display_name = stem.replace("_", " ").title()
        if meta_path.is_file():
            try:
                m = json.loads(meta_path.read_text(encoding="utf-8"))
                if m.get("name"):
                    display_name = str(m["name"])
            except Exception:
                pass
        out.append({
            "id": f"piper_{stem}",
            "stem": stem,
            "name": display_name,
            "has_config": cfg_path.is_file(),
            "size_mb": round(onnx_path.stat().st_size / (1024 * 1024), 1),
            "tag": "Оффлайн ONNX",
            "description": "Kaggle дээр өөрөө сургасан 100% оффлайн монгол хоолой",
            "gender": "female",
        })
    return out


def save_piper_model(
    user_data_dir: str,
    onnx_bytes: bytes,
    config_bytes: bytes,
    display_name: str = "",
    filename_hint: str = "my_mn_voice.onnx",
) -> dict:
    models_dir = get_piper_models_dir(user_data_dir)
    stem = sanitize_model_stem(display_name or filename_hint)
    onnx_path = models_dir / f"{stem}.onnx"
    cfg_path = models_dir / f"{stem}.onnx.json"
    meta_path = models_dir / f"{stem}.meta.json"

    # Validate JSON config before writing
    try:
        json.loads(config_bytes.decode("utf-8"))
    except Exception as exc:
        raise ValueError(f"Тохиргооны .onnx.json файл буруу форматтай байна: {exc}")

    onnx_path.write_bytes(onnx_bytes)
    cfg_path.write_bytes(config_bytes)
    nice_name = (display_name or stem.replace("_", " ").title()).strip()[:48]
    meta_path.write_text(json.dumps({"name": nice_name}, ensure_ascii=False, indent=2), encoding="utf-8")

    with _CACHE_LOCK:
        _MODEL_CACHE.pop(stem, None)

    return {
        "id": f"piper_{stem}",
        "stem": stem,
        "name": nice_name,
        "has_config": True,
        "size_mb": round(len(onnx_bytes) / (1024 * 1024), 1),
        "tag": "Оффлайн ONNX",
        "description": "Kaggle дээр өөрөө сургасан 100% оффлайн монгол хоолой",
        "gender": "female",
    }


def delete_piper_model(user_data_dir: str, model_id: str) -> bool:
    stem = model_id[6:] if model_id.startswith("piper_") else model_id
    stem = sanitize_model_stem(stem)
    models_dir = get_piper_models_dir(user_data_dir)
    removed = False
    for p in (
        models_dir / f"{stem}.onnx",
        models_dir / f"{stem}.onnx.json",
        models_dir / f"{stem}.json",
        models_dir / f"{stem}.meta.json",
    ):
        if p.is_file():
            p.unlink(missing_ok=True)
            removed = True
    with _CACHE_LOCK:
        _MODEL_CACHE.pop(stem, None)
    return removed


def _get_loaded_voice(user_data_dir: str, stem: str):
    with _CACHE_LOCK:
        if stem in _MODEL_CACHE:
            return _MODEL_CACHE[stem]

    models_dir = get_piper_models_dir(user_data_dir)
    onnx_path = models_dir / f"{stem}.onnx"
    cfg_path = models_dir / f"{stem}.onnx.json"
    if not cfg_path.is_file():
        cfg_path = models_dir / f"{stem}.json"
    if not onnx_path.is_file() or not cfg_path.is_file():
        raise FileNotFoundError(f"ONNX хоолойн загвар олдсонгүй: {stem}")

    try:
        from piper_tts.voice import PiperVoice  # piper-tts >= 1.3
    except ImportError:
        from piper.voice import PiperVoice      # piper-tts 1.2

    voice = PiperVoice.load(str(onnx_path), config_path=str(cfg_path))
    with _CACHE_LOCK:
        _MODEL_CACHE[stem] = voice
    return voice


def synthesize_piper_wav(
    user_data_dir: str,
    model_id: str,
    text: str,
    speed: float = 1.0,
) -> tuple[np.ndarray, int]:
    """Synthesize float32 mono audio + sample_rate from a local Piper .onnx model."""
    stem = model_id[6:] if model_id.startswith("piper_") else model_id
    stem = sanitize_model_stem(stem)
    voice = _get_loaded_voice(user_data_dir, stem)

    length_scale = max(0.5, min(2.0, 1.0 / max(0.5, min(2.0, float(speed)))))
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_f:
        try:
            # piper-tts >= 1.3 SynthesisConfig
            try:
                from piper_tts.config import SynthesisConfig
            except ImportError:
                from piper.config import SynthesisConfig
            syn_cfg = SynthesisConfig(length_scale=length_scale)
            voice.synthesize_wav(text, wav_f, syn_config=syn_cfg)
        except Exception:
            # Older piper-tts API fallback
            voice.synthesize(text, wav_f, length_scale=length_scale)

    buf.seek(0)
    samples, sr = sf.read(buf, dtype="float32")
    if samples.ndim > 1:
        samples = samples[:, 0]
    return samples, int(sr)
