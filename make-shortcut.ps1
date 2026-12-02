param([string]$AppDir = "$env:LOCALAPPDATA\Programs\VOICE")

$ws = New-Object -ComObject WScript.Shell
$startBat = Join-Path $AppDir 'Start-VOICE.bat'
$ico = Join-Path $AppDir 'public\voice.ico'

$targets = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'VOICE.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'VOICE.lnk')
)

foreach ($lnkPath in $targets) {
    $lnk = $ws.CreateShortcut($lnkPath)
    $lnk.TargetPath = $startBat
    $lnk.WorkingDirectory = $AppDir
    $lnk.WindowStyle = 7
    if (Test-Path $ico) {
        $lnk.IconLocation = $ico
    }
    $lnk.Description = 'VOICE — Mongolian AI Speech, VoiceStudio & Auto-Lyrics'
    $lnk.Save()
    Write-Host "Shortcut created: $lnkPath"
}
