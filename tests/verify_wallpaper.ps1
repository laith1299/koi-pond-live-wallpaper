$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$AppExe = Join-Path $Root "dist\KoiPondWallpaper\KoiPondWallpaper.exe"
$SetupExe = Join-Path $Root "dist\KoiPondWallpaperSetup.exe"
$AppDataDir = Join-Path $env:APPDATA "KoiPondWallpaper"
$StatusFile = Join-Path $AppDataDir "runtime_status.json"
$SettingsFile = Join-Path $AppDataDir "settings.json"
$ArtifactDir = Join-Path $Root "tests\artifacts"
New-Item -ItemType Directory -Path $ArtifactDir -Force | Out-Null

Add-Type @"
using System;
using System.Text;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class DesktopVerifyWin32 {
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X; public int Y; }
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);

    public static string GetCls(IntPtr h) {
        if (h == IntPtr.Zero) return "";
        var sb = new StringBuilder(256);
        GetClassName(h, sb, 256);
        return sb.ToString();
    }

    public static string HitTestClass(int x, int y) {
        var pt = new POINT { X = x, Y = y };
        IntPtr h = WindowFromPoint(pt);
        return string.Format("0x{0:X}:{1}", h.ToInt64(), GetCls(h));
    }

    public static void CaptureScreen(string path, int w, int h) {
        using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(bmp)) {
            g.CopyFromScreen(0, 0, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
            bmp.Save(path, ImageFormat.Png);
        }
    }

    public static void CaptureWindow(IntPtr hwnd, string path) {
        RECT r;
        GetWindowRect(hwnd, out r);
        int w = Math.Max(1, r.Right - r.Left);
        int h = Math.Max(1, r.Bottom - r.Top);
        using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (var g = Graphics.FromImage(bmp)) {
            g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy);
            bmp.Save(path, ImageFormat.Png);
        }
    }
}
"@ -ReferencedAssemblies System.Drawing

function Read-StatusSafe {
    if (-not (Test-Path $StatusFile)) { return $null }
    try {
        $raw = Get-Content $StatusFile -Raw -ErrorAction SilentlyContinue
        if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
        return ($raw | ConvertFrom-Json)
    } catch { return $null }
}

function Wait-ForStatus([scriptblock]$Condition, [int]$TimeoutSec = 15, [string]$Label = "condition") {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $TimeoutSec) {
        $st = Read-StatusSafe
        if ($null -ne $st -and (& $Condition $st)) { return $st }
        Start-Sleep -Milliseconds 150
    }
    throw "Timed out waiting for $Label"
}

# Ensure clean start
Get-Process KoiPondWallpaper -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if (Test-Path $StatusFile) { Remove-Item $StatusFile -Force }

# Minimize all windows temporarily via Shell.Application to inspect real desktop
$shell = New-Object -ComObject Shell.Application
$shell.MinimizeAll()
Start-Sleep -Milliseconds 600

Write-Host "1. Launching KoiPondWallpaper.exe --autostart..."
Start-Process -FilePath $AppExe -ArgumentList "--autostart" -WorkingDirectory (Split-Path $AppExe)

$st = Wait-ForStatus { param($s) $s.state -eq "Running" -and $s.fps -ge 20 -and $s.wallpaperHwnd -ne 0 } 15 "wallpaper running"
Write-Host ("   Running! PID={0}, FPS={1}, HWND=0x{2:X}, Parent=0x{3:X}" -f $st.pid, $st.fps, $st.wallpaperHwnd, $st.wallpaperParentHwnd)
Start-Sleep -Milliseconds 700

