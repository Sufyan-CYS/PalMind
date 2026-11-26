"""Speak the same test sentences with every built-in Leva-TTS (Levantine Arabic) voice.

Run with the TTS environment:  tools\\tts-venv\\Scripts\\python tools\\leva_samples.py [--clone my_voice.wav]
Writes data/cache/voice-samples/leva_<speaker>_<n>.wav - listen and pick a voice.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import soundfile as sf
from leva_tts import SPEAKERS, LevaTTS

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "cache" / "voice-samples"
LINES = [
    "يا هلا ومرحبا فيك بمدينة بال مايند! اشتقنالك، منيح إنك رجعت.",
    "ولا يهمّك يا بطل، الغلط جزء من التعلّم. يلّا نجرّب كمان مرّة على مهل.",
    "خُد نفس عميق من أنفك… وهلّق انفخ الشمعة بشويش. إنت قوي.",
]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--clone", help="a 3-10 s recording of a consenting Palestinian speaker (wav)")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    tts = LevaTTS(device="cuda", preprocess_text=True, verbose=False)
    voices = list(SPEAKERS) if not args.clone else ["clone"]
    for sp in voices:
        for i, line in enumerate(LINES, 1):
            if args.clone:
                wav, sr = tts.zero_shot_synthesize(line, args.clone)
            else:
                wav, sr = tts.synthesize(line, speaker=sp, temperature=0.65)
            path = OUT / f"leva_{sp}_{i}.wav"
            sf.write(path, wav, sr)
        print("voice", sp, "done")
    print("Samples in", OUT)


if __name__ == "__main__":
    main()
