param(
    [string]$InstallDir = "$env:LOCALAPPDATA\LikitAI\extension",
    [switch]$EnableAutoUpdate,
    [switch]$Force,
    [switch]$Quiet
)

$ErrorActionPreference = 'Stop'
$Repo = 'chaiyoot2-creator/linkitai'
$ApiUrl = "https://api.github.com/repos/$Repo/releases/latest"

function Write-Info([string]$Msg) {
    if (-not $Quiet) { Write-Host $Msg }
}

Write-Info "=== Likit AI Installer / Updater (GitHub: $Repo) ==="

try {
    $release = Invoke-RestMethod -Uri $ApiUrl -Headers @{
        'User-Agent' = 'LikitAI-Windows-Updater'
        'Accept'     = 'application/vnd.github+json'
    } -TimeoutSec 20
} catch {
    throw "ไม่สามารถเชื่อมต่อ GitHub Releases ($ApiUrl) ได้: $($_.Exception.Message)"
}

$tag = [string]$release.tag_name
$asset = $release.assets | Where-Object { $_.name -like '*.zip' } | Select-Object -First 1
if (-not $asset) {
    throw "ไม่พบไฟล์ ZIP ใน Release ล่าสุด ($tag) กรุณาตรวจสอบ https://github.com/$Repo/releases"
}

$versionFile = Join-Path $InstallDir 'version.txt'
$installedTag = if (Test-Path $versionFile) { (Get-Content $versionFile -Raw).Trim() } else { '' }

if (-not $Force -and $installedTag -eq $tag -and (Test-Path (Join-Path $InstallDir 'manifest.json'))) {
    Write-Info "เป็นเวอร์ชันล่าสุดอยู่แล้ว ($tag) ที่ $InstallDir"
} else {
    $tmpRoot = Join-Path $env:TEMP ("likit-ai-update-" + [Guid]::NewGuid().ToString('N'))
    $zipPath = Join-Path $tmpRoot $asset.name
    $extractDir = Join-Path $tmpRoot 'unpacked'
    New-Item -ItemType Directory -Path $extractDir -Force | Out-Null

    try {
        Write-Info "กำลังดาวน์โหลด $($asset.name) ($tag)..."
        Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath -UseBasicParsing -TimeoutSec 120
        Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

        $manifestCheck = Join-Path $extractDir 'manifest.json'
        if (-not (Test-Path $manifestCheck)) {
            throw 'ไม่พบ manifest.json ในไฟล์ ZIP ที่ดาวน์โหลดมา'
        }

        New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
        # Clear old bundle files while keeping parent path stable so Chrome keeps all settings/API keys
        Get-ChildItem -Path $InstallDir -Force | Remove-Item -Recurse -Force
        Copy-Item -Path (Join-Path $extractDir '*') -Destination $InstallDir -Recurse -Force
        Set-Content -Path $versionFile -Value $tag -NoNewline -Encoding UTF8

        Write-Info "ติดตั้ง/อัปเดต Likit AI $tag เรียบร้อยที่: $InstallDir"
    } finally {
        if (Test-Path $tmpRoot) {
            Remove-Item -Path $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
}

if ($EnableAutoUpdate) {
    $updaterPath = Join-Path (Split-Path $InstallDir -Parent) 'update-likit-ai.ps1'
    New-Item -ItemType Directory -Path (Split-Path $updaterPath -Parent) -Force | Out-Null
    $taskScript = @"
try {
    `$code = Invoke-RestMethod -Uri 'https://raw.githubusercontent.com/$Repo/main/scripts/install-windows.ps1' -TimeoutSec 20
    & ([scriptblock]::Create(`$code)) -InstallDir '$InstallDir' -Quiet
} catch {
    # Silent retry next scheduled run
}
"@
    Set-Content -Path $updaterPath -Value $taskScript -Encoding UTF8

    $taskName = 'LikitAI-AutoUpdate'
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$updaterPath`""
    $triggerLogon = New-ScheduledTaskTrigger -AtLogOn
    $triggerDaily = New-ScheduledTaskTrigger -Daily -At 09:00AM
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($triggerLogon, $triggerDaily) -Description 'Auto-update Likit AI Chrome Extension from GitHub Releases' -Force | Out-Null
    Write-Info "เปิดใช้งาน Scheduled Task '$taskName' แล้ว (อัปเดตอัตโนมัติตอน Logon และทุกวัน 09:00 น.)"
}

Write-Info ""
Write-Info "ขั้นตอนใช้งานใน Google Chrome:"
Write-Info "  1. เปิด chrome://extensions และเปิด Developer mode"
Write-Info "  2. ติดตั้งครั้งแรก: กด 'Load unpacked' แล้วเลือก $InstallDir"
Write-Info "  3. อัปเดตครั้งถัดไป: กดปุ่ม Reload (ลูกศรวน) ที่ Likit AI — API Key และการตั้งค่าจะอยู่ครบ"
