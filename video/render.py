"""Step 2: render scene.html frame by frame in headless Chrome and encode the MP4 (H.264 + AAC).

Run from backend/ after build_audio.py:
    .venv/Scripts/python ../video/render.py                 # full film -> video/out/palmind-gaza.mp4
    .venv/Scripts/python ../video/render.py --stills 5 30 50  # a few PNG stills to check the look
Everything runs locally: Chrome draws the frames, PyAV (FFmpeg) encodes, numpy makes the music.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import math
import subprocess
import tempfile
import time
import urllib.request
import wave
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from websockets.sync.client import connect

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
ASSETS = HERE.parent / "frontend" / "src" / "assets"
CHROME_PATHS = [Path(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
                Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")]
W, H, FPS, SR = 1920, 1080, 24, 44100
PORT = 9333


def build_page(timeline: dict, page: str = "scene.html") -> Path:
    html = (HERE / page).read_text(encoding="utf-8")
    logo = "data:image/png;base64," + base64.b64encode((ASSETS / "logo-mark-dark.png").read_bytes()).decode()
    full = "data:image/png;base64," + base64.b64encode((ASSETS / "logo-full.png").read_bytes()).decode()
    if "/*FILM_HELPERS*/" in html:  # other videos reuse the film's helpers and cartoon cast
        film = (HERE / "scene.html").read_text(encoding="utf-8")
        start, end = film.index("// ---------- helpers ----------"), film.index("// ---------- scene 1")
        html = html.replace("/*FILM_HELPERS*/", film[start:end])
    html = html.replace("/*TIMELINE*/null", json.dumps(timeline, ensure_ascii=False))
    html = html.replace("{{LOGO}}", logo).replace("{{LOGO_FULL}}", full)
    page = OUT / f"{Path(page).stem}_built.html"
    page.write_text(html, encoding="utf-8")
    return page


def free_port() -> int:
    import socket

    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Chrome:
    def __init__(self) -> None:
        global PORT
        PORT = free_port()  # never talk to another Chrome that happens to use a fixed port
        exe = next(p for p in CHROME_PATHS if p.exists())
        self.profile = tempfile.TemporaryDirectory(prefix="palmind-render-")
        self.proc = subprocess.Popen([str(exe), "--headless=new", f"--remote-debugging-port={PORT}", "--remote-allow-origins=*",
                                      f"--user-data-dir={self.profile.name}", "--no-first-run", "--no-default-browser-check",
                                      "--hide-scrollbars", "--mute-audio", f"--window-size={W},{H}", "--force-device-scale-factor=1",
                                      "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                targets = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list", timeout=1).read())
                page = next(t for t in targets if t["type"] == "page")
                break
            except Exception:  # noqa: BLE001 - Chrome still starting
                time.sleep(0.2)
        else:
            raise RuntimeError("Chrome did not start")
        self.ws = connect(page["webSocketDebuggerUrl"], max_size=64 * 1024 * 1024)
        self.n = 0

    def call(self, method: str, **params):
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == self.n:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})

    def eval(self, expr: str):
        r = self.call("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)
        if "exceptionDetails" in r:
            raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description", str(r)))
        return r.get("result", {}).get("value")

    def open(self, page: Path) -> None:
        self.call("Emulation.setDeviceMetricsOverride", width=W, height=H, deviceScaleFactor=1, mobile=False)
        self.call("Page.enable")
        self.call("Page.navigate", url=page.as_uri())
        for _ in range(200):
            if self.eval("document.readyState === 'complete' && typeof window.render === 'function'"):
                break
            time.sleep(0.05)
        self.eval("Promise.all([...document.querySelectorAll('image')].map(i => new Promise(r => { const im = new Image(); im.onload = im.onerror = r; im.src = i.getAttribute('href'); })))")
        time.sleep(0.5)

    def shot(self, t: float, fmt: str = "jpeg") -> bytes:
        self.eval(f"render({t:.4f})")
        params = {"format": fmt, "captureBeyondViewport": False}
        if fmt == "jpeg":
            params["quality"] = 93
        return base64.b64decode(self.call("Page.captureScreenshot", **params)["data"])

    def close(self) -> None:
        try:
            self.ws.close()
        finally:
            self.proc.kill()
            self.proc.wait(timeout=10)
            self.profile.cleanup()


# ---------------------------------------------------------------- music + voice
NOTE = {n: 440 * 2 ** ((i - 9) / 12) for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}


def hz(name: str) -> float:
    return NOTE[name[:-1]] * 2 ** (int(name[-1]) - 4)


CHORDS = {"Am": ["A2", "C3", "E3", "A3"], "F": ["F2", "A2", "C3", "F3"], "C": ["C3", "E3", "G3", "C4"], "G": ["G2", "B2", "D3", "G3"],
          "Em": ["E2", "G2", "B2", "E3"], "Dm": ["D3", "F3", "A3", "D4"]}
ARP = {"Am": ["A4", "C5", "E5", "C5"], "F": ["F4", "A4", "C5", "A4"], "C": ["C5", "E5", "G5", "E5"], "G": ["G4", "B4", "D5", "B4"],
       "Em": ["E4", "G4", "B4", "G4"], "Dm": ["D4", "F4", "A4", "F4"]}


def pad(seq: np.ndarray, t0: float, dur: float, notes: list[str], gain: float) -> None:
    a, b = int(t0 * SR), min(len(seq), int((t0 + dur) * SR))
    if b <= a:
        return
    t = np.arange(b - a) / SR
    env = np.minimum(1, t / 1.2) * np.minimum(1, (dur - t) / 1.2).clip(0, 1)
    wave_ = sum(np.sin(2 * np.pi * hz(n) * t) + 0.5 * np.sin(2 * np.pi * hz(n) * 1.003 * t) + 0.12 * np.sin(4 * np.pi * hz(n) * t)
                for n in notes)
    seq[a:b] += gain * env * wave_ / len(notes)


def pluck(seq: np.ndarray, t0: float, note: str, gain: float, decay: float = 1.4) -> None:
    a = int(t0 * SR)
    n = min(len(seq) - a, int(decay * 2.5 * SR))
    if n <= 0:
        return
    t = np.arange(n) / SR
    f = hz(note)
    tone = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)
    seq[a:a + n] += gain * tone * np.exp(-t / decay * 2.2) * np.minimum(1, t / 0.005)


def music(tl: dict, total: float) -> np.ndarray:
    seq = np.zeros(int(total * SR) + SR)
    sc = {int(k): v for k, v in tl["scenes"].items()}
    # scene 1: sparse and sad (A minor), gentle single notes
    t = 0.0
    guide = tl.get("style") == "guide"
    while not guide and t < sc[1]["end"]:
        pad(seq, t, 4.4, CHORDS["Am" if int(t / 4) % 2 == 0 else "F"], 0.16)
        t += 4.0
    for i, n in enumerate([] if guide else ["E5", "C5", "A4", "C5", "E5", "D5", "C5", "B4", "A4", "E4"]):
        pluck(seq, 1.5 + i * 1.9, n, 0.10, 1.6)
    # scenes 2-6: warmer and growing (C - G - Am - F), with arpeggios from the moment the school returns
    prog = ["C", "G", "Am", "F"]
    t, k = (0.0 if guide else sc[2]["start"]), 0
    arp_from = 2.0 if guide else sc[2]["start"] + 11
    end = tl["end_card"]
    while t < end:
        ch = prog[k % 4]
        lift = 0.16 + 0.06 * min(1, t / 30) if guide else 0.16 + 0.06 * min(1, (t - sc[2]["start"]) / 30)
        pad(seq, t, 4.4, CHORDS[ch], lift)
        last = sc[max(sc)]
        cs = tl.get("calm_scene")
        calm = bool(cs) and cs in sc and sc[cs]["start"] - 1 <= t < sc[cs]["end"]  # safe-corner scene: pads only
        if t >= arp_from and not calm:
            for j in range(8):
                pluck(seq, t + j * 0.5, ARP[ch][j % 4], 0.055 if t < last["start"] else 0.07, 0.9)
        t += 4.0
        k += 1
    pad(seq, end, total - end, ["C3", "G3", "C4", "E4"], 0.2)
    for i, n in enumerate(["C5", "E5", "G5", "C6"]):
        pluck(seq, end + 0.3 + i * 0.35, n, 0.08, 1.8)
    return seq


def load_voice(path: Path) -> np.ndarray:
    with wave.open(str(path)) as w:
        sr, ch, raw = w.getframerate(), w.getnchannels(), w.readframes(w.getnframes())
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768
    if ch > 1:
        x = x.reshape(-1, ch).mean(axis=1)
    n = int(len(x) * SR / sr)
    return np.interp(np.arange(n) * sr / SR, np.arange(len(x)), x)


def soundtrack(tl: dict, total: float) -> np.ndarray:
    mus = music(tl, total)
    voice = np.zeros_like(mus)
    active = np.zeros_like(mus)
    for line in tl["lines"]:
        v = load_voice(OUT / f"voice_{line['id']}.wav")
        a = int(line["start"] * SR)
        voice[a:a + len(v)] += v[: len(voice) - a]
        active[max(0, a - SR // 4): a + len(v) + SR // 3] = 1
    k = int(0.25 * SR)  # smooth the ducking envelope (moving average via cumulative sum: O(n))
    c = np.concatenate([[0.0], np.cumsum(active)])
    idx = np.arange(len(active))
    lo, hi = np.clip(idx - k // 2, 0, len(active)), np.clip(idx + k // 2, 0, len(active))
    duck = (c[hi] - c[lo]) / np.maximum(1, hi - lo)
    mix = mus * (0.55 - 0.32 * duck) + voice * 1.05
    fade = np.minimum(1, (total - np.arange(len(mix)) / SR) / 1.5).clip(0, 1)
    mix = mix * fade
    mix /= max(1e-6, np.abs(mix).max()) / 0.9
    return mix[: int(total * SR)]


# ---------------------------------------------------------------- main
def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stills", nargs="*", type=float)
    ap.add_argument("--out", default=str(OUT / "palmind-gaza.mp4"))
    ap.add_argument("--page", default="scene.html")
    ap.add_argument("--timeline", default="timeline.json")
    ap.add_argument("--crf", default="19", help="x264 quality: 19 = master, 26-28 = small file for sharing")
    ap.add_argument("--height", type=int, default=H, help="output height (e.g. 720 for a phone-sized copy)")
    args = ap.parse_args()
    tl = json.loads((OUT / args.timeline).read_text(encoding="utf-8"))
    page = build_page(tl, args.page)
    chrome = Chrome()
    try:
        chrome.open(page)
        if args.stills:
            for s in args.stills:
                (OUT / f"still_{s:06.2f}.png").write_bytes(chrome.shot(s, "png"))
                print("still", s)
            return
        total = tl["total"]
        frames = math.ceil(total * FPS)
        container = av.open(args.out, "w", options={"movflags": "faststart"})  # plays while it downloads
        vs = container.add_stream("libx264", rate=FPS)
        oh = args.height
        ow = round(W * oh / H / 2) * 2
        vs.width, vs.height, vs.pix_fmt = ow, oh, "yuv420p"
        vs.options = {"crf": args.crf, "preset": "medium", "tune": "animation"}
        aus = container.add_stream("aac", rate=SR)
        aus.layout = "stereo"
        audio = soundtrack(tl, total).astype(np.float32)
        stereo = np.vstack([audio, audio])
        apos, chunk = 0, 1024
        started = time.time()
        for i in range(frames):
            jpg = chrome.shot(i / FPS)
            with av.open(io.BytesIO(jpg), format="mjpeg") as img:
                frame = next(img.decode(video=0)).reformat(ow, oh, "yuv420p")
            frame.pts = i
            frame.time_base = Fraction(1, FPS)  # the decoded JPEG carries its own time base; frame i is at i/FPS s
            for pkt in vs.encode(frame):
                container.mux(pkt)
            # keep audio interleaved with the video
            while apos < min(stereo.shape[1], int((i + 1) / FPS * SR)):
                block = np.ascontiguousarray(stereo[:, apos: apos + chunk])
                af = av.AudioFrame.from_ndarray(block, format="fltp", layout="stereo")
                af.sample_rate, af.pts, af.time_base = SR, apos, Fraction(1, SR)
                for pkt in aus.encode(af):
                    container.mux(pkt)
                apos += block.shape[1]
            if i % 120 == 0:
                el = time.time() - started
                print(f"frame {i}/{frames}  {el:.0f}s elapsed, ~{el / max(1, i) * (frames - i):.0f}s left", flush=True)
        for pkt in vs.encode():
            container.mux(pkt)
        for pkt in aus.encode():
            container.mux(pkt)
        container.close()
        print("done", args.out, f"{time.time() - started:.0f}s")
    finally:
        chrome.close()


if __name__ == "__main__":
    main()
