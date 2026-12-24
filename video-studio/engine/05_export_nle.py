"""
Stage 5: NLE Project Exporter (DaVinci Resolve FCPXML v1.10 + CapCut Desktop Draft)
Converts timeline.json from the Story Director into editable native timelines:
  1) DaVinci Resolve / Final Cut Pro: Hand_Made_Cinematic.fcpxml
     - File -> Import -> Timeline... in DaVinci Resolve (Free or Studio)
     - Includes cuts, speed ramps, AI-tracked reframing transforms, markers, and BGM lane
  2) CapCut Desktop Draft: capcut_draft/ (draft_content.json + draft_meta_info.json)
     - Copy folder into %LOCALAPPDATA%/CapCut/User Data/Projects/com.lveditor.draft/
"""
import os
import json
import uuid
import time
from urllib.parse import quote
import xml.etree.ElementTree as ET
from xml.dom import minidom

ENGINE_OUT = r"c:\Users\enhtv\Documents\voice app\video-studio\engine\out"
TIMELINE_PATH = os.path.join(ENGINE_OUT, "timeline.json")
EXPORT_DIR = os.path.join(ENGINE_OUT, "nle_export")
CAPCUT_DIR = os.path.join(EXPORT_DIR, "capcut_draft")

SOURCE_VIDEO = r"c:\Users\enhtv\Documents\voice app\video-studio\remotion-studio\public\source_cinema.mp4"
BGM_AUDIO = r"c:\Users\enhtv\Documents\voice app\video-studio\remotion-studio\public\bgm_christmas.wav"

os.makedirs(CAPCUT_DIR, exist_ok=True)


def to_file_url(win_path: str) -> str:
    norm = win_path.replace("\\", "/")
    return "file:///" + quote(norm, safe="/:")


def frames_to_fcpx(frames: int, fps: int = 30) -> str:
    # Exact rational time for 30fps (e.g., 100/3000s -> frames*100 / (fps*100)s)
    return f"{frames * 100}/{fps * 100}s"


def sec_to_fcpx(sec: float, fps: int = 30) -> str:
    return frames_to_fcpx(int(round(sec * fps)), fps)


