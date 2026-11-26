"""Step 1: synthesize the narration with the local Piper voice and lay out the timeline.

Run from backend/:  .venv/Scripts/python ../video/build_audio.py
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
LEAD_IN = {1: 2.2, 2: 1.0, 3: 1.4, 4: 1.0, 5: 0.8, 6: 1.0}
GAP = 0.9
SCENE_TAIL = 1.2
END_CARD = 6.0

script = json.loads((HERE / "narration.json").read_text(encoding="utf-8"))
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
        t += LEAD_IN[sc]
    wav = voice_service.synthesize(line["text"], "ar")
    (OUT / f"voice_{line['id']}.wav").write_bytes(wav)
    with wave.open(io.BytesIO(wav)) as w:
        dur = w.getnframes() / w.getframerate()
    sub = script.get("subtitles", {}).get(line["id"], line["text"])
    lines.append({"id": line["id"], "scene": sc, "start": round(t, 2), "end": round(t + dur, 2), "text": sub})
    t += dur + GAP
last = scenes[max(scenes)]
last["end"] = round(t + SCENE_TAIL, 2)
total = round(last["end"] + END_CARD, 2)
timeline = {"scenes": {str(k): v for k, v in scenes.items()}, "lines": lines, "end_card": last["end"], "total": total}
(OUT / "timeline.json").write_text(json.dumps(timeline, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(timeline, ensure_ascii=False, indent=1))
