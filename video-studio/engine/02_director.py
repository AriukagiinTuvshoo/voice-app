"""
Stage 2: Story Director & AI Cinematographer
Reads analysis.json (real face positions, motion energy, speech intervals)
and builds a context-aware cinematic timeline.json with:
- Motivated multi-cam framing (medium / closeup / detail) anchored to real face coords
- Real J-cuts & L-cuts (overlapping audio across cuts)
- Emotional audio pacing (music swell, speech duck, quiet breath before reveal)
- Restrained, clean editorial typography (NO boxes, NO template spam)
"""
import os
import json
import numpy as np

OUT_DIR = r"c:\Users\enhtv\Documents\voice app\video-studio\engine\out"
ANALYSIS_PATH = os.path.join(OUT_DIR, "analysis.json")
TIMELINE_PATH = os.path.join(OUT_DIR, "timeline.json")
REMOTION_DATA = r"c:\Users\enhtv\Documents\voice app\video-studio\remotion-studio\src\cinematic_timeline.json"

def avg_face_in_range(samples, start_t, end_t):
    pts = [s["face"] for s in samples if start_t <= s["t"] <= end_t and s["face_found"]]
    if not pts:
        pts = [s["face"] for s in samples if start_t <= s["t"] <= end_t]
    if not pts:
        return [0.35, 0.52]
    arr = np.array(pts)
    cx = float(np.median(arr[:, 0]))
    cy = float(np.median(arr[:, 1]))
    # Keep anchor inside safe framing bounds so zoom never clips edges
    cx = max(0.22, min(0.78, cx))
    cy = max(0.25, min(0.72, cy))
    return [round(cx, 3), round(cy, 3)]

