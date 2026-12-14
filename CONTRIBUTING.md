# Contributing to Koi Pond Live Wallpaper

Thank you for your interest in contributing to **Koi Pond Live Wallpaper**!

## Development Prerequisites

- **OS**: Windows 10 (64-bit) or Windows 11 (64-bit)
- **Compiler**: Built-in .NET Framework 4.8 64-bit C# compiler (`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`)
- **Runtime**: Microsoft Edge WebView2 Runtime (pre-installed on Windows 10/11)

No Visual Studio or Node.js installation is required.

## Building & Testing Locally

1. Clone the repository and build both the portable app and standalone installer:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\build.ps1
   ```
2. Run the automated live desktop verification suite:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\tests\verify_wallpaper.ps1
   ```

## Coding Guidelines

- **C# 5.0 Compatibility**: Because `build.ps1` compiles directly with `Framework64\v4.0.30319\csc.exe`, keep all C# code strictly C# 5.0 compatible:
  - Use `string.Format(...)` instead of interpolated strings (`$"..."`).
  - Declare `out` variables before passing them to P/Invoke calls.
  - Initialize default property values inside constructors rather than auto-property initializers.
  - Use explicit null checks instead of `?.`.
- **WebGL2 Performance**: Target smooth 60 FPS on integrated GPUs (e.g., Intel HD Graphics 620) in **Balanced** mode, avoiding unnecessary multi-pass shaders or per-frame allocations.
- **Desktop Hygiene**: Never block clicks to `SysListView32` / `SHELLDLL_DefView`, never steal window focus from active apps, and always restore the user's static desktop wallpaper cleanly on Stop or Exit.

## Adding Built-in Pond Backgrounds

- Submit high-resolution `16:9` top-down underwater pond floor images **without** static/baked fish, animals, or text watermarks.
- Place the image in `backgrounds/` and optionally register its display title and description in `backgrounds/backgrounds.json`.

## Pull Request Checklist

- [ ] `powershell -ExecutionPolicy Bypass -File .\build.ps1` succeeds with zero warnings/errors.
- [ ] `tests/verify_wallpaper.ps1` passes (desktop click-through, mouse avoidance, pause/resume/stop, persistence, clean exit).
- [ ] No personal paths, build outputs (`dist/`, `obj/`, `lib/`), or temporary files are staged.
