#!/usr/bin/env bash
# PalMind on a Raspberry Pi 4/5 (64-bit Raspberry Pi OS) as a classroom server without internet.
# Run once while the Pi still has internet:  bash scripts/raspberry-pi-setup.sh
# NOTE: written for Raspberry Pi OS Bookworm 64-bit; not yet tested on real Pi hardware.
# A Pi 5 (8 GB) can run qwen2.5:3b for the mentor; a 7B/8B model is too slow there.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

sudo apt-get update
sudo apt-get install -y python3-venv python3-pip nodejs npm

cd "$ROOT/backend"
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cd "$ROOT/frontend"
npm ci
npm run build

# start PalMind automatically when the Pi boots (port 8000 on the local network)
sudo tee /etc/systemd/system/palmind.service >/dev/null <<UNIT
[Unit]
Description=PalMind offline school server
After=network.target

[Service]
WorkingDirectory=$ROOT/backend
ExecStart=$ROOT/backend/.venv/bin/python palmind_server.py --no-browser
Restart=on-failure
User=$USER
Environment=PALMIND_OLLAMA_MODEL=qwen2.5:3b

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now palmind.service

echo "PalMind is running. Open http://$(hostname -I | awk '{print $1}'):8000 on any device in this network."
echo "Optional local AI: curl -fsSL https://ollama.com/install.sh | sh && ollama pull qwen2.5:3b"
