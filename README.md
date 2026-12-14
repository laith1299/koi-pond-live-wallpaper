<div align="center">

# Koi Pond Live Wallpaper for Windows 10

**An interactive, hardware-accelerated Japanese Koi pond live desktop wallpaper and lightweight control center built natively for Windows 10 (64-bit).**

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20(64--bit)-0078D6?style=for-the-badge&logo=windows)](https://github.com/laith1299/koi-pond-live-wallpaper/releases)
[![Graphics](https://img.shields.io/badge/Graphics-WebGL2%20%2F%20DirectX%2011-0D9488?style=for-the-badge)](#architecture)
[![Runtime](https://img.shields.io/badge/Stack-C%23%20%2B%20WebView2-1E3A5F?style=for-the-badge)](#building-from-source)
[![Release](https://img.shields.io/badge/Release-v1.0.0-F97316?style=for-the-badge)](https://github.com/laith1299/koi-pond-live-wallpaper/releases/tag/v1.0.0)
[![License: MIT](https://img.shields.io/badge/License-MIT-2DD4BF?style=for-the-badge)](LICENSE)

<br />

<img src="docs/screenshots/live-desktop-pond.jpg" alt="Koi Pond Live Wallpaper running behind Windows 10 desktop icons with water ripples" width="840" />

*Live Koi swimming smoothly behind Windows 10 desktop icons with real-time water ripples, soft cast shadows, and sunlight caustics.*

</div>

---

## Highlights

- **Realistic Top-Down Japanese Koi Pond (WebGL2)**
  - Procedurally synthesized `2048×2048` Nishikigoi atlas featuring **16 unique Koi skins across 8 authentic varieties**: *Kohaku*, *Taisho Sanke*, *Showa Sanshoku*, *Yamabuki Ogon*, *Ki Utsuri*, *Soragoi*, *Benigoi*, and *Karasugoi*.
  - 16-segment spine kinematics for organic S-wave propulsion, graceful C-turn banking, articulated translucent pectoral/pelvic/dorsal fins, forked veil caudal tails, depth-sorted underwater shadows, and real-time 3D dorsal sunlight shading.
  - Dual-layer animated underwater sunlight caustics, physical wave refraction across pond stones, interactive concentric ripple rings, and subtle sky reflections.
- **Interactive Global Mouse Behavior Behind Desktop Icons**
  - Uses 60 Hz Win32 `GetCursorPos` tracking so fish detect and smoothly swim away from your mouse cursor even behind desktop icons and the Windows taskbar.
  - Each fish reacts independently with smooth curved evasion, burst acceleration, wake ripples, and calm recovery once the cursor moves away—without ever blocking icon clicks, drag selection, or desktop context menus.
- **Native Windows 10 Desktop Integration**
  - Dual-mode `Progman` / `WorkerW` wallpaper hosting (`WS_DISABLED`, `WS_EX_NOACTIVATE`, `WS_EX_TOOLWINDOW`) with Per-Monitor DPI v2 support and automatic static desktop restoration when stopped or closed.
  - **Auto-Pause on Fullscreen & Maximized Apps** (`OcclusionMonitor`) drops GPU/CPU workload to 0% whenever a fullscreen game or maximized window covers the desktop.
  - Bound to a Win32 Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) so exiting leaves zero orphaned background processes.
- **Dark Aquatic Control Center & System Tray**
  - Live Start / Pause / Resume / Stop controls, background preview-before-apply gallery, custom image importer, fish count/speed/radius/sensitivity sliders, Low / Balanced / High quality modes, Windows Startup toggle, and automatic settings persistence.

---

## Screenshots

### Control Center — Pond Backgrounds
Browse built-in pond environments, preview any pond before applying, import custom images, or open the backgrounds folder directly:

<p align="center">
  <img src="docs/screenshots/control-center-backgrounds.jpg" alt="Control Center Pond Backgrounds Tab" width="820" />
</p>

### Control Center — Koi Behavior, Mouse Interaction & Quality Modes
Tune school size, swimming speed, water ripple intensity, cursor detection radius, avoidance sensitivity, and GPU performance mode live without restarting:

<p align="center">
  <img src="docs/screenshots/control-center-koi-interaction.jpg" alt="Control Center Koi and Interaction Tab" width="820" />
</p>

### Native Windows 10 Setup Installer
Clean, lightweight single-file installer with optional Desktop and Start Menu shortcuts:

<p align="center">
  <img src="docs/screenshots/installer-setup.png" alt="Koi Pond Live Wallpaper Setup Installer" width="540" />
</p>

---

## Installation

### Option 1: Standalone Windows Installer (Recommended)
1. Download **`KoiPondWallpaperSetup.exe`** from the [**Latest Release**](https://github.com/laith1299/koi-pond-live-wallpaper/releases/latest).
2. Run `KoiPondWallpaperSetup.exe`, confirm your destination folder (defaults to `%LOCALAPPDATA%\Programs\KoiPondWallpaper` — no Administrator/UAC prompt needed), and click **Install Now**.
3. Silent CLI options are also supported:
   ```powershell
   .\KoiPondWallpaperSetup.exe --silent
   .\KoiPondWallpaperSetup.exe --uninstall
   ```

### Option 2: Portable Release
1. Download **`KoiPondWallpaper-v1.0.0-win64-portable.zip`** from [**Releases**](https://github.com/laith1299/koi-pond-live-wallpaper/releases/latest).
2. Extract the archive anywhere on your PC and run **`KoiPondWallpaper.exe`**.

### System Requirements
- **OS**: Windows 10 (64-bit) or Windows 11 (64-bit)
- **Runtime**: Microsoft Edge WebView2 Runtime (pre-installed on modern Windows 10/11) & .NET Framework 4.8 (built into Windows 10)
- **Graphics**: DirectX 11 / WebGL2-capable GPU (tested at 60 FPS on integrated Intel HD Graphics 620)

---

## Built-in Pond Environments & Adding Custom Backgrounds

Five photorealistic, top-down underwater pond floor environments are included out of the box (strictly without static baked fish so every Koi in the pond is live and interactive):

| Environment | File | Description |
| :--- | :--- | :--- |
| **Obsidian Emerald Depths** | `backgrounds/obsidian_emerald_depths.jpg` | Deep obsidian and dark emerald-teal submerged basalt pond bed |
| **Jade Moss Sanctuary** | `backgrounds/jade_moss_sanctuary.jpg` | Rich turquoise-jade and deep sapphire stone floor with velvety moss |
| **Kyoto Zen Pebbles** | `backgrounds/kyoto_zen_pebbles.jpg` | Smooth dark slate river pebbles with sunken autumn maple leaves |
| **Midnight Slate Lagoon** | `backgrounds/midnight_slate_lagoon.jpg` | Tranquil midnight-blue and charcoal layered slate pond bedrock |
| **Golden Dusk Garden** | `backgrounds/golden_dusk_garden.jpg` | Deep bronze-teal river stones with warm amber-olive mossy rock ledges |

### Adding New Backgrounds (No Code Changes Needed)
1. **Via the Control Center**: Open the **Pond Backgrounds** tab, click **Import Custom Image...**, and choose any `.jpg`, `.jpeg`, `.png`, `.webp`, or `.bmp` image.
2. **Directly via Folder**: Click **Open Backgrounds Folder** (or open `backgrounds\` next to `KoiPondWallpaper.exe`), drop in your image files, and click **Refresh**.

> **Tip:** Top-down underwater stone, pebble, or dark riverbed photographs without pre-drawn fish look most realistic because all Koi, shadows, caustics, and ripples are rendered live.

---

## System Tray & CLI Controls

- **Double-click** the Koi system tray icon to reopen the Control Center (closing the Control Center frees its UI WebView2 renderer while keeping the wallpaper active).
- **Right-click** the tray icon for instant Start / Pause / Resume / Stop, Mouse Interaction toggle, Pond Background quick-switcher, Quality Mode selector, and Exit.
- **Single-instance CLI commands** (forward cleanly to the running tray instance):
  ```powershell
  KoiPondWallpaper.exe --autostart
  KoiPondWallpaper.exe --open-settings
  KoiPondWallpaper.exe --pause
  KoiPondWallpaper.exe --resume
  KoiPondWallpaper.exe --stop
  KoiPondWallpaper.exe --switch-bg "kyoto_zen_pebbles.jpg"
  KoiPondWallpaper.exe --quit
  ```

---

## Building from Source

No Visual Studio, .NET SDK, or Node.js installation is required. The build script compiles natively with Windows 10's built-in 64-bit .NET Framework compiler (`csc.exe`):

```powershell
git clone https://github.com/laith1299/koi-pond-live-wallpaper.git
cd koi-pond-live-wallpaper
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

`build.ps1` automatically:
1. Downloads `Microsoft.Web.WebView2` (`1.0.4370.26`) from NuGet into `lib\` (cached locally after the first build).
2. Generates the multi-resolution `assets\app.ico` application icon.
3. Compiles `dist\KoiPondWallpaper\KoiPondWallpaper.exe` (`/platform:x64`).
4. Stages all WebGL2 engine files, Control Center assets, and built-in pond backgrounds into `dist\KoiPondWallpaper\`.
5. Packages the standalone single-file installer `dist\KoiPondWallpaperSetup.exe`.

### Automated Desktop Verification
To run the automated Windows 10 verification suite (desktop Z-order behind `SysListView32`, click-through hit-testing, mouse evasion & calm recovery, pause/resume/stop, live background switching, persistence, and clean exit):

```powershell
powershell -ExecutionPolicy Bypass -File .\tests\verify_wallpaper.ps1
```

---

## Architecture

```text
koi-pond-live-wallpaper/
├── build.ps1                          # End-to-end x64 build & installer packaging script
├── app.manifest                       # Per-Monitor DPI v2 & Windows 10 compatibility manifest
├── backgrounds/                       # 5 built-in pond floors + backgrounds.json + custom/
├── docs/screenshots/                  # Application showcase screenshots
├── src/
│   ├── Program.cs                     # Entry point, DPI setup, single-instance pipe, Win32 Job Object
│   ├── Config/
│   │   ├── WallpaperSettings.cs       # Strongly-typed settings model & bounds clamping
│   │   └── SettingsManager.cs         # Atomic JSON persistence & Windows Startup registry
│   ├── Backgrounds/
│   │   └── BackgroundManager.cs       # Built-in/drop-in discovery & custom background importer
│   ├── Desktop/
│   │   ├── NativeMethods.cs           # Win32 P/Invoke declarations (Progman/WorkerW, DWM, Cursor, Job)
│   │   ├── DesktopWallpaperHost.cs    # Dual-mode Progman/WorkerW host & desktop restore
│   │   ├── GlobalMouseTracker.cs      # 60 Hz global GetCursorPos tracker with settle packets
│   │   └── OcclusionMonitor.cs        # Fullscreen game & maximized window auto-pause monitor
│   ├── UI/
│   │   ├── WallpaperController.cs     # Central orchestrator & IPC/telemetry coordinator
│   │   ├── ControlPanelForm.cs        # Dark-titlebar Control Center host window
│   │   ├── TrayIconManager.cs         # System tray NotifyIcon & dark context menu
│   │   └── IconGenerator.cs           # Procedural multi-resolution GDI+ Koi icon generator
│   ├── Installer/
│   │   └── SetupProgram.cs            # Self-extracting GUI & CLI setup/uninstall executable
│   └── Web/
│       ├── wallpaper.html             # Full-bleed GPU WebGL2 canvas host
│       ├── js/
│       │   ├── engine.js              # Render loop, quality/FPS scaling & WebView2 bridge
│       │   ├── water-renderer.js      # Pond crossfade, 24-ring wave refraction, caustics & sky sheen
│       │   ├── koi-textures.js        # Procedural 2048x2048 Nishikigoi & fin ray texture atlas
│       │   ├── koi-system.js          # 16-joint spine kinematics, articulated fins & 3D shading
│       │   └── mouse-interaction.js   # Per-fish evasion steering, wake ripples & calm decay
│       └── control/                   # Dark aquatic Control Center HTML/CSS/JS
└── tests/
    └── verify_wallpaper.ps1           # End-to-end live Windows 10 verification suite
```

---

## Contributing & License

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

Distributed under the **MIT License**. See [LICENSE](LICENSE) for details.
