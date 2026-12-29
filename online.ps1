param(
    [int]$Port = 8765
)

$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$pythonExe = Join-Path $projectRoot '.venv\Scripts\python.exe'
$cacheDir = Join-Path $env:LOCALAPPDATA 'NgeAI Yuk'
New-Item -ItemType Directory -Path $cacheDir -Force | Out-Null

$cfExe = Join-Path $cacheDir 'cloudflared.exe'
if (-not (Test-Path -LiteralPath $cfExe)) {
    Write-Host 'Mengunduh biner resmi Cloudflare Tunnel...'
    Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cfExe
}

$portBusy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
$serverProc = $null
if (-not $portBusy) {
    Write-Host "Menjalankan server NgeAI Yuk di http://127.0.0.1:$Port ..."
    $serverProc = Start-Process -FilePath $pythonExe -ArgumentList @('-X', 'utf8', 'app.py', '--port', "$Port") -WorkingDirectory $projectRoot -PassThru -NoNewWindow
    Start-Sleep -Seconds 2
} else {
    Write-Host "Server lokal sudah berjalan di port $Port."
}

try {
    Write-Host 'Membuka tautan publik HTTPS Cloudflare Tunnel (tekan Ctrl+C untuk menutup)...'
    & $cfExe tunnel --no-autoupdate --url "http://127.0.0.1:$Port"
} finally {
    if ($serverProc -and -not $serverProc.HasExited) {
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
    }
}