def export_fcpxml(tl: dict) -> str:
    fps = int(tl["fps"])
    w, h = int(tl["width"]), int(tl["height"])
    shots = tl["shots"]

    fcpxml = ET.Element("fcpxml", version="1.10")
    resources = ET.SubElement(fcpxml, "resources")

    ET.SubElement(
        resources,
        "format",
        id="r1",
        name=f"FFVideoFormat{h}p{fps}",
        frameDuration=f"100/{fps * 100}s",
        width=str(w),
        height=str(h),
        colorSpace="1-1-1 (Rec. 709)",
    )

    # Source video asset (169.8s)
    v_asset = ET.SubElement(
        resources,
        "asset",
        id="r2",
        name="source_cinema.mp4",
        uid=str(uuid.uuid4()).upper(),
        start="0s",
        duration=sec_to_fcpx(169.8, fps),
        hasVideo="1",
        format="r1",
        hasAudio="1",
        audioSources="1",
        audioChannels="2",
        audioRate="44100",
    )
    ET.SubElement(v_asset, "media-rep", kind="original-media", src=to_file_url(SOURCE_VIDEO))

    # BGM audio asset (120s)
    a_asset = ET.SubElement(
        resources,
        "asset",
        id="r3",
        name="bgm_christmas.wav",
        uid=str(uuid.uuid4()).upper(),
        start="0s",
        duration=sec_to_fcpx(120.0, fps),
        hasVideo="0",
        hasAudio="1",
        audioSources="1",
        audioChannels="2",
        audioRate="44100",
    )
    ET.SubElement(a_asset, "media-rep", kind="original-media", src=to_file_url(BGM_AUDIO))

    lib = ET.SubElement(fcpxml, "library")
    evt = ET.SubElement(lib, "event", name="AI_Cinematic_Edit")
    proj = ET.SubElement(evt, "project", name="Hand_Made_Cinematic_V3")
    seq = ET.SubElement(
        proj,
        "sequence",
        format="r1",
        duration=frames_to_fcpx(tl["totalFrames"], fps),
        tcStart="0s",
        tcFormat="NDF",
        audioLayout="stereo",
        audioRate="48k",
    )
    spine = ET.SubElement(seq, "spine")

    cur_offset = 0
    for idx, sh in enumerate(shots):
        dur_f = int(sh["durationFrames"])
        src_start_f = int(round(sh["srcStart"] * fps))
        speed = float(sh.get("speed", 1.0))

        clip = ET.SubElement(
            spine,
            "asset-clip",
            ref="r2",
            name=f"{idx+1:02d}_{sh['id']}",
            offset=frames_to_fcpx(cur_offset, fps),
            start=frames_to_fcpx(src_start_f, fps),
            duration=frames_to_fcpx(dur_f, fps),
            tcFormat="NDF",
        )

        # AI-tracked reframing transform (locked framing at start scale so editor can tweak cleanly)
        scale_val = round(float(sh.get("scaleStart", 1.0)), 3)
        # Convert normalized anchor (0..1) into subtle FCPXML position offset
        pos_x = round((0.5 - float(sh.get("anchorX", 0.5))) * 18.0 * (scale_val - 1.0) * 10, 2)
        pos_y = round((float(sh.get("anchorY", 0.5)) - 0.5) * 12.0 * (scale_val - 1.0) * 10, 2)
        if scale_val > 1.005:
            ET.SubElement(
                clip,
                "adjust-transform",
                position=f"{pos_x} {pos_y}",
                scale=f"{scale_val} {scale_val}",
            )

        # Speed ramp / timelapse timeMap
        if abs(speed - 1.0) > 0.01:
            tmap = ET.SubElement(clip, "timeMap")
            ET.SubElement(tmap, "timept", time="0s", value=frames_to_fcpx(src_start_f, fps), interp="linear")
            src_end_f = int(round(sh["srcEnd"] * fps))
            ET.SubElement(
                tmap,
                "timept",
                time=frames_to_fcpx(dur_f, fps),
                value=frames_to_fcpx(src_end_f, fps),
                interp="linear",
            )

        # Editor marker with Story Director note + J/L-cut guidance
        note = (
            f"[{sh['shotType'].upper()}] anchor=({sh['anchorX']},{sh['anchorY']}) "
            f"J-cut={sh.get('audioLeadSec',0)}s L-cut={sh.get('audioTrailSec',0)}s "
            f"music={sh.get('musicLevel',0.15)}"
        )
        ET.SubElement(
            clip,
            "marker",
            start=frames_to_fcpx(src_start_f, fps),
            duration=frames_to_fcpx(1, fps),
            value=sh["id"],
            note=note,
        )

        # Attach BGM track on lane -1 at the first clip spanning the full timeline
        if idx == 0:
            bgm = ET.SubElement(
                clip,
                "asset-clip",
                ref="r3",
                lane="-1",
                name="BGM_Christmas_Score",
                offset=frames_to_fcpx(src_start_f, fps),
                start="0s",
                duration=frames_to_fcpx(tl["totalFrames"], fps),
                audioRole="music",
            )
            ET.SubElement(bgm, "adjust-volume", amount="-16dB")

        cur_offset += dur_f

    raw_xml = ET.tostring(fcpxml, encoding="utf-8")
    pretty = minidom.parseString(raw_xml).toprettyxml(indent="  ", encoding="utf-8").decode("utf-8")
    out_path = os.path.join(EXPORT_DIR, "Hand_Made_Cinematic.fcpxml")
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(pretty)
    return out_path


