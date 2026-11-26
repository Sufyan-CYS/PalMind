"""Step 1: synthesize the narration with the local Piper voice and lay out the timeline.

Run from backend/:  .venv/Scripts/python ../video/build_audio.py [narration.json] [timeline.json]
Writes video/out/voice_<id>.wav and video/out/timeline.json (scene start/end, line times).
"""
from __future__ import annotations

import io
import json
import sys
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "backend"))
from app.services import voice_service  # noqa: E402

OUT = HERE / "out"
OUT.mkdir(exist_ok=True)

# seconds of silence before each line, and the minimum length of each scene
LEAD_IN = {1: 2.2, 2: 1.0, 3: 1.4, 4: 1.0, 5: 1.0, 6: 0.8, 7: 1.0}
GAP = 0.9
SCENE_TAIL = 1.2
END_CARD = 6.0

def to_wav(mp3: bytes) -> bytes:
    """Decode the online narrator's MP3 to 16-bit mono WAV (the renderer mixes WAV)."""
    import av

    pcm = bytearray()
    with av.open(io.BytesIO(mp3)) as c:
        rate = c.streams.audio[0].rate
        rs = av.AudioResampler(format="s16", layout="mono", rate=rate)
        for f in c.decode(audio=0):
            for o in rs.resample(f):
                pcm += bytes(o.planes[0])[: o.samples * 2]
        for o in rs.resample(None):
            pcm += bytes(o.planes[0])[: o.samples * 2]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(bytes(pcm))
    return buf.getvalue()


NARRATION = sys.argv[1] if len(sys.argv) > 1 else "narration.json"
TIMELINE = sys.argv[2] if len(sys.argv) > 2 else "timeline.json"
script = json.loads((HERE / NARRATION).read_text(encoding="utf-8"))
t = 0.0
scenes: dict[int, dict] = {}
lines = []
for line in script["lines"]:
    sc = line["scene"]
    if sc not in scenes:
        if scenes:
            prev = scenes[max(scenes)]
            prev["end"] = round(t + SCENE_TAIL, 2)
            t = prev["end"]
        scenes[sc] = {"start": round(t, 2)}
        t += LEAD_IN.get(sc, 1.0) if NARRATION == "narration.json" else 1.0
    audio, media = voice_service.synthesize_any(line["text"], "ar")  # online narrator if configured, else Piper
    wav = audio if media == "audio/wav" else to_wav(audio)
    (OUT / f"voice_{line['id']}.wav").write_bytes(wav)
    with wave.open(io.BytesIO(wav)) as w:
        dur = w.getnframes() / w.getframerate()
    sub = script.get("subtitles", {}).get(line["id"], line["text"])
    lines.append({"id": line["id"], "scene": sc, "start": round(t, 2), "end": round(t + dur, 2), "text": sub})
    t += dur + GAP
last = scenes[max(scenes)]
last["end"] = round(t + SCENE_TAIL, 2)
total = round(last["end"] + END_CARD, 2)
timeline = {"scenes": {str(k): v for k, v in scenes.items()}, "lines": lines, "end_card": last["end"], "total": total,
            "style": script.get("style", "story"), "calm_scene": script.get("calm_scene")}
(OUT / TIMELINE).write_text(json.dumps(timeline, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(timeline, ensure_ascii=False, indent=1))
