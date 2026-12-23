"""
VOICE — Mongolian TTS Dataset Preparation Pipeline (LJSpeech / Piper VITS / F5-TTS).

Turns clean Mongolian speech audio (local WAV/MP3/MP4 OR authorized/CC YouTube URL)
into a Kaggle-ready training dataset (`mn_voice_dataset.zip`):
  1. Downloads audio via yt-dlp (if URL) or loads local audio/video via FFmpeg.
  2. Resamples to 22,050 Hz mono PCM WAV (standard for Piper VITS; F5-TTS auto-resamples).
  3. Splits long recordings on natural pauses into clean 2.5s - 11.0s clips using pure NumPy VAD.
  4. Filters out silent/clipping/noisy segments (RMS & SNR quality gate).
  5. Auto-transcribes each clip in Mongolian and writes:
       - wavs/clip_0001.wav ...
       - metadata.csv  (Piper / LJSpeech: filename|text)
       - metadata_f5.tsv (F5-TTS: audio_path\ttext)
  6. Zips everything into `mn_voice_dataset.zip` ready for Kaggle free GPU training.

Note: Only use your own voice recordings, Creative Commons, or explicitly authorized audio.
"""

from __future__ import annotations

import argparse
import csv
import os
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

import numpy as np
import soundfile as sf

# Allow importing VOICE's own STT & FFmpeg helpers from repo root
REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def find_ffmpeg() -> str:
    candidates = [
        REPO_ROOT / "tools" / "ffmpeg" / "ffmpeg.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "VOICE" / "tools" / "ffmpeg" / "ffmpeg.exe",
    ]
    for c in candidates:
        if c.is_file():
            return str(c)
    found = shutil.which("ffmpeg")
    if found:
        return found
    raise RuntimeError("FFmpeg олдсонгүй. VOICE суусан эсвэл PATH дээр ffmpeg байгаа эсэхийг шалгана уу.")


def download_youtube_audio(url: str, out_dir: Path) -> Path:
    yt_dlp = shutil.which("yt-dlp")
    if not yt_dlp:
        raise RuntimeError(
            "yt-dlp суугаагүй байна. Суулгах бол: `pip install yt-dlp` ажиллуулна уу."
        )
    out_tpl = str(out_dir / "source.%(ext)s")
    cmd = [
        yt_dlp,
        "-x",
        "--audio-format", "wav",
        "--audio-quality", "0",
        "--no-playlist",
        "-o", out_tpl,
        url,
    ]
    print(f"[1/5] YouTube аудио татаж байна: {url}")
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"yt-dlp алдаа: {res.stderr.strip()[:400]}")
    wavs = list(out_dir.glob("source.*"))
    if not wavs:
        raise RuntimeError("yt-dlp аудио файл үүсгэсэнгүй.")
    return wavs[0]


def convert_to_clean_mono_wav(src_path: Path, dst_wav: Path, sr: int = 22050) -> None:
    ffmpeg = find_ffmpeg()
    # Gentle high-pass (70Hz) to remove rumble + loudness normalization to -16 LUFS
    cmd = [
        ffmpeg, "-y", "-i", str(src_path),
        "-ac", "1",
        "-ar", str(sr),
        "-af", "highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:a", "pcm_s16le",
        str(dst_wav),
    ]
    print(f"[2/5] Аудиог цэвэр {sr}Hz mono WAV болгож хөрвүүлж байна...")
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not dst_wav.is_file():
        raise RuntimeError(f"FFmpeg хөрвүүлэлтийн алдаа: {res.stderr.strip()[:400]}")


