# Single-server mode for a classroom LAN: builds the frontend once, then FastAPI serves
# both the app and the API on port 8000 for every device on the local network.
$root = Split-Path -Parent $PSScriptRoot
Set-Location "$root\frontend"
npm run build
Set-Location "$root\backend"
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.PrefixOrigin -ne "WellKnown" } | Select-Object -First 1).IPAddress
Write-Host "Open PalMind on any device in this network: http://$($ip):8000" -ForegroundColor Green
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
