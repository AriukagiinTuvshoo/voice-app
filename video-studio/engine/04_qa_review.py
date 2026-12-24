"""
Stage 4: AI Quality Reviewer
Inspects the rendered cinematic video for:
- Technical integrity (resolution, fps, audio loudness/clipping)
- Face visibility & framing safety across shots
- Visual pacing & contact sheet export for human/AI visual verification
"""
import os
import json
import subprocess
import cv2
import numpy as np

VIDEO = r"c:\Users\enhtv\Documents\voice app\Hand_Made_V3_Cinematic.mp4"
OUT_DIR = r"c:\Users\enhtv\Documents\voice app\video-studio\engine\out"
REPORT_PATH = os.path.join(OUT_DIR, "qa_report.json")
GRID_PATH = os.path.join(OUT_DIR, "v3_qa_contact_sheet.png")

def run_qa():
    # 1. Audio loudness & peak check
    aud = subprocess.run(
        ["ffmpeg", "-i", VIDEO, "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True, text=True
    )
    mean_vol, max_vol = None, None
    for line in aud.stderr.splitlines():
        if "mean_volume:" in line:
            mean_vol = float(line.split("mean_volume:")[1].split("dB")[0].strip())
        if "max_volume:" in line:
            max_vol = float(line.split("max_volume:")[1].split("dB")[0].strip())

    # 2. Sample 6 key moments across the video + check brightness/clipping/face presence
    cap = cv2.VideoCapture(VIDEO)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    check_secs = [1.8, 7.5, 16.0, 25.5, 42.0, 84.0]
    tiles = []
    checks = []
    for sec in check_secs:
        f_idx = min(total - 1, int(sec * fps))
        cap.set(cv2.CAP_PROP_POS_FRAMES, f_idx)
        ret, frame = cap.read()
        if not ret:
            continue
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = face_cascade.detectMultiScale(gray, 1.12, 4, minSize=(60, 60))
        mean_luma = float(np.mean(gray))
        clipped_pct = float(np.mean(gray > 250) * 100.0)
        checks.append({
            "sec": sec,
            "face_visible": len(faces) > 0,
            "mean_luma": round(mean_luma, 1),
            "highlight_clip_pct": round(clipped_pct, 2),
        })
        tiles.append(cv2.resize(frame, (640, 360)))
    cap.release()

    if len(tiles) == 6:
        row1 = np.hstack(tiles[0:3])
        row2 = np.hstack(tiles[3:6])
        grid = np.vstack([row1, row2])
        cv2.imwrite(GRID_PATH, grid)

    issues = []
    if max_vol is not None and max_vol > -0.2:
        issues.append(f"Audio peak close to clipping ({max_vol} dB)")
    if any(c["highlight_clip_pct"] > 8.0 for c in checks):
        issues.append("High highlight clipping detected in a frame")

    report = {
        "video": VIDEO,
        "resolution": f"{w}x{h}",
        "fps": round(fps, 2),
        "duration_sec": round(total / fps, 2),
        "audio_mean_db": mean_vol,
        "audio_max_db": max_vol,
        "checks": checks,
        "issues": issues,
        "verdict": "PASS" if not issues else "WARN",
    }
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps(report, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    run_qa()