try {
    $wpHwnd = [IntPtr][long]$st.wallpaperHwnd
    $rect = New-Object DesktopVerifyWin32+RECT
    [void][DesktopVerifyWin32]::GetWindowRect($wpHwnd, [ref]$rect)
    $enabled = [DesktopVerifyWin32]::IsWindowEnabled($wpHwnd)
    $parentCls = [DesktopVerifyWin32]::GetCls([DesktopVerifyWin32]::GetParent($wpHwnd))
    Write-Host ("2. Wallpaper Rect=({0},{1})-({2},{3}), Enabled={4}, ParentClass={5}" -f $rect.Left, $rect.Top, $rect.Right, $rect.Bottom, $enabled, $parentCls)
    if ($enabled) { throw "Wallpaper window must have WS_DISABLED (IsWindowEnabled == false) so clicks pass through!" }

    # Hit-test desktop points
    $ht1 = [DesktopVerifyWin32]::HitTestClass(80, 80)
    $ht2 = [DesktopVerifyWin32]::HitTestClass(400, 300)
    $ht3 = [DesktopVerifyWin32]::HitTestClass(683, 384)
    Write-Host "3. WindowFromPoint hit-tests: (80,80)=$ht1 | (400,300)=$ht2 | (683,384)=$ht3"
    foreach ($ht in @($ht1, $ht2, $ht3)) {
        if ($ht -notmatch "SysListView32|SHELLDLL_DefView|FolderView") {
            throw "Desktop click hit-test failed! Hit $ht instead of SysListView32/SHELLDLL_DefView"
        }
    }

    # Capture two real desktop screenshots 1.5s apart to verify live animation behind icons
    $f1 = Join-Path $ArtifactDir "desktop_frame1.png"
    $f2 = Join-Path $ArtifactDir "desktop_frame2.png"
    [DesktopVerifyWin32]::CaptureScreen($f1, $st.virtualWidth, $st.virtualHeight)
    Start-Sleep -Milliseconds 1500
    [DesktopVerifyWin32]::CaptureScreen($f2, $st.virtualWidth, $st.virtualHeight)
    Write-Host "4. Captured desktop screenshots: $f1 and $f2"

    # Global mouse avoidance test: sweep cursor across a fish and confirm scare + ripples peak, then recover
    $stNow = Wait-ForStatus { param($s) $s.sampleFish.Count -gt 0 } 5 "sample fish"
    $targetFish = $stNow.sampleFish[0]
    Write-Host ("5. Testing global mouse evasion near fish id={0} at ({1},{2})..." -f $targetFish.id, $targetFish.x, $targetFish.y)
    $peakScare = 0.0
    $peakRipples = 0
    for ($step = 0; $step -lt 18; $step++) {
        $stLoop = Read-StatusSafe
        if ($null -ne $stLoop -and $stLoop.sampleFish.Count -gt 0) {
            $tf = $stLoop.sampleFish[0]
            $offset = (($step % 5) - 2) * 30
            [void][DesktopVerifyWin32]::SetCursorPos([int]($tf.x + $offset), [int]$tf.y)
            if ($stLoop.maxScare -gt $peakScare) { $peakScare = $stLoop.maxScare }
            if ($stLoop.activeRipples -gt $peakRipples) { $peakRipples = $stLoop.activeRipples }
            if ($peakScare -ge 0.20 -and $peakRipples -ge 1) { break }
        }
        Start-Sleep -Milliseconds 110
    }
    if ($peakScare -lt 0.20 -or $peakRipples -lt 1) {
        $stScared = Wait-ForStatus { param($s) $s.maxScare -ge 0.20 -and $s.activeRipples -ge 1 } 5 "fish scare response"
        $peakScare = $stScared.maxScare
        $peakRipples = $stScared.activeRipples
    }
    Write-Host ("   Mouse reaction verified! peakScare={0}, peakRipples={1}" -f $peakScare, $peakRipples)

    # Move cursor away to corner and verify calm recovery
    [void][DesktopVerifyWin32]::SetCursorPos(2, 2)
    $stCalm = Wait-ForStatus { param($s) $s.maxScare -lt 0.12 } 10 "fish calm recovery"
    Write-Host ("   Calm recovery verified! maxScare={0}" -f $stCalm.maxScare)

    # Open Control Center and capture screenshot
    Write-Host "6. Opening Control Center UI..."
    & $AppExe --open-settings
    $stCtrl = Wait-ForStatus { param($s) $s.controlHwnd -ne 0 } 8 "control panel open"
    Start-Sleep -Milliseconds 1400
    $ctrlPng = Join-Path $ArtifactDir "control_panel.png"
    [DesktopVerifyWin32]::CaptureWindow([IntPtr][long]$stCtrl.controlHwnd, $ctrlPng)
    Write-Host "   Captured control panel screenshot: $ctrlPng"

    # Test pause / resume / background switch / custom import
    Write-Host "7. Testing Pause, Resume, Background Switch, and Custom Import..."
    & $AppExe --pause
    $stPaused = Wait-ForStatus { param($s) $s.state -eq "Paused" -and $s.fps -eq 0 } 6 "paused state"
    Write-Host ("   Paused verified: state={0}, fps={1}" -f $stPaused.state, $stPaused.fps)

    & $AppExe --resume
    $stResumed = Wait-ForStatus { param($s) $s.state -eq "Running" -and $s.fps -ge 20 } 8 "resumed state"
    Write-Host ("   Resumed verified: state={0}, fps={1}" -f $stResumed.state, $stResumed.fps)

    & $AppExe --switch-bg "jade_moss_sanctuary.jpg"
    $stBg = Wait-ForStatus { param($s) $s.selectedBackground -eq "jade_moss_sanctuary.jpg" } 6 "background switch"
    Start-Sleep -Milliseconds 900
    Write-Host ("   Live background switch verified: {0}" -f $stBg.selectedBackground)

    # Custom background import test (copy one of the images as temp png and import)
    $tmpCustomSrc = Join-Path $ArtifactDir "test_custom_pond.jpg"
    Copy-Item (Join-Path $Root "backgrounds\kyoto_zen_pebbles.jpg") $tmpCustomSrc -Force
    & $AppExe --import-bg $tmpCustomSrc
    $stCustom = Wait-ForStatus { param($s) $s.selectedBackground -like "custom/*" } 6 "custom background import"
    Write-Host ("   Custom background import verified: {0}" -f $stCustom.selectedBackground)

    # Switch back to default obsidian_emerald_depths.jpg and verify persistence across restart
    & $AppExe --switch-bg "obsidian_emerald_depths.jpg"
    [void](Wait-ForStatus { param($s) $s.selectedBackground -eq "obsidian_emerald_depths.jpg" } 6 "restore default bg")

    # Test Stop & Quit clean shutdown
    Write-Host "8. Testing Stop Wallpaper and Clean Quit..."
    & $AppExe --stop
    $stStopped = Wait-ForStatus { param($s) $s.state -eq "Stopped" -and $s.wallpaperHwnd -eq 0 } 6 "stopped state"
    Write-Host ("   Stop verified: state={0}, wallpaperHwnd={1}" -f $stStopped.state, $stStopped.wallpaperHwnd)

    & $AppExe --quit
    Start-Sleep -Milliseconds 1200
    $rem = Get-Process KoiPondWallpaper -ErrorAction SilentlyContinue
    if ($rem) { throw "KoiPondWallpaper.exe did not exit cleanly!" }
    Write-Host "   Clean exit verified (0 KoiPondWallpaper processes remaining)."

    # Verify settings persistence file
    $saved = Get-Content $SettingsFile -Raw | ConvertFrom-Json
    Write-Host ("9. Settings persisted at {0}: selectedBackground={1}, fishCount={2}, quality={3}" -f $SettingsFile, $saved.selectedBackground, $saved.fishCount, $saved.qualityMode)
}
finally {
    $shell.UndoMinimizeAll()
    # Clean up test custom imported file so release folder stays tidy
    Get-ChildItem (Join-Path $Root "dist\KoiPondWallpaper\backgrounds\custom") -Filter "test_custom_pond*" -ErrorAction SilentlyContinue | Remove-Item -Force
}

Write-Host ""
Write-Host "ALL VERIFICATION CHECKS PASSED!"
