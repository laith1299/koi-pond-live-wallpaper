$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$LibDir = Join-Path $Root "lib"
$ObjDir = Join-Path $Root "obj"
$AssetsDir = Join-Path $Root "assets"
$DistAppDir = Join-Path $Root "dist\KoiPondWallpaper"
$SetupExe = Join-Path $Root "dist\KoiPondWallpaperSetup.exe"

if (-not (Test-Path $Csc)) {
    throw "C# compiler not found at $Csc"
}

New-Item -ItemType Directory -Path $LibDir, $ObjDir, $AssetsDir, $DistAppDir -Force | Out-Null

# 1. Fetch Microsoft.Web.WebView2 1.0.4370.26 from NuGet if not cached locally
$CoreDll = Join-Path $LibDir "Microsoft.Web.WebView2.Core.dll"
$WfDll   = Join-Path $LibDir "Microsoft.Web.WebView2.WinForms.dll"
$Loader  = Join-Path $LibDir "WebView2Loader.dll"

if (-not ((Test-Path $CoreDll) -and (Test-Path $WfDll) -and (Test-Path $Loader))) {
    Write-Host "[1/5] Downloading Microsoft.Web.WebView2 1.0.4370.26 from NuGet..."
    $nupkgZip = Join-Path $ObjDir "microsoft.web.webview2.1.0.4370.26.zip"
    $nupkgDir = Join-Path $ObjDir "wv2_pkg"
    if (-not (Test-Path $nupkgZip)) {
        Invoke-WebRequest -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg" -OutFile $nupkgZip -UseBasicParsing
    }
    if (Test-Path $nupkgDir) { Remove-Item $nupkgDir -Recurse -Force }
    Expand-Archive -Path $nupkgZip -DestinationPath $nupkgDir -Force

    Copy-Item (Join-Path $nupkgDir "lib\net462\Microsoft.Web.WebView2.Core.dll") $CoreDll -Force
    Copy-Item (Join-Path $nupkgDir "lib\net462\Microsoft.Web.WebView2.WinForms.dll") $WfDll -Force
    Copy-Item (Join-Path $nupkgDir "runtimes\win-x64\native\WebView2Loader.dll") $Loader -Force
} else {
    Write-Host "[1/5] WebView2 SDK assemblies already present in lib\"
}

# 2. Compile temporary icon generator or reuse IconGenerator.cs to create multi-size assets\app.ico
$IcoPath = Join-Path $AssetsDir "app.ico"
Write-Host "[2/5] Generating application icon assets\app.ico..."
$IconGenExe = Join-Path $ObjDir "icongen.exe"
$IconHarness = Join-Path $ObjDir "IconHarness.cs"
@'
using System;
namespace KoiPondWallpaper.UI {
    public static class IconHarness {
        public static void Main(string[] args) {
            IconGenerator.SaveMultiSizeIco(args[0]);
        }
    }
}
'@ | Set-Content -Path $IconHarness -Encoding UTF8

& $Csc /nologo /platform:x64 /target:exe /out:$IconGenExe `
    /r:System.dll /r:System.Drawing.dll `
    (Join-Path $Root "src\UI\IconGenerator.cs") $IconHarness
if ($LASTEXITCODE -ne 0) { throw "Failed to compile icon generator" }
& $IconGenExe $IcoPath
if ($LASTEXITCODE -ne 0) { throw "Failed to generate app.ico" }

# 3. Compile KoiPondWallpaper.exe (native 64-bit WinForms + WebView2 host)
Write-Host "[3/5] Compiling KoiPondWallpaper.exe (x64)..."
$AppExe = Join-Path $DistAppDir "KoiPondWallpaper.exe"
$SrcFiles = @(
    "src\Program.cs",
    "src\Config\WallpaperSettings.cs",
    "src\Config\SettingsManager.cs",
    "src\Backgrounds\BackgroundManager.cs",
    "src\Desktop\NativeMethods.cs",
    "src\Desktop\DesktopWallpaperHost.cs",
    "src\Desktop\GlobalMouseTracker.cs",
    "src\Desktop\OcclusionMonitor.cs",
    "src\UI\IconGenerator.cs",
    "src\UI\WallpaperController.cs",
    "src\UI\ControlPanelForm.cs",
    "src\UI\TrayIconManager.cs"
) | ForEach-Object { Join-Path $Root $_ }

$ManifestPath = Join-Path $Root "app.manifest"
& $Csc /nologo /optimize+ /platform:x64 /target:winexe `
    "/win32icon:$IcoPath" `
    "/win32manifest:$ManifestPath" `
    "/out:$AppExe" `
    /r:System.dll `
    /r:System.Core.dll `
    /r:System.Drawing.dll `
    /r:System.Windows.Forms.dll `
    /r:System.Web.Extensions.dll `
    "/r:$CoreDll" `
    "/r:$WfDll" `
    @SrcFiles

if ($LASTEXITCODE -ne 0) { throw "Compilation of KoiPondWallpaper.exe failed" }

# 4. Stage portable release folder dist\KoiPondWallpaper\
Write-Host "[4/5] Staging portable release folder dist\KoiPondWallpaper\..."
Copy-Item $CoreDll $DistAppDir -Force
Copy-Item $WfDll $DistAppDir -Force
Copy-Item $Loader $DistAppDir -Force

$DistWeb = Join-Path $DistAppDir "Web"
if (Test-Path $DistWeb) { Remove-Item $DistWeb -Recurse -Force }
Copy-Item (Join-Path $Root "src\Web") $DistWeb -Recurse -Force

$DistBg = Join-Path $DistAppDir "backgrounds"
if (Test-Path $DistBg) { Remove-Item $DistBg -Recurse -Force }
Copy-Item (Join-Path $Root "backgrounds") $DistBg -Recurse -Force

if (Test-Path (Join-Path $Root "README.md")) {
    Copy-Item (Join-Path $Root "README.md") (Join-Path $DistAppDir "README.md") -Force
}

# 5. Build standalone single-file installer dist\KoiPondWallpaperSetup.exe
Write-Host "[5/5] Packaging standalone installer dist\KoiPondWallpaperSetup.exe..."
$PayloadZip = Join-Path $ObjDir "payload.zip"
if (Test-Path $PayloadZip) { Remove-Item $PayloadZip -Force }

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($DistAppDir, $PayloadZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

& $Csc /nologo /optimize+ /platform:x64 /target:winexe `
    "/win32icon:$IcoPath" `
    "/win32manifest:$ManifestPath" `
    "/out:$SetupExe" `
    "/resource:$PayloadZip,KoiPondPayload.zip" `
    /r:System.dll `
    /r:System.Core.dll `
    /r:System.Drawing.dll `
    /r:System.Windows.Forms.dll `
    /r:System.IO.Compression.dll `
    /r:System.IO.Compression.FileSystem.dll `
    (Join-Path $Root "src\Installer\SetupProgram.cs")

if ($LASTEXITCODE -ne 0) { throw "Compilation of KoiPondWallpaperSetup.exe failed" }

Write-Host ""
Write-Host "Build succeeded!"
Write-Host "  Portable App : $AppExe"
Write-Host "  Installer    : $SetupExe"
