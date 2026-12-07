# PalMind short film — «المدرسة إحنا»

A ~110-second animated film: children in Gaza return to learning in a tent school with PalMind,
working fully offline. Illustrated characters (Hakeem, Noor, Sami and friends from the app), Palestinian
dialect narration from the local Piper voice, Arabic subtitles and generated background music.

Everything is produced locally from code, no stock footage and no cloud service:

| Step | File | What it does |
|---|---|---|
| 1 | `narration.json` | the story's narration lines (edit the text here) |
| 2 | `build_audio.py` | speaks each line with Piper and writes the timeline (`out/timeline.json`) |
| 3 | `scene.html` | all scenes, drawn in SVG and driven by time `render(t)` |
| 4 | `render.py` | headless Chrome draws each frame, numpy makes the music, PyAV encodes H.264 + AAC |

```powershell
cd backend
.\.venv\Scripts\python ..\video\build_audio.py
.\.venv\Scripts\python ..\video\render.py              # -> video\out\palmind-gaza.mp4 (1920x1080, 24 fps)
.\.venv\Scripts\python ..\video\render.py --stills 6 36 59   # quick PNG checks
```

`video/out/` (audio, frames, the MP4) is generated and not committed.
