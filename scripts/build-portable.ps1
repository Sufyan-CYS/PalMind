# Builds the portable one-click PalMind server for Windows:
#   dist\PalMind\PalMind.exe  +  frontend\dist  +  data\content  (copy the whole folder to a USB stick)
# Needs (one time, on the build machine): the backend .venv and `pip install pyinstaller==6.11.1`.
# The local AI models (Ollama, Whisper, Piper voices) are NOT inside the exe: install Ollama on the
# school machine and copy data\models next to PalMind.exe to keep voice + mentor features.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$out = "$root\dist\PalMind"

Write-Host "1/4 building the app (frontend)..." -ForegroundColor Cyan
Set-Location "$root\frontend"
npm run build

Write-Host "2/4 packing the server (PyInstaller)..." -ForegroundColor Cyan
Set-Location "$root\backend"
.\.venv\Scripts\python.exe -m PyInstaller --noconfirm --clean --name PalMind --console `
  --distpath "$root\dist" --workpath "$root\build\pyinstaller" `
  --add-data "alembic.ini;." --add-data "migrations;migrations" `
  --collect-submodules app --collect-submodules uvicorn `
  --exclude-module faster_whisper --exclude-module ctranslate2 --exclude-module piper `
  palmind_server.py

Write-Host "3/4 copying the app files and starter content..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force "$out\frontend" | Out-Null
Copy-Item -Recurse -Force "$root\frontend\dist" "$out\frontend\dist"
New-Item -ItemType Directory -Force "$out\data\content", "$out\data\database" | Out-Null
Copy-Item -Recurse -Force "$root\data\content\*" "$out\data\content"
# never ship a school's database, secret key or textbook PDFs
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue "$out\data\content\books-pdf", "$out\data\.secret_key"

Write-Host "4/4 done." -ForegroundColor Green
Write-Host "Copy the folder $out to a USB stick and double-click PalMind.exe on the school computer."
