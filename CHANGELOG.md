# Changelog

All notable changes to **Koi Pond Live Wallpaper** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-14

### Added
- **WebGL2 Koi Pond Rendering Engine**:
  - Procedural `2048x2048` Nishikigoi texture atlas covering 8 authentic Japanese Koi varieties (*Kohaku*, *Taisho Sanke*, *Showa*, *Yamabuki Ogon*, *Ki Utsuri*, *Soragoi*, *Benigoi*, and *Karasugoi*).
  - 16-segment spine kinematics with S-wave propulsion, C-turn banking, articulated pectoral/pelvic/dorsal fins, forked veil caudal tails, depth-sorted underwater shadows, and 3D cylindrical sunlight shading.
  - Aspect-cover pond floor renderer with `0.8s` background crossfading, 24-slot analytical radial wave refraction, dual-layer animated Voronoi caustics, and subtle sky reflections.
- **Interactive Global Mouse Avoidance**:
  - 60 Hz Win32 `GetCursorPos` tracking behind desktop icons and the Windows taskbar without stealing focus or blocking clicks.
  - Independent per-fish detection radius, smooth curved evasion steering, burst acceleration, wake ripple emission, and exponential calm recovery.
- **Windows 10 Native Desktop Integration**:
  - Dual-mode `Progman` / `WorkerW` desktop hosting (`WS_DISABLED`, `WS_EX_NOACTIVATE`, `WS_EX_TOOLWINDOW`) with Per-Monitor DPI v2 support and automatic static wallpaper restoration on stop/exit.
  - Automatic fullscreen game and maximized window occlusion detection (`OcclusionMonitor`) for 0% idle GPU usage.
  - Win32 Job Object lifecycle management ensuring zero orphaned WebView2 renderer processes.
- **Dark Aquatic Control Center & System Tray**:
  - Start, Pause, Resume, and Stop controls with live FPS telemetry badge.
  - 5 built-in top-down pond environments, background preview-before-apply gallery, custom image importer, and folder auto-discovery.
  - Live tuning sliders for fish count, swimming speed, water ripple intensity, mouse interaction radius & sensitivity, and Low / Balanced / High performance modes.
  - Automatic JSON settings persistence (`%APPDATA%\KoiPondWallpaper\settings.json`), Windows Startup toggle, and tray minimization.
- **Standalone Build & Installer**:
  - Zero-IDE PowerShell build pipeline (`build.ps1`) using Windows' built-in 64-bit `csc.exe`.
  - Self-contained single-file Windows installer (`KoiPondWallpaperSetup.exe`) with GUI wizard, `--silent`, and `--uninstall` support.