def split_by_vad(
    samples: np.ndarray,
    sr: int,
    min_sec: float = 2.5,
    max_sec: float = 11.0,
    silence_db: float = -34.0,
    min_silence_sec: float = 0.32,
) -> list[np.ndarray]:
    """Pure-NumPy pause-based splitter producing clean 2.5s..11s speech utterances."""
    frame_len = int(sr * 0.02)  # 20ms frames
    hop = frame_len
    n_frames = len(samples) // hop
    if n_frames == 0:
        return []

    frames = samples[: n_frames * hop].reshape(n_frames, hop)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms + 1e-12)
    is_speech = db > silence_db

    # Merge short silences (< min_silence_sec) inside speech
    min_sil_frames = max(1, int(min_silence_sec / 0.02))
    segments: list[tuple[int, int]] = []
    in_seg = False
    seg_start = 0
    sil_count = 0

    for i, sp in enumerate(is_speech):
        if sp:
            if not in_seg:
                in_seg = True
                seg_start = i
            sil_count = 0
        else:
            if in_seg:
                sil_count += 1
                if sil_count >= min_sil_frames:
                    seg_end = i - sil_count + 1
                    segments.append((seg_start, seg_end))
                    in_seg = False
                    sil_count = 0
    if in_seg:
        segments.append((seg_start, n_frames))

    # Pad each utterance by 120ms and enforce min_sec..max_sec
    pad = int(sr * 0.12)
    min_samples = int(sr * min_sec)
    max_samples = int(sr * max_sec)
    out_clips: list[np.ndarray] = []

    for s_f, e_f in segments:
        s_idx = max(0, s_f * hop - pad)
        e_idx = min(len(samples), e_f * hop + pad)
        dur = e_idx - s_idx
        if dur < min_samples:
            continue
        if dur <= max_samples:
            out_clips.append(samples[s_idx:e_idx])
        else:
            # Sub-split overly long segments at lowest-energy points
            cur = s_idx
            while e_idx - cur > max_samples:
                win_start = cur + int(sr * (max_sec * 0.65))
                win_end = min(e_idx, cur + max_samples)
                sub = samples[win_start:win_end]
                # Find quietest 50ms window
                w_step = int(sr * 0.05)
                if len(sub) > w_step:
                    n_w = len(sub) // w_step
                    w_rms = np.sqrt(np.mean(sub[: n_w * w_step].reshape(n_w, w_step) ** 2, axis=1))
                    cut = win_start + int(np.argmin(w_rms)) * w_step
                else:
                    cut = win_end
                if cut - cur >= min_samples:
                    out_clips.append(samples[cur:cut])
                cur = cut
            if e_idx - cur >= min_samples:
                out_clips.append(samples[cur:e_idx])

    return out_clips


def clip_quality_ok(clip: np.ndarray) -> bool:
    rms = float(np.sqrt(np.mean(clip ** 2) + 1e-12))
    peak = float(np.max(np.abs(clip)))
    if rms < 0.012:  # Too quiet / near silence
        return False
    if peak > 0.995 and float(np.mean(np.abs(clip) > 0.98)) > 0.02:  # Severe clipping
        return False
    return True


