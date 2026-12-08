$ErrorActionPreference = 'Stop'

$projectPython = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $projectPython)) {
    uv venv --python 3.12 (Join-Path $PSScriptRoot '.venv')
    if ($LASTEXITCODE -ne 0) { throw 'Pembuatan lingkungan Python gagal.' }
}
uv pip install --python $projectPython --requirement (Join-Path $PSScriptRoot 'requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Instalasi dependensi Python gagal.' }

$navigatorCache = Join-Path $env:LOCALAPPDATA 'NgeAI Yuk'
New-Item -ItemType Directory -Path $navigatorCache -Force | Out-Null

function Install-PinnedDownload($Uri, $Path, $Hash) {
    if ((Test-Path -LiteralPath $Path) -and (Get-FileHash -LiteralPath $Path).Hash -eq $Hash) {
        return
    }
    $download = "$Path.download"
    Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $download
    if ((Get-FileHash -LiteralPath $download).Hash -ne $Hash) {
        throw "Checksum unduhan tidak cocok untuk $Path."
    }
    Move-Item -LiteralPath $download -Destination $Path -Force
}

$runtime = Join-Path $navigatorCache 'llama-b12753'
if (-not (Test-Path -LiteralPath (Join-Path $runtime 'llama-server.exe'))) {
    $archiveName = 'llama-b12753-bin-win-cpu-x64.zip'
    $archive = Join-Path $navigatorCache $archiveName
    Install-PinnedDownload "https://github.com/ggml-org/llama.cpp/releases/download/b12753/$archiveName" $archive 'c18d187d435fe90392e98a7ad1b60cce13d5e6483f80b09154b218fd0cc1bead'
    Expand-Archive -LiteralPath $archive -DestinationPath $runtime -Force
}

$weights = 'qwen2.5-0.5b-instruct-q4_k_m.gguf'
Install-PinnedDownload "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/12145bd1d629190a4d44254073650877954d02c9/$weights" (Join-Path $navigatorCache $weights) '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db'

$env:PYTHONUTF8 = '1'
Push-Location -LiteralPath $PSScriptRoot
try {
    & $projectPython -c 'from main import CACHE; from katalog import KatalogKursus; KatalogKursus(CACHE)'
    if ($LASTEXITCODE -ne 0) { throw 'Persiapan model embedding gagal.' }
} finally {
    Pop-Location
}
Write-Output 'Siap. Jalankan .\.venv\Scripts\python.exe -X utf8 main.py --demo dari folder proyek.'
