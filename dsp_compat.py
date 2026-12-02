"""Pure-NumPy / SoundFile DSP compatibility layer for scipy.signal, scipy.io.wavfile, and scipy.ndimage.

Uses native SciPy when allowed by the OS, and transparently falls back to
pure-NumPy equivalents if Windows Application Control / Smart App Control
blocks unsigned SciPy .pyd extensions.
"""

from __future__ import annotations

import io
import math
from typing import Any, Optional, Tuple

import numpy as np
import soundfile as sf

try:
    from scipy import signal as _scipy_signal  # type: ignore
    from scipy.io import wavfile as _scipy_wavfile  # type: ignore
    from scipy import ndimage as _scipy_ndimage  # type: ignore

    HAS_SCIPY = True
except Exception:
    _scipy_signal = None
    _scipy_wavfile = None
    _scipy_ndimage = None
    HAS_SCIPY = False


class _WavFileFallback:
    """Drop-in replacement for scipy.io.wavfile.read / write backed by soundfile."""

    @staticmethod
    def read(file_or_buf: Any) -> Tuple[int, np.ndarray]:
        data, sr = sf.read(file_or_buf, dtype="int16", always_2d=False)
        return int(sr), data

    @staticmethod
    def write(file_or_buf: Any, rate: int, data: np.ndarray) -> None:
        arr = np.asarray(data)
        if np.issubdtype(arr.dtype, np.floating):
            sf.write(file_or_buf, arr.astype(np.float32), int(rate), format="WAV", subtype="PCM_16")
        else:
            sf.write(file_or_buf, arr.astype(np.int16), int(rate), format="WAV", subtype="PCM_16")


class _NdimageFallback:
    """Drop-in replacement for scipy.ndimage.median_filter using NumPy sliding windows."""

    @staticmethod
    def median_filter(arr: np.ndarray, size: Tuple[int, int] | int = 3) -> np.ndarray:
        a = np.asarray(arr, dtype=np.float32)
        if a.ndim != 2:
            return a.copy()
        sh, sw = (size, size) if isinstance(size, int) else (int(size[0]), int(size[1]))
        ph, pw = sh // 2, sw // 2
        padded = np.pad(a, ((ph, ph), (pw, pw)), mode="edge")
        if hasattr(np.lib, "stride_tricks") and hasattr(np.lib.stride_tricks, "sliding_window_view"):
            win = np.lib.stride_tricks.sliding_window_view(padded, (sh, sw))
            return np.median(win, axis=(-2, -1)).astype(np.float32)
        return a.copy()


