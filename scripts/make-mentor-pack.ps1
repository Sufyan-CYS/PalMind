# Makes installer\Output\mentor-pack: everything the smart mentor needs, for computers with no internet.
# Copy the folder next to PalMind-Setup.exe (same USB stick) and tick "smart mentor" while installing.
#   mentor-pack\OllamaSetup.exe     the official Ollama installer (downloaded once, signature checked)
#   mentor-pack\models\...          the model in Ollama's own folder layout (manifest + blobs)
# Uses the model already installed on this computer (ollama pull qwen2.5:3b first).
param([string]$Model = "qwen2.5:3b", [switch]$SkipOllamaSetup)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$root = Split-Path -Parent $PSScriptRoot
$pack = "$root\installer\Output\mentor-pack"
$src = if ($env:OLLAMA_MODELS) { $env:OLLAMA_MODELS } else { "$env:USERPROFILE\.ollama\models" }
$name, $tag = $Model.Split(":")
$manifest = "$src\manifests\registry.ollama.ai\library\$name\$tag"
if (-not (Test-Path $manifest)) { throw "$Model is not installed here: run 'ollama pull $Model' first" }

New-Item -ItemType Directory -Force "$pack\models\manifests\registry.ollama.ai\library\$name", "$pack\models\blobs" | Out-Null
Copy-Item $manifest "$pack\models\manifests\registry.ollama.ai\library\$name\$tag"
$m = Get-Content $manifest -Raw | ConvertFrom-Json
$digests = @($m.config.digest) + @($m.layers | ForEach-Object { $_.digest })
foreach ($d in $digests) {
  $blob = "$src\blobs\$($d.Replace(':', '-'))"
  Copy-Item $blob "$pack\models\blobs\" -Force
}
"{0} blobs, {1:N2} GB" -f $digests.Count, ((Get-ChildItem "$pack\models" -Recurse -File | Measure-Object Length -Sum).Sum / 1GB)

if (-not $SkipOllamaSetup) {
  $setup = "$pack\OllamaSetup.exe"
  if (-not (Test-Path $setup)) {
    Write-Host "downloading OllamaSetup.exe from ollama.com ..."
    Invoke-WebRequest "https://ollama.com/download/OllamaSetup.exe" -OutFile $setup -UseBasicParsing
  }
  $sig = Get-AuthenticodeSignature $setup
  if ($sig.Status -ne "Valid" -or $sig.SignerCertificate.Subject -notlike "*Ollama*") { Remove-Item $setup; throw "OllamaSetup.exe is not signed by Ollama Inc." }
}
Write-Host "mentor pack ready: $pack" -ForegroundColor Green