def export_capcut_draft(tl: dict) -> str:
    fps = int(tl["fps"])
    w, h = int(tl["width"]), int(tl["height"])
    shots = tl["shots"]
    us_per_frame = 1_000_000 / fps

    video_materials = []
    speed_materials = []
    video_segments = []

    cur_us = 0
    for idx, sh in enumerate(shots):
        mat_id = str(uuid.uuid4()).upper()
        spd_id = str(uuid.uuid4()).upper()
        seg_id = str(uuid.uuid4()).upper()

        src_start_us = int(round(sh["srcStart"] * 1_000_000))
        src_dur_us = int(round((sh["srcEnd"] - sh["srcStart"]) * 1_000_000))
        target_dur_us = int(round(sh["durationFrames"] * us_per_frame))
        speed = float(sh.get("speed", 1.0))
        scale_val = round(float(sh.get("scaleStart", 1.0)), 3)

        video_materials.append({
            "id": mat_id,
            "type": "video",
            "path": SOURCE_VIDEO,
            "material_name": "source_cinema.mp4",
            "width": w,
            "height": h,
            "duration": 169_800_000,
        })
        speed_materials.append({
            "id": spd_id,
            "type": "speed",
            "mode": 0,
            "speed": speed,
            "curve_speed": None,
        })
        video_segments.append({
            "id": seg_id,
            "material_id": mat_id,
            "extra_material_refs": [spd_id],
            "speed": speed,
            "volume": float(sh.get("voiceVol", 1.0)),
            "source_timerange": {"start": src_start_us, "duration": src_dur_us},
            "target_timerange": {"start": cur_us, "duration": target_dur_us},
            "clip": {
                "alpha": 1.0,
                "rotation": 0.0,
                "scale": {"x": scale_val, "y": scale_val},
                "transform": {
                    "x": round((0.5 - float(sh.get("anchorX", 0.5))) * 0.25, 3),
                    "y": round((float(sh.get("anchorY", 0.5)) - 0.5) * 0.20, 3),
                },
            },
            "visible": True,
        })
        cur_us += target_dur_us

    bgm_mat_id = str(uuid.uuid4()).upper()
    bgm_seg_id = str(uuid.uuid4()).upper()

    draft_content = {
        "id": str(uuid.uuid4()).upper(),
        "version": 360000,
        "fps": float(fps),
        "duration": cur_us,
        "canvas_config": {"width": w, "height": h, "ratio": "16:9"},
        "materials": {
            "videos": video_materials,
            "audios": [
                {
                    "id": bgm_mat_id,
                    "type": "extract_music",
                    "path": BGM_AUDIO,
                    "name": "bgm_christmas.wav",
                    "duration": 120_000_000,
                }
            ],
            "speeds": speed_materials,
            "texts": [],
        },
        "tracks": [
            {"id": str(uuid.uuid4()).upper(), "type": "video", "attribute": 0, "segments": video_segments},
            {
                "id": str(uuid.uuid4()).upper(),
                "type": "audio",
                "attribute": 0,
                "segments": [
                    {
                        "id": bgm_seg_id,
                        "material_id": bgm_mat_id,
                        "volume": 0.22,
                        "source_timerange": {"start": 0, "duration": cur_us},
                        "target_timerange": {"start": 0, "duration": cur_us},
                        "visible": True,
                    }
                ],
            },
        ],
    }

    now_us = int(time.time() * 1_000_000)
    draft_meta = {
        "draft_id": draft_content["id"],
        "draft_name": "Hand_Made_Cinematic_AI",
        "draft_fold_path": CAPCUT_DIR,
        "tm_draft_create": now_us,
        "tm_draft_modified": now_us,
        "tm_duration": cur_us,
    }

    content_path = os.path.join(CAPCUT_DIR, "draft_content.json")
    meta_path = os.path.join(CAPCUT_DIR, "draft_meta_info.json")
    with open(content_path, "w", encoding="utf-8") as f:
        json.dump(draft_content, f, ensure_ascii=False, indent=2)
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(draft_meta, f, ensure_ascii=False, indent=2)
    return content_path


def write_readme():
    readme = """# NLE Export (DaVinci Resolve & CapCut Desktop)

AI Story Director (`02_director.py` -> `timeline.json`)-ийн үүсгэсэн бэлэн монтаж:

## 1. DaVinci Resolve (Free / Studio) — Хамгийн найдвартай
1. DaVinci Resolve нээгээд шинэ Project үүсгэнэ.
2. Дээд цэснээс **File → Import → Timeline...** дарна.
3. `Hand_Made_Cinematic.fcpxml` файлыг сонгоно.
4. Бүх cut, speed ramp (2.2x / 2.5x), AI нүүрний reframe transform, timeline marker тэмдэглэгээ, болон арын хөгжмийн зам шууд ороод ирнэ — одоо гараараа хүссэн кадраа нарийн засаж, өнгө/дуугаа өнгөлөхөд бэлэн!

## 2. CapCut Desktop
1. `capcut_draft` хавтсыг бүтнээр нь дараах зам руу хуулна:
   `%LOCALAPPDATA%\\CapCut\\User Data\\Projects\\com.lveditor.draft\\Hand_Made_Cinematic_AI`
2. CapCut Desktop-ийг дахин нээхэд **Hand_Made_Cinematic_AI** төсөл жагсаалтад гарч ирнэ.
"""
    with open(os.path.join(EXPORT_DIR, "README_IMPORT.md"), "w", encoding="utf-8") as f:
        f.write(readme)


def main():
    with open(TIMELINE_PATH, "r", encoding="utf-8") as f:
        tl = json.load(f)

    fcpx_path = export_fcpxml(tl)
    capcut_path = export_capcut_draft(tl)
    write_readme()

    # Validate XML & JSON
    tree = ET.parse(fcpx_path)
    clips = tree.findall(".//spine/asset-clip")
    markers = tree.findall(".//marker")
    with open(capcut_path, "r", encoding="utf-8") as f:
        cc = json.load(f)

    print(f"FCPXML OK  : {fcpx_path} ({len(clips)} clips, {len(markers)} markers)")
    print(f"CapCut OK  : {capcut_path} ({len(cc['tracks'][0]['segments'])} video segs, {len(cc['tracks'][1]['segments'])} audio segs)")


if __name__ == "__main__":
    main()
