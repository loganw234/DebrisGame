<#
.SYNOPSIS
  Captures a smooth 1080p MP4 gameplay recording AND periodic crisp PNG screenshots
  of DebrisGame for showcase media and README polishing.

.DESCRIPTION
  Runs a single-pass FFmpeg capture of your primary display (default 2560x1440 scaled
  cleanly to 1920x1080 @ 30fps) OR automatically crops to a window matching -WindowTitle.
  Saves:
    - captures/<run>/gameplay.mp4        (H.264 1080p 30fps, plays everywhere)
    - captures/<run>/shots/shot_XXXX.png (crisp PNG screenshot every N seconds)
    - captures/<run>/contact_sheet.jpg   (auto-generated overview grid when finished)

.EXAMPLE
  # Recommended: open http://localhost:5178/?fresh=1 in fullscreen (F11), then run:
  .\scripts\capture-gameplay.ps1

.EXAMPLE
  # Capture a 5-minute run with screenshots every 4 seconds, cropped to a browser window:
  .\scripts\capture-gameplay.ps1 -DurationSec 300 -ShotIntervalSec 4 -WindowTitle "DebrisGame"
#>
param(
  [int]$DurationSec = 320,
  [int]$ShotIntervalSec = 5,
  [int]$Fps = 30,
  [string]$WindowTitle = "",
  [switch]$NoScale,
  [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"

$ffmpeg = Get-Command ffmpeg -ErrorAction SilentlyContinue
if (-not $ffmpeg) {
  Write-Error "FFmpeg was not found in PATH. Install via: winget install Gyan.FFmpeg"
  exit 1
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outDir = Join-Path $repoRoot "captures\run_$stamp"
$shotsDir = Join-Path $outDir "shots"
New-Item -ItemType Directory -Force -Path $shotsDir | Out-Null

$videoPath = Join-Path $outDir "gameplay.mp4"
$shotPattern = Join-Path $shotsDir "shot_%04d.png"
$sheetPath = Join-Path $outDir "contact_sheet.jpg"

Add-Type -AssemblyName System.Windows.Forms
$primary = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$capX = $primary.X
$capY = $primary.Y
$capW = $primary.Width
$capH = $primary.Height
$targetDesc = "Primary Display (${capW}x${capH} at ${capX},${capY})"

if ($WindowTitle -ne "") {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
public class Win32Rect {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
}
"@
  $proc = Get-Process | Where-Object { $_.MainWindowTitle -like "*$WindowTitle*" -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($proc) {
    $rect = New-Object RECT
    if ([Win32Rect]::GetWindowRect($proc.MainWindowHandle, [ref]$rect)) {
      $w = $rect.Right - $rect.Left
      $h = $rect.Bottom - $rect.Top
      # H.264 requires even dimensions
      $capX = $rect.Left
      $capY = $rect.Top
      $capW = [int]([Math]::Floor($w / 2) * 2)
      $capH = [int]([Math]::Floor($h / 2) * 2)
      $targetDesc = "Window '$($proc.MainWindowTitle)' (${capW}x${capH} at ${capX},${capY})"
    }
  } else {
    Write-Warning "No window matching '*$WindowTitle*' found — falling back to Primary Display."
  }
}

if ($OpenBrowser) {
  Start-Process "http://localhost:5178/?fresh=1"
  Start-Sleep -Seconds 2
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  DebrisGame Showcase Capture Utility" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Target:       $targetDesc"
Write-Host "  Duration Cap: $DurationSec sec (~$([Math]::Round($DurationSec / 60.0, 1)) min)"
Write-Host "  Screenshots:  Every $ShotIntervalSec sec -> $shotsDir"
Write-Host "  Video Output: $videoPath"
Write-Host ""
Write-Host "  TIP: Press F11 in your browser on http://localhost:5178/?fresh=1" -ForegroundColor Yellow
Write-Host "       for crisp borderless 16:9 capture!" -ForegroundColor Yellow
Write-Host "  STOP EARLY: Press 'q' in this window to stop cleanly & finalize MP4." -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Starting in 3 seconds..." -ForegroundColor Green
Start-Sleep -Seconds 3

$scaleFilter = if ($NoScale -or ($capW -le 1920 -and $capH -le 1080)) {
  "scale=trunc(iw/2)*2:trunc(ih/2)*2"
} else {
  "scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2"
}

$filterComplex = "[0:v]split=2[v_vid][v_img];[v_vid]$scaleFilter[vout];[v_img]fps=1/$ShotIntervalSec,$scaleFilter[iout]"

$ffArgs = @(
  "-y",
  "-f", "gdigrab",
  "-framerate", "$Fps",
  "-draw_mouse", "1",
  "-offset_x", "$capX",
  "-offset_y", "$capY",
  "-video_size", "${capW}x${capH}",
  "-t", "$DurationSec",
  "-i", "desktop",
  "-filter_complex", $filterComplex,
  "-map", "[vout]",
  "-c:v", "libx264",
  "-preset", "veryfast",
  "-crf", "20",
  "-pix_fmt", "yuv420p",
  "-movflags", "+faststart",
  $videoPath,
  "-map", "[iout]",
  "-q:v", "2",
  $shotPattern
)

try {
  & $ffmpeg.Source @ffArgs
} finally {
  $shots = Get-ChildItem -Path $shotsDir -Filter "shot_*.png" -ErrorAction SilentlyContinue | Sort-Object Name
  Write-Host ""
  Write-Host "Capture finished!" -ForegroundColor Green
  Write-Host "  Video:       $videoPath"
  Write-Host "  Screenshots: $($shots.Count) PNG files in $shotsDir"

  if ($shots.Count -gt 0) {
    Write-Host "Generating visual contact sheet ($sheetPath)..." -ForegroundColor Cyan
    $cols = 5
    $rows = [Math]::Ceiling([Math]::Min($shots.Count, 75) / [double]$cols)
    & $ffmpeg.Source -y -framerate 1 -i $shotPattern -vf "scale=384:-1,drawtext=text='%{frame_num}':x=8:y=8:fontsize=20:fontcolor=yellow:box=1:boxcolor=black@0.65,tile=${cols}x${rows}" -frames:v 1 -q:v 3 $sheetPath 2>$null
    if (Test-Path $sheetPath) {
      Write-Host "  Contact Sheet: $sheetPath" -ForegroundColor Green
    }
  }
  Write-Host ""
  Write-Host "Tell Antigravity you're done and we'll inspect the shots, curate the best media, polish README.md, and deploy to private GitHub Pages!" -ForegroundColor Cyan
}
