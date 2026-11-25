# PalMind one-time setup (Windows PowerShell). Run from the PalMind folder:
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "== Backend: virtual environment & dependencies ==" -ForegroundColor Cyan
Set-Location backend
if (-not (Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\python.exe -m pip install --upgrade pip | Out-Null
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

Write-Host "== Database: migrations + seed data ==" -ForegroundColor Cyan
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.cli seed
.\.venv\Scripts\python.exe -m app.cli create-demo-student

Write-Host "== Create the first admin (you will be asked for a password, min 10 chars) ==" -ForegroundColor Cyan
.\.venv\Scripts\python.exe -m app.cli create-admin --username admin
Set-Location $root

Write-Host "== Frontend dependencies ==" -ForegroundColor Cyan
Set-Location frontend
npm install
Set-Location $root
Write-Host "Done. Start PalMind with: powershell -File scripts\start-dev.ps1" -ForegroundColor Green
