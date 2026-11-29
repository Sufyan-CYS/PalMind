"""Free, offline Levantine-Arabic narrator for PalMind (Leva-TTS on the school machine's GPU).

Run next to the PalMind server:
    tools\\tts-venv\\Scripts\\python tools\\leva_server.py --speaker <name>      (or --clone voice.wav)
It listens on http://127.0.0.1:8020 only (never on the network). PalMind asks it for speech when
PALMIND_LOCAL_NARRATOR_URL=http://127.0.0.1:8020 is set in .env, stores every line in
data/content/voice/ and falls back to Piper whenever this server is not running.

POST /speak  {"text": "..."}  ->  audio/wav     GET /health -> {"ok": true, "voice": "..."}
Model licence: Leva-TTS is CC-BY-NC-4.0 (non-commercial use).
"""
from __future__ import annotations

import argparse
import io
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import soundfile as sf
from leva_tts import LevaTTS
from voice_trim import tidy

MAX_CHARS = 600
_lock = threading.Lock()  # one synthesis at a time on the GPU


def build(args):
    tts = LevaTTS(device=args.device, preprocess_text=True, verbose=False)

    def speak(text: str) -> bytes:
        with _lock:
            if args.clone:
                wav, sr = tts.zero_shot_synthesize(text, args.clone)
            else:
                wav, sr = tts.synthesize(text, speaker=args.speaker, temperature=0.65)
        wav = tidy(wav, sr, text)  # no silent start, no babble after a lone word or letter sound
        buf = io.BytesIO()
        sf.write(buf, wav, sr, format="WAV", subtype="PCM_16")
        return buf.getvalue()

    voice = f"clone:{args.clone}" if args.clone else args.speaker

    class Handler(BaseHTTPRequestHandler):
        def _send(self, code: int, body: bytes, ctype: str) -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):  # noqa: N802
            if self.path == "/health":
                self._send(200, json.dumps({"ok": True, "voice": voice}).encode(), "application/json")
            else:
                self._send(404, b"{}", "application/json")

        def do_POST(self):  # noqa: N802
            if self.path != "/speak":
                return self._send(404, b"{}", "application/json")
            try:
                n = min(int(self.headers.get("Content-Length", "0")), 16000)
                text = str(json.loads(self.rfile.read(n) or b"{}").get("text", "")).strip()[:MAX_CHARS]
                if not text:
                    return self._send(422, b'{"detail":"empty text"}', "application/json")
                self._send(200, speak(text), "audio/wav")
            except Exception as e:  # noqa: BLE001 - report, keep serving
                self._send(500, json.dumps({"detail": str(e)[:200]}).encode(), "application/json")

        def log_message(self, *a):  # quiet
            pass

    return Handler, voice


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--speaker", default=None, help="one of the built-in Leva-TTS voices")
    ap.add_argument("--clone", default=None, help="3-10 s wav of a consenting speaker to clone")
    ap.add_argument("--port", type=int, default=8020)
    ap.add_argument("--device", default="cuda")
    args = ap.parse_args()
    if not args.speaker and not args.clone:
        from leva_tts import SPEAKERS
        args.speaker = list(SPEAKERS)[0]
    handler, voice = build(args)
    print(f"PalMind narrator ({voice}) on http://127.0.0.1:{args.port}")
    ThreadingHTTPServer(("127.0.0.1", args.port), handler).serve_forever()


if __name__ == "__main__":
    main()
