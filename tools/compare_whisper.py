"""Compare Whisper models on Arabic recordings whose text we know (the narrator voice samples).

Run from backend/:  .venv\\Scripts\\python ..\\tools\\compare_whisper.py small large-v3-turbo
Prints word accuracy (tolerant matching, as used for recitation) and seconds per clip.
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from faster_whisper import WhisperModel  # noqa: E402

from app.core.config import MODELS_DIR, ROOT_DIR  # noqa: E402
from app.services.recitation_service import assess  # noqa: E402

LINES = [
    "يا هلا ومرحبا فيك بمدينة بال مايند! اشتقنالك، منيح إنك رجعت.",
    "ولا يهمّك يا بطل، الغلط جزء من التعلّم. يلّا نجرّب كمان مرّة على مهل.",
    "خُد نفس عميق من أنفك… وهلّق انفخ الشمعة بشويش. إنت قوي.",
]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    clips = sorted((ROOT_DIR / "data" / "cache" / "voice-samples").glob("leva_*_[123].wav"))
    for size in sys.argv[1:] or ["small", "large-v3-turbo"]:
        model = WhisperModel(str(MODELS_DIR / f"whisper-{size}"), device="cpu", compute_type="int8")
        ok = total = 0
        t0 = time.time()
        for c in clips:
            ref = LINES[int(c.stem[-1]) - 1]
            segs, _ = model.transcribe(str(c), language="ar", beam_size=5, vad_filter=False)
            a = assess(ref, " ".join(s.text for s in segs))
            ok += sum(1 for w in a.words if w["status"] == "ok")
            total += len(a.words)
        print(f"{size}: word accuracy {ok / total:.1%} on {len(clips)} clips, {(time.time() - t0) / len(clips):.1f} s per clip")


if __name__ == "__main__":
    main()