class _SignalFallback:
    """Pure-NumPy drop-in fallback for the scipy.signal subset used by VOICE."""

    @staticmethod
    def stft(
        x: np.ndarray,
        fs: float = 1.0,
        window: str = "hann",
        nperseg: int = 256,
        noverlap: Optional[int] = None,
    ) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
        sig = np.asarray(x, dtype=np.float32).ravel()
        if noverlap is None:
            noverlap = nperseg // 2
        hop = max(1, int(nperseg - noverlap))
        win = np.hanning(nperseg).astype(np.float32)
        win_sum = float(np.sum(win)) or 1.0

        pad = nperseg // 2
        padded = np.pad(sig, (pad, pad), mode="constant")
        if padded.size < nperseg:
            padded = np.pad(padded, (0, nperseg - padded.size), mode="constant")

        n_frames = 1 + (padded.size - nperseg) // hop
        # Pad tail so final samples are covered
        rem = (padded.size - nperseg) % hop
        if rem:
            padded = np.pad(padded, (0, hop - rem), mode="constant")
            n_frames = 1 + (padded.size - nperseg) // hop

        frames = np.lib.stride_tricks.sliding_window_view(padded, nperseg)[::hop][:n_frames]
        spec = np.fft.rfft(frames * win, axis=1).T / win_sum
        freqs = np.fft.rfftfreq(nperseg, d=1.0 / float(fs))
        times = (np.arange(n_frames, dtype=np.float64) * hop) / float(fs)
        return freqs, times, spec.astype(np.complex64)

    @staticmethod
    def istft(
        Zxx: np.ndarray,
        fs: float = 1.0,
        window: str = "hann",
        nperseg: Optional[int] = None,
        noverlap: Optional[int] = None,
    ) -> Tuple[np.ndarray, np.ndarray]:
        spec = np.asarray(Zxx)
        n_freqs, n_frames = spec.shape
        if nperseg is None:
            nperseg = (n_freqs - 1) * 2
        if noverlap is None:
            noverlap = nperseg // 2
        hop = max(1, int(nperseg - noverlap))
        win = np.hanning(nperseg).astype(np.float32)
        win_sum = float(np.sum(win)) or 1.0

        out_len = (n_frames - 1) * hop + nperseg
        y = np.zeros(out_len, dtype=np.float32)
        norm = np.zeros(out_len, dtype=np.float32)

        time_frames = np.fft.irfft(spec.T * win_sum, n=nperseg, axis=1).astype(np.float32)
        win_sq = win * win
        for i in range(n_frames):
            start = i * hop
            y[start : start + nperseg] += time_frames[i] * win
            norm[start : start + nperseg] += win_sq

        nz = norm > 1e-8
        y[nz] /= norm[nz]
        pad = nperseg // 2
        trimmed = y[pad:-pad] if y.size > 2 * pad else y
        t = np.arange(trimmed.size, dtype=np.float64) / float(fs)
        return t, trimmed.astype(np.float32)

    @staticmethod
    def resample_poly(x: np.ndarray, up: int, down: int) -> np.ndarray:
        arr = np.asarray(x, dtype=np.float32)
        if arr.size == 0 or up == down:
            return arr.copy()
        n_out = max(1, int(round(arr.size * float(up) / float(down))))
        x_old = np.linspace(0.0, 1.0, arr.size, dtype=np.float64)
        x_new = np.linspace(0.0, 1.0, n_out, dtype=np.float64)
        return np.interp(x_new, x_old, arr).astype(np.float32)

    @staticmethod
    def butter(order: int, wn: Any, btype: str = "lowpass", output: str = "sos") -> Tuple[str, int, Any]:
        # Descriptor consumed by sosfiltfilt / sosfilt below
        return (str(btype).lower(), int(order), wn)

    @staticmethod
    def _freq_mask(n_freqs: int, desc: Tuple[str, int, Any]) -> np.ndarray:
        btype, order, wn = desc
        norm_f = np.linspace(0.0, 1.0, n_freqs, dtype=np.float64)
        p = max(2, int(order) * 2)
        if btype in ("high", "highpass"):
            fc = max(1e-5, float(wn))
            return 1.0 / np.sqrt(1.0 + (fc / np.maximum(norm_f, 1e-9)) ** p)
        if btype in ("low", "lowpass"):
            fc = max(1e-5, float(wn))
            return 1.0 / np.sqrt(1.0 + (norm_f / fc) ** p)
        if btype in ("band", "bandpass"):
            f_lo = max(1e-5, float(wn[0]))
            f_hi = max(f_lo + 1e-4, float(wn[1]))
            hp = 1.0 / np.sqrt(1.0 + (f_lo / np.maximum(norm_f, 1e-9)) ** p)
            lp = 1.0 / np.sqrt(1.0 + (norm_f / f_hi) ** p)
            return hp * lp
        return np.ones(n_freqs, dtype=np.float64)

    @classmethod
    def sosfiltfilt(cls, sos: Any, x: np.ndarray) -> np.ndarray:
        arr = np.asarray(x, dtype=np.float32)
        if arr.size < 4:
            return arr.copy()
        n_fft = 1 << int(math.ceil(math.log2(max(8, arr.size))))
        spec = np.fft.rfft(arr, n=n_fft)
        mask = cls._freq_mask(spec.size, sos)
        out = np.fft.irfft(spec * mask, n=n_fft)[: arr.size]
        return out.astype(np.float32)

    @classmethod
    def sosfilt(cls, sos: Any, x: np.ndarray) -> np.ndarray:
        return cls.sosfiltfilt(sos, x)

    @staticmethod
    def fftconvolve(in1: np.ndarray, in2: np.ndarray, mode: str = "full") -> np.ndarray:
        a = np.asarray(in1, dtype=np.float32).ravel()
        b = np.asarray(in2, dtype=np.float32).ravel()
        if a.size == 0 or b.size == 0:
            return np.array([], dtype=np.float32)
        full_len = a.size + b.size - 1
        n_fft = 1 << int(math.ceil(math.log2(max(2, full_len))))
        conv = np.fft.irfft(np.fft.rfft(a, n=n_fft) * np.fft.rfft(b, n=n_fft), n=n_fft)[:full_len]
        if mode == "same":
            start = (b.size - 1) // 2
            return conv[start : start + a.size].astype(np.float32)
        return conv.astype(np.float32)

    @staticmethod
    def find_peaks(
        x: np.ndarray,
        height: Optional[float] = None,
        distance: Optional[int] = None,
    ) -> Tuple[np.ndarray, dict]:
        arr = np.asarray(x, dtype=np.float64).ravel()
        if arr.size < 3:
            return np.array([], dtype=np.int64), {}
        cand = np.where((arr[1:-1] > arr[:-2]) & (arr[1:-1] >= arr[2:]))[0] + 1
        if height is not None:
            cand = cand[arr[cand] >= float(height)]
        if distance is not None and int(distance) > 1 and cand.size > 1:
            min_d = int(distance)
            order = cand[np.argsort(arr[cand])[::-1]]
            kept: list[int] = []
            for idx in order:
                if all(abs(int(idx) - k) >= min_d for k in kept):
                    kept.append(int(idx))
            cand = np.array(sorted(kept), dtype=np.int64)
        return cand.astype(np.int64), {}


sp_signal = _scipy_signal if HAS_SCIPY else _SignalFallback()
wavfile = _scipy_wavfile if HAS_SCIPY else _WavFileFallback()
ndimage = _scipy_ndimage if HAS_SCIPY else _NdimageFallback()
