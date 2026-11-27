# Builds the PalMind desktop app for Windows and its setup file:
#   dist\PalMind-Desktop\PalMind.exe   (own window, no console, closes with the window)
#   installer\Output\PalMind-Setup.exe (per-user install, desktop + Start menu shortcuts, no admin rights)
#
# One time on the build machine:
#   backend\.venv\Scripts\python.exe -m pip install pyinstaller==6.22.3 pillow
#   Inno Setup 7 (https://jrsoftware.org) for the setup file
# Included: the app, offline voice recognition (Whisper small), the Piper voices and Saad's stored lines.
# Not included: Ollama + Qwen2.5 / Gemma (install Ollama on the school computer for the smart mentor),
# Whisper large-v3-turbo (recitation uses Whisper small instead), any school's database or secrets.
param([switch]$SkipInstaller)
# "Continue": PyInstaller logs to stderr, which Windows PowerShell 5.1 would treat as a fatal error.
# Every native step checks $LASTEXITCODE instead.
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
$out = "$root\dist\PalMind-Desktop"
$py = "$root\backend\.venv\Scripts\python.exe"

Write-Host "1/5 building the app (frontend)..." -ForegroundColor Cyan
Set-Location "$root\frontend"
npm run build
if ($LASTEXITCODE -ne 0) { throw "frontend build failed" }

Write-Host "2/5 making the icon..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force "$root\build" | Out-Null
& $py -c "from PIL import Image; Image.open(r'$root\frontend\public\icon-512.png').convert('RGBA').save(r'$root\build\palmind.ico', sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])"

Write-Host "3/5 packing the app (PyInstaller)..." -ForegroundColor Cyan
Set-Location "$root\backend"
& $py -m PyInstaller --noconfirm --clean --name PalMind --windowed --icon "$root\build\palmind.ico" `
  --distpath "$root\dist\pyi-desktop" --workpath "$root\build\pyi-desktop" --specpath "$root\build" `
  --add-data "$root\backend\alembic.ini;." --add-data "$root\backend\migrations;migrations" `
  --collect-submodules app --collect-submodules uvicorn --hidden-import palmind_server `
  --collect-all faster_whisper --collect-all ctranslate2 --collect-all onnxruntime --collect-all piper `
  --collect-all av --collect-all tokenizers --collect-all huggingface_hub --collect-submodules pymupdf `
  --hidden-import tqdm --hidden-import tqdm.auto --hidden-import requests `
  --hidden-import cryptography.hazmat.primitives.ciphers.aead --hidden-import cryptography.hazmat.primitives.kdf.scrypt `
  palmind_desktop.py
if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed" }

Write-Host "4/5 copying the app files, voices and starter content..." -ForegroundColor Cyan
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
Copy-Item -Recurse "$root\dist\pyi-desktop\PalMind" $out
# PyInstaller picks up an old Visual C++ runtime (14.27) from one of the packages; onnxruntime (Piper's
# voice) crashes with an access violation unless msvcp140 is 14.40+. Ship this machine's newer runtime.
foreach ($dll in "msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll") {
  $sys = "$env:SystemRoot\System32\$dll"; $bundled = "$out\_internal\$dll"
  if ((Test-Path $sys) -and (Test-Path $bundled) -and
      ([version](Get-Item $sys).VersionInfo.ProductVersion -gt [version](Get-Item $bundled).VersionInfo.ProductVersion)) {
    Copy-Item -Force $sys $bundled
  }
}
New-Item -ItemType Directory -Force "$out\frontend", "$out\data\content", "$out\data\database", "$out\data\models" | Out-Null
Copy-Item -Recurse "$root\frontend\dist" "$out\frontend\dist"
Copy-Item -Recurse "$root\data\content\*" "$out\data\content"
foreach ($m in "whisper-small", "piper") {
  if (Test-Path "$root\data\models\$m") { Copy-Item -Recurse "$root\data\models\$m" "$out\data\models\$m" }
  else { Write-Warning "data\models\$m is missing: that voice feature will be off in the app" }
}
# never ship a school's database, secret key, uploads or textbook PDFs
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue "$out\data\content\books-pdf", "$out\data\.secret_key", "$out\data\database\*"
Get-ChildItem "$out\data\content\media" -Exclude ".gitkeep" -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force

if ($SkipInstaller) { Write-Host "done (no setup file): $out" -ForegroundColor Green; exit 0 }

Write-Host "5/5 building the setup file (Inno Setup)..." -ForegroundColor Cyan
$iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 7\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 7\ISCC.exe",
          "$env:ProgramFiles\Inno Setup 7\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") |
        Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $iscc) { throw "Inno Setup (ISCC.exe) not found - install it or use -SkipInstaller" }
& $iscc "/DSourceDir=$out" "/DIconFile=$root\build\palmind.ico" "$root\installer\palmind.iss"
if ($LASTEXITCODE -ne 0) { throw "Inno Setup failed" }
Write-Host "done: $root\installer\Output\PalMind-Setup.exe" -ForegroundColor Green
