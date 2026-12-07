# PalMind - smart mentor setup (optional step of PalMind-Setup.exe, or run it on its own).
# Installs Ollama (the free local AI runtime) and the small Qwen2.5 3B model (~1.9 GB) so the mentor
# works on modest school computers. Offline: put a "mentor-pack" folder (made with
# scripts\make-mentor-pack.ps1) next to PalMind-Setup.exe, and nothing is downloaded.
param([string]$PackDir = "", [string]$Model = "qwen2.5:3b")
$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"
$Host.UI.RawUI.WindowTitle = "PalMind - smart mentor setup"
function Say($t, $c = "Cyan") { Write-Host $t -ForegroundColor $c }
function Done($ok) {
  if ($ok) { Say "`nThe smart mentor is ready. Open PalMind from the desktop icon." "Green" }
  else { Say "`nThe mentor could not be set up now. PalMind still works (built-in answers). Run this again later from the PalMind folder: mentor\install-mentor.ps1" "Yellow" }
  Start-Sleep -Seconds 8
  exit 0  # never fail the PalMind installation because of the optional mentor
}

Say "PalMind - smart mentor (Ollama + $Model)"
$hasPack = $PackDir -and (Test-Path $PackDir)

# 1) Ollama
$ollama = (Get-Command ollama -ErrorAction SilentlyContinue).Source
if (-not $ollama) { $ollama = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" }
if (-not (Test-Path $ollama)) {
  $setup = if ($hasPack -and (Test-Path "$PackDir\OllamaSetup.exe")) { "$PackDir\OllamaSetup.exe" } else { "$env:TEMP\OllamaSetup.exe" }
  if (-not (Test-Path $setup)) {
    Say "1/3 downloading Ollama from ollama.com (about 1 GB, needs internet once)..."
    try { Invoke-WebRequest "https://ollama.com/download/OllamaSetup.exe" -OutFile $setup -UseBasicParsing }
    catch { Say "  download failed: $($_.Exception.Message)" "Yellow"; Done $false }
  }
  $sig = Get-AuthenticodeSignature $setup
  if ($sig.Status -ne "Valid" -or $sig.SignerCertificate.Subject -notlike "*Ollama*") {
    Say "  OllamaSetup.exe is not signed by Ollama Inc. - not installing it." "Yellow"; Done $false
  }
  Say "1/3 installing Ollama..."
  Start-Process $setup -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -Wait
  if (-not (Test-Path $ollama)) { Say "  Ollama did not install." "Yellow"; Done $false }
} else { Say "1/3 Ollama is already installed." "Green" }

# 2) make sure the Ollama service runs
function Up { try { Invoke-RestMethod "http://127.0.0.1:11434/api/version" -TimeoutSec 2 | Out-Null; $true } catch { $false } }
if (-not (Up)) { Start-Process $ollama -ArgumentList "serve" -WindowStyle Hidden }
for ($i = 0; $i -lt 30 -and -not (Up); $i++) { Start-Sleep -Seconds 1 }
if (-not (Up)) { Say "  Ollama did not start." "Yellow"; Done $false }
Say "2/3 Ollama is running." "Green"

# 3) the model: from the mentor pack (offline) or downloaded once
$have = (& $ollama list) -match [regex]::Escape($Model)
if ($have) { Say "3/3 $Model is already installed." "Green"; Done $true }
$models = if ($env:OLLAMA_MODELS) { $env:OLLAMA_MODELS } else { "$env:USERPROFILE\.ollama\models" }
if ($hasPack -and (Test-Path "$PackDir\models\manifests")) {
  Say "3/3 copying $Model from the mentor pack (no internet)..."
  New-Item -ItemType Directory -Force $models | Out-Null
  robocopy "$PackDir\models" $models /E /XC /XN /XO /NFL /NDL /NJH /NJS /NP | Out-Null
} else {
  Say "3/3 downloading $Model (about 1.9 GB, needs internet once)..."
  & $ollama pull $Model
}
Done ((& $ollama list) -match [regex]::Escape($Model))