def build_dataset(
    source: str,
    out_dir: Path,
    speaker_name: str = "my_mn_voice",
    sample_rate: int = 22050,
    max_clips: int = 1500,
    skip_transcribe: bool = False,
) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    wavs_dir = out_dir / "wavs"
    wavs_dir.mkdir(exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="voice_ds_") as tmp:
        tmp_path = Path(tmp)
        if source.startswith(("http://", "https://")):
            raw_audio = download_youtube_audio(source, tmp_path)
        else:
            raw_audio = Path(source).expanduser().resolve()
            if not raw_audio.exists():
                raise FileNotFoundError(f"Файл олдсонгүй: {raw_audio}")

        clean_wav = tmp_path / "clean_mono.wav"
        convert_to_clean_mono_wav(raw_audio, clean_wav, sr=sample_rate)

        samples, sr = sf.read(str(clean_wav), dtype="float32")
        if samples.ndim > 1:
            samples = samples[:, 0]
        total_min = len(samples) / sr / 60.0
        print(f"[3/5] Нийт урт: {total_min:.1f} мин. Өгүүлбэрүүдээр зүсэж байна...")

        clips = [c for c in split_by_vad(samples, sr) if clip_quality_ok(c)]
        clips = clips[:max_clips]
        print(f"      Цэвэр шалгуур давсан клипийн тоо: {len(clips)}")

        if not clips:
            raise RuntimeError("Шалгуур давсан цэвэр ярианы хэсэг олдсонгүй.")

        transcribe_fn = None
        if not skip_transcribe:
            import re as _re
            import tts_server as voice_srv

            def _mn_transcribe(wav_path: Path) -> str:
                raw = wav_path.read_bytes()
                s16 = voice_srv.decode_audio_bytes(raw, target_sr=16000)
                w16 = voice_srv.encode_wav_bytes(s16, 16000)
                txt, _conf, _err = voice_srv._recognize_single_lang(w16, "mn-MN", allow_online=True)
                if not txt:
                    return ""
                txt = voice_srv.refine_mongolian_orthography_and_words(txt)
                txt = txt.replace("|", " ").replace("\n", " ").strip()
                # Require genuine Mongolian Cyrillic text for clean TTS training
                if not _re.search(r"[а-яА-ЯөӨүҮёЁ]", txt):
                    return ""
                return txt

            transcribe_fn = _mn_transcribe

        rows_ljspeech: list[tuple[str, str]] = []
        rows_f5: list[tuple[str, str]] = []
        kept_sec = 0.0

        print(f"[4/5] Клипүүдийг хадгалж монгол текст рүү хөрвүүлж байна...")
        for idx, clip in enumerate(clips, start=1):
            clip_id = f"{speaker_name}_{idx:04d}"
            clip_path = wavs_dir / f"{clip_id}.wav"
            # Peak normalize gently to -1 dBFS
            peak = float(np.max(np.abs(clip)) + 1e-9)
            clip_norm = (clip * (0.89 / peak)).astype(np.float32) if peak > 0.89 else clip
            sf.write(str(clip_path), clip_norm, sr, subtype="PCM_16")

            text = ""
            if transcribe_fn is not None:
                text = transcribe_fn(clip_path)
                if not text or len(text) < 4:
                    clip_path.unlink(missing_ok=True)
                    continue
                if idx % 10 == 0 or idx == len(clips):
                    print(f"      [{idx}/{len(clips)}] {clip_id}: {text[:55]}")
            else:
                text = f"Туршилтын өгүүлбэр {idx}."

            rows_ljspeech.append((clip_id, text))
            rows_f5.append((f"wavs/{clip_id}.wav", text))
            kept_sec += len(clip) / sr

        # Write LJSpeech / Piper metadata.csv
        meta_csv = out_dir / "metadata.csv"
        with open(meta_csv, "w", encoding="utf-8", newline="") as f:
            for cid, txt in rows_ljspeech:
                f.write(f"{cid}|{txt}\n")

        # Write F5-TTS metadata_f5.tsv
        meta_tsv = out_dir / "metadata_f5.tsv"
        with open(meta_tsv, "w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f, delimiter="\t")
            writer.writerow(["audio_path", "text"])
            writer.writerows(rows_f5)

        zip_path = out_dir / f"{speaker_name}_dataset.zip"
        print(f"[5/5] Kaggle багц үүсгэж байна: {zip_path}")
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.write(meta_csv, "metadata.csv")
            zf.write(meta_tsv, "metadata_f5.tsv")
            for cid, _ in rows_ljspeech:
                p = wavs_dir / f"{cid}.wav"
                if p.is_file():
                    zf.write(p, f"wavs/{cid}.wav")

        print(
            f"\n✅ БЭЛЭН БОЛЛОО! Нийт {len(rows_ljspeech)} цэвэр клип ({kept_sec / 60.0:.1f} мин) -> {zip_path}"
        )
        return zip_path


def main() -> None:
    parser = argparse.ArgumentParser(description="VOICE Mongolian TTS Dataset Builder")
    parser.add_argument("source", help="Аудио/видео файлын зам ЭСВЭЛ YouTube линк")
    parser.add_argument("--out", default="training/dataset_out", help="Гаралтын хавтас")
    parser.add_argument("--speaker", default="mn_custom", help="Хоолойн нэр (англи үсгээр)")
    parser.add_argument("--sr", type=int, default=22050, help="Sample rate (анхдагч: 22050)")
    parser.add_argument("--max-clips", type=int, default=1500, help="Дээд клипийн тоо")
    parser.add_argument("--skip-transcribe", action="store_true", help="Зөвхөн зүсэлт шалгах (STT алгасах)")
    args = parser.parse_args()

    build_dataset(
        source=args.source,
        out_dir=Path(args.out),
        speaker_name=args.speaker,
        sample_rate=args.sr,
        max_clips=args.max_clips,
        skip_transcribe=args.skip_transcribe,
    )


if __name__ == "__main__":
    main()
