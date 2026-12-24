"""
Stage 1: AI Video Understanding
Analyzes raw video for face coordinates (MediaPipe/OpenCV), motion energy,
scene cuts, and speech envelope -> outputs analysis.json for the Story Director.
"""
import os
import sys
import json
import wave
import subprocess
import numpy as np
import cv2

SRC = r"C:\Users\enhtv\.gemini\antigravity\brain\cd4bef79-4024-484b-a595-89fc46b5d641\.user_uploaded\media_1798002047814_adf5e72e.mp4"
OUT_DIR = r"c:\Users\enhtv\Documents\voice app\video-studio\engine\out"
os.makedirs(OUT_DIR, exist_ok=True)
ANALYSIS_PATH = os.path.join(OUT_DIR, "analysis.json")
WAV_PATH = os.path.join(OUT_DIR, "audio_mono.wav")

def extract_audio_envelope(video_path, sample_hz=5):
    subprocess.run(
        ["ffmpeg", "-y", "-i", video_path, "-ac", "1", "-ar", "16000", "-f", "wav", WAV_PATH],
        check=True, stderr=subprocess.DEVNULL
    )
    with wave.open(WAV_PATH, "rb") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    step = sr // sample_hz
    env_db = []
    for i in range(0, len(samples), step):
        chunk = samples[i:i+step]
        if len(chunk) == 0:
            break
        rms = float(np.sqrt(np.mean(chunk ** 2)) + 1e-7)
        db = float(20.0 * np.log10(rms))
        env_db.append(round(db, 1))
    return env_db

def analyze_video(video_path, hflip=True, sample_hz=5):
    env_db = extract_audio_envelope(video_path, sample_hz=sample_hz)

    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration = total_frames / fps
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")

    step_frames = max(1, int(round(fps / sample_hz)))
    timeline = []
    prev_gray = None
    smooth_face = [0.32, 0.52, 0.24, 0.34]  # fallback prior

    f_idx = 0
    s_idx = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        if f_idx % step_frames == 0:
            if hflip:
                frame = cv2.flip(frame, 1)
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

            # Face detection
            faces = face_cascade.detectMultiScale(gray, scaleFactor=1.12, minNeighbors=4, minSize=(48, 48))
            face_found = False
            if len(faces) > 0:
                # Pick largest face
                fx, fy, fw, fh = max(faces, key=lambda b: b[2] * b[3])
                cx = (fx + fw / 2.0) / w
                cy = (fy + fh / 2.0) / h
                nw = fw / w
                nh = fh / h
                # Smooth EMA so camera tracking never jitters
                alpha = 0.28
                smooth_face = [
                    smooth_face[0] * (1 - alpha) + cx * alpha,
                    smooth_face[1] * (1 - alpha) + cy * alpha,
                    smooth_face[2] * (1 - alpha) + nw * alpha,
                    smooth_face[3] * (1 - alpha) + nh * alpha,
                ]
                face_found = True

            # Motion energy + scene change score
            motion = 0.0
            if prev_gray is not None:
                diff = cv2.absdiff(gray, prev_gray)
                motion = float(np.mean(diff) / 255.0)
            prev_gray = gray

            t_sec = round(f_idx / fps, 2)
            db = env_db[s_idx] if s_idx < len(env_db) else -60.0
            timeline.append({
                "t": t_sec,
                "face_found": face_found,
                "face": [round(v, 3) for v in smooth_face],
                "motion": round(motion, 4),
                "db": db,
                "speaking": db > -31.0,
            })
            s_idx += 1
        f_idx += 1

    cap.release()

    # Compute summary stats
    face_hits = sum(1 for x in timeline if x["face_found"])
    result = {
        "source": video_path,
        "width": w,
        "height": h,
        "fps": round(fps, 2),
        "duration": round(duration, 2),
        "sample_hz": sample_hz,
        "face_detection_rate": round(face_hits / max(1, len(timeline)), 3),
        "samples": timeline,
    }
    with open(ANALYSIS_PATH, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    print(f"Analyzed {len(timeline)} samples ({duration:.1f}s), face hit rate={result['face_detection_rate']*100:.1f}%")
    print("Saved:", ANALYSIS_PATH)

if __name__ == "__main__":
    analyze_video(SRC, hflip=True, sample_hz=5)
