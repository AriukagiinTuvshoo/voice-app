<#
.SYNOPSIS
    1-Click Standalone Windows Installer & Portable ZIP Builder for VOICE.
.DESCRIPTION
    Builds Next.js static export (out/), verifies bundled Python runtime,
    compiles dist\VOICE-Setup-v<VERSION>.exe via Inno Setup 6,
    creates dist\VOICE-Windows-v<VERSION>.zip, and generates dist\SHA256SUMS.txt.
#>
param(
    [switch]$SkipFrontendBuild
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$version = (Get-Content "VERSION" -Raw).Trim()
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Building VOICE Standalone Windows Installer v$version" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# 1. Build frontend static export
if (-not $SkipFrontendBuild) {
    Write-Host "[1/5] Building Next.js static export (out/)..." -ForegroundColor Yellow
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Next.js build failed." }
} else {
    Write-Host "[1/5] Skipping frontend build (using existing out/)..." -ForegroundColor Gray
}

# 2. Verify standalone Python runtime
Write-Host "[2/5] Verifying bundled standalone Python runtime..." -ForegroundColor Yellow
if (-not (Test-Path "runtime\python.exe")) {
    python build_standalone_runtime.py
}
& "runtime\python.exe" -c "import fastapi, uvicorn, numpy, soundfile, edge_tts, speech_recognition, pystray, PIL, tkinter, dsp_compat, crimson_hud, voice_core, voice_dsp, tts_server; print('RUNTIME_VERIFIED_OK')"
if ($LASTEXITCODE -ne 0) { throw "Standalone runtime verification failed." }

# 3. Locate Inno Setup 6 compiler
Write-Host "[3/5] Compiling native Windows Installer (.exe) via Inno Setup 6..." -ForegroundColor Yellow
$isccCandidates = @(
    "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    "C:\Program Files\Inno Setup 6\ISCC.exe"
)
$iscc = $null
foreach ($c in $isccCandidates) {
    if (Test-Path $c) { $iscc = $c; break }
}
if (-not $iscc) {
    $cmd = Get-Command iscc.exe -ErrorAction SilentlyContinue
    if ($cmd) { $iscc = $cmd.Source }
}
if (-not $iscc) { throw "Inno Setup 6 (ISCC.exe) not found. Install Inno Setup 6 first." }

New-Item -ItemType Directory -Path "dist" -Force | Out-Null
& $iscc "/DMyAppVersion=$version" "installer\voice-setup.iss"
if ($LASTEXITCODE -ne 0) { throw "Inno Setup compilation failed." }

# 4. Build Portable ZIP package
Write-Host "[4/5] Creating Portable ZIP package (dist\VOICE-Windows-v$version.zip)..." -ForegroundColor Yellow
$distDir = "dist-package"
if (Test-Path $distDir) { Remove-Item $distDir -Recurse -Force }
New-Item -ItemType Directory -Path $distDir -Force | Out-Null

$coreFiles = @(
    "Install-VOICE.bat", "Start-VOICE.bat", "Uninstall-VOICE.bat", "Diagnose-VOICE.bat",
    "make-shortcut.ps1", "dsp_compat.py", "crimson_hud.py", "piper_local_tts.py", "tts_server.py", "voice_core.py", "voice_dsp.py",
    "mongolian_grammar.py", "voice_cloning.py", "audio_separator.py", "karaoke_ass.py",
    "auto_updater.py", "diagnose_flowbar.py",
    "requirements.txt", "requirements-tray.txt", "requirements-offline.txt",
    "VERSION", "README.md", "LICENSE"
)
foreach ($f in $coreFiles) {
    if (Test-Path $f) { Copy-Item -Path $f -Destination $distDir -Force }
}
foreach ($d in @("public", "out", "tools", "runtime")) {
    if (Test-Path $d) { Copy-Item -Path $d -Destination $distDir -Recurse -Force }
}
if (Test-Path "models\whisper\ggml-tiny.bin") {
    New-Item -ItemType Directory -Path "$distDir\models\whisper" -Force | Out-Null
    Copy-Item -Path "models\whisper\ggml-tiny.bin" -Destination "$distDir\models\whisper\" -Force
}

$zipName = "dist\VOICE-Windows-v$version.zip"
if (Test-Path $zipName) { Remove-Item $zipName -Force }
$resolvedDist = (Resolve-Path $distDir).Path
$resolvedZip = [System.IO.Path]::GetFullPath($zipName)
& "runtime\python.exe" -c "import zipfile, os; zf = zipfile.ZipFile(r'$resolvedZip', 'w', zipfile.ZIP_DEFLATED); [zf.write(os.path.join(root, f), os.path.relpath(os.path.join(root, f), r'$resolvedDist').replace(chr(92), '/')) for root, _, files in os.walk(r'$resolvedDist') for f in files]; zf.close()"
Remove-Item -Path $distDir -Recurse -Force

# 5. Generate SHA256SUMS.txt
Write-Host "[5/5] Generating dist\SHA256SUMS.txt..." -ForegroundColor Yellow
$exePath = "dist\VOICE-Setup-v$version.exe"
$h1 = (Get-FileHash -Path $exePath -Algorithm SHA256).Hash.ToLower()
$h2 = (Get-FileHash -Path $zipName -Algorithm SHA256).Hash.ToLower()
@(
    "$h1  VOICE-Setup-v$version.exe",
    "$h2  VOICE-Windows-v$version.zip"
) | Out-File -FilePath "dist\SHA256SUMS.txt" -Encoding ascii

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  BUILD COMPLETE!" -ForegroundColor Green
Write-Host "  Installer : $exePath ($([math]::Round((Get-Item $exePath).Length / 1MB, 1)) MB)" -ForegroundColor Green
Write-Host "  Portable  : $zipName ($([math]::Round((Get-Item $zipName).Length / 1MB, 1)) MB)" -ForegroundColor Green
Write-Host "  Checksums : dist\SHA256SUMS.txt" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