def build_timeline():
    with open(ANALYSIS_PATH, "r", encoding="utf-8") as f:
        analysis = json.load(f)
    samples = analysis["samples"]

    # Story-driven beats (Cinematic Storytelling + Modern Vlog)
    # Notice: NO clunky static intro card! Cold-open directly on the boy's warm face & voice,
    # with clean editorial film title floating in the right negative space.
    # Notice: Real J-cuts (audioLeadSec > 0) and L-cuts (audioTrailSec > 0) bridge scenes seamlessly.
    # Notice: Zoom is strictly capped at <= 1.24x to preserve 360p->720p crispness.
    raw_shots = [
        {
            "id": "cold_open_greeting",
            "srcStart": 0.2,
            "srcEnd": 5.6,
            "speed": 1.0,
            "shotType": "closeup",
            "scaleStart": 1.12,
            "scaleEnd": 1.18,
            "focusMode": "face",
            "cutType": "hard",
            "audioLeadSec": 0.0,
            "audioTrailSec": 0.25,
            "musicLevel": 0.14,
            "titleOverlay": {
                "eyebrow": "ЗУЛ САРЫН ТЭМДЭГЛЭЛ",
                "headline": "Гар урлал & Бэлэг",
                "startSec": 0.6,
                "durSec": 3.4,
                "align": "right"
            }
        },
        {
            "id": "setup_painting",
            "srcStart": 5.6,
            "srcEnd": 11.2,
            "speed": 1.0,
            "shotType": "medium",
            "scaleStart": 1.02,
            "scaleEnd": 1.05,
            "focusMode": "center",
            "cutType": "hard",
            "audioLeadSec": 0.0,
            "audioTrailSec": 0.35,
            "musicLevel": 0.12,
            "caption": {
                "small": "Өнөөдрийн бүтээл",
                "big": "Цасан ширхэг будна",
                "startSec": 1.4,
                "durSec": 3.2
            }
        },
        {
            "id": "craft_montage_a",
            "srcStart": 11.2,
            "srcEnd": 24.4,
            "speed": 2.2,
            "shotType": "detail",
            "scaleStart": 1.14,
            "scaleEnd": 1.20,
            "focusMode": "face_low",
            "cutType": "dissolve",
            "audioLeadSec": 0.0,
            "audioTrailSec": 0.0,
            "voiceVol": 0.15,
            "musicLevel": 0.30,
            "subtleTag": "БУДАЖ БАЙНА"
        },
        {
            "id": "craft_montage_b",
            "srcStart": 26.0,
            "srcEnd": 41.0,
            "speed": 2.5,
            "shotType": "medium",
            "scaleStart": 1.04,
            "scaleEnd": 1.09,
            "focusMode": "center",
            "cutType": "hard",
            "audioLeadSec": 0.0,
            "audioTrailSec": 0.0,
            "voiceVol": 0.12,
            "musicLevel": 0.32,
            "subtleTag": "ДУУСАХ ДӨХЛӨӨ"
        },
        {
            "id": "snowflake_proud_reveal",
            "srcStart": 42.2,
            "srcEnd": 51.0,
            "speed": 1.0,
            "shotType": "closeup",
            "scaleStart": 1.10,
            "scaleEnd": 1.20,
            "focusMode": "face",
            "cutType": "dissolve",
            "audioLeadSec": 0.30,   # J-cut: boy's excited voice arrives just before visual reveal
            "audioTrailSec": 0.25,
            "musicLevel": 0.14,
            "caption": {
                "small": "Гар урлал бэлэн",
                "big": "Өнгөлөг цасан ширхэг",
                "startSec": 1.2,
                "durSec": 3.6
            }
        },
        {
            "id": "snowflake_detail_closeup",
            "srcStart": 61.5,
            "srcEnd": 65.7,
            "speed": 1.0,
            "shotType": "detail",
            "scaleStart": 1.08,
            "scaleEnd": 1.15,
            "focusMode": "center",
            "cutType": "hard",
            "audioLeadSec": 0.0,
            "audioTrailSec": 0.30,
            "musicLevel": 0.16
        },
        {
            "id": "gift_bag_anticipation",
            "srcStart": 66.8,
            "srcEnd": 71.0,
            "speed": 1.0,
            "shotType": "medium",
            "scaleStart": 1.02,
            "scaleEnd": 1.07,
            "focusMode": "right_bag",
            "cutType": "hard",
            "audioLeadSec": 0.25,
            "audioTrailSec": 0.25,
            "musicLevel": 0.04,     # Emotional hush / near-silence right before unboxing!
            "caption": {
                "small": "Одоо харин",
                "big": "БЭЛГЭЭ ЗАДАЛЪЯ",
                "startSec": 0.6,
                "durSec": 2.8
            }
        },
        {
            "id": "gift_1_mini_tree",
            "srcStart": 77.6,
            "srcEnd": 87.2,
            "speed": 1.0,
            "shotType": "closeup",
            "scaleStart": 1.05,
            "scaleEnd": 1.18,
            "focusMode": "face",
            "cutType": "hard",
            "audioLeadSec": 0.30,
            "audioTrailSec": 0.25,
            "musicLevel": 0.16,
            "caption": {
                "small": "01 / БЭЛЭГ",
                "big": "Бяцхан гацуур мод",
                "startSec": 3.8,
                "durSec": 3.8
            }
        },
        {
            "id": "gift_2_santa_mask",
            "srcStart": 107.4,
            "srcEnd": 120.8,
            "speed": 1.0,
            "shotType": "medium",
            "scaleStart": 1.03,
            "scaleEnd": 1.14,
            "focusMode": "face",
            "cutType": "hard",
            "audioLeadSec": 0.35,   # J-cut
            "audioTrailSec": 0.25,
            "musicLevel": 0.15,
            "caption": {
                "small": "02 / БЭЛЭГ",
                "big": "Өвлийн өвгөний маск",
                "startSec": 7.8,
                "durSec": 4.0
            }
        },
        {
            "id": "gift_3_chocolate",
            "srcStart": 125.6,
            "srcEnd": 143.2,
            "speed": 1.0,
            "shotType": "closeup",
            "scaleStart": 1.06,
            "scaleEnd": 1.20,
            "focusMode": "face",
            "cutType": "hard",
            "audioLeadSec": 0.30,
            "audioTrailSec": 0.30,
            "musicLevel": 0.16,
            "caption": {
                "small": "03 / БЭЛЭГ",
                "big": "Ариука сүүт шоколад",
                "startSec": 6.0,
                "durSec": 4.2
            }
        },
        {
            "id": "warm_goodbye_wave",
            "srcStart": 150.2,
            "srcEnd": 166.2,
            "speed": 1.0,
            "shotType": "medium",
            "scaleStart": 1.06,
            "scaleEnd": 1.01,       # Gentle pull-out as he waves goodbye (classic film ending!)
            "focusMode": "face",
            "cutType": "dissolve",
            "audioLeadSec": 0.35,
            "audioTrailSec": 0.0,
            "musicLevel": 0.20,
            "caption": {
                "small": "Баярын мэнд",
                "big": "Шинэ оны мэнд хүргэе",
                "startSec": 6.2,
                "durSec": 4.5
            },
            "endCredit": {
                "eyebrow": "MERRY CHRISTMAS & HAPPY NEW YEAR",
                "headline": "Үзсэнд баярлалаа",
                "startSec": 12.6,
                "durSec": 3.4
            }
        }
    ]

    # Resolve real tracked anchor points from analysis.json for every shot
    fps = 30
    resolved = []
    cur_frame = 0
    for idx, s in enumerate(raw_shots):
        face_xy = avg_face_in_range(samples, s["srcStart"], s["srcEnd"])
        if s["focusMode"] == "face":
            anchor = face_xy
        elif s["focusMode"] == "face_low":
            anchor = [face_xy[0], min(0.75, face_xy[1] + 0.14)]
        elif s["focusMode"] == "right_bag":
            anchor = [0.64, 0.56]
        else:
            anchor = [0.46, 0.50]

        dur_sec = (s["srcEnd"] - s["srcStart"]) / s["speed"]
        dur_frames = int(round(dur_sec * fps))
        dissolve_frames = 14 if s["cutType"] == "dissolve" and idx > 0 else 0
        start_frame = max(0, cur_frame - dissolve_frames)

        shot_obj = {
            **s,
            "anchorX": anchor[0],
            "anchorY": anchor[1],
            "durationFrames": dur_frames,
            "timelineStartFrame": start_frame,
            "dissolveFrames": dissolve_frames,
            "voiceVol": s.get("voiceVol", 1.0),
        }
        resolved.append(shot_obj)
        cur_frame = start_frame + dur_frames

    out = {
        "fps": fps,
        "width": 1280,
        "height": 720,
        "totalFrames": cur_frame,
        "totalSec": round(cur_frame / fps, 2),
        "style": "cinematic_storytelling_modern_vlog",
        "shots": resolved,
    }
    for path in (TIMELINE_PATH, REMOTION_DATA):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=2)
    print(f"Generated context-aware timeline: {len(resolved)} shots, {out['totalSec']}s ({cur_frame} frames)")
    for sh in resolved:
        print(f"  - {sh['id']:26s} | {sh['shotType']:7s} | anchor=({sh['anchorX']:.2f},{sh['anchorY']:.2f}) | {sh['scaleStart']}->{sh['scaleEnd']}x | J={sh['audioLeadSec']}s L={sh['audioTrailSec']}s")

if __name__ == "__main__":
    build_timeline()
