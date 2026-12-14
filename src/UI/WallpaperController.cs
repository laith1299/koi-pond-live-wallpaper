using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using KoiPondWallpaper.Backgrounds;
using KoiPondWallpaper.Config;
using KoiPondWallpaper.Desktop;
using Microsoft.Web.WebView2.Core;

namespace KoiPondWallpaper.UI
{
    public class RuntimeTelemetry
    {
        public int fps { get; set; }
        public bool paused { get; set; }
        public string pauseReason { get; set; }
        public int fishCount { get; set; }
        public double maxScare { get; set; }
        public int activeRipples { get; set; }
        public int cursorX { get; set; }
        public int cursorY { get; set; }
        public string lastMsgType { get; set; }
        public string background { get; set; }
        public List<Dictionary<string, object>> sampleFish { get; set; }
    }

    public class WallpaperController : IDisposable
    {
        private readonly string _appBaseDir;
        private readonly string _webDir;
        private readonly string _exePath;
        private readonly SettingsManager _settingsManager;
        private readonly BackgroundManager _backgroundManager;
        private readonly JavaScriptSerializer _serializer;

        private CoreWebView2Environment _wvEnv;
        private WallpaperSettings _settings;
        private DesktopWallpaperHost _wallpaperHost;
        private GlobalMouseTracker _mouseTracker;
        private OcclusionMonitor _occlusionMonitor;
        private ControlPanelForm _controlForm;
        private TrayIconManager _trayManager;

        private bool _isAutoPaused;
        private int _lastFps;
        private double _lastMaxScare;
        private int _lastActiveRipples;
        private int _lastCursorX;
        private int _lastCursorY;
        private string _lastMsgType;
        private long _mouseSentCount;
        private List<Dictionary<string, object>> _lastSampleFish;
        private bool _startingWallpaper;
        private bool _exiting;

        public WallpaperSettings Settings
        {
            get { return _settings; }
        }

        public WallpaperController(string appBaseDir, string exePath)
        {
            _appBaseDir = appBaseDir;
            _webDir = Path.Combine(appBaseDir, "Web");
            if (!Directory.Exists(_webDir))
            {
                _webDir = Path.Combine(appBaseDir, "src", "Web");
            }
            _exePath = exePath;

            _settingsManager = new SettingsManager();
            _backgroundManager = new BackgroundManager(appBaseDir);
            _serializer = new JavaScriptSerializer();
            _settings = _settingsManager.Load();
            _lastSampleFish = new List<Dictionary<string, object>>();

            // Ensure selected background resolves to an existing image
            var resolved = _backgroundManager.ResolveBackground(_settings.selectedBackground);
            if (resolved != null)
            {
                _settings.selectedBackground = resolved.id;
            }
        }

        public async Task InitializeAsync(bool startMinimized)
        {
            string wvUserData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "KoiPondWallpaper", "WebView2Data");
            Directory.CreateDirectory(wvUserData);

            var options = new CoreWebView2EnvironmentOptions();
            _wvEnv = await CoreWebView2Environment.CreateAsync(null, wvUserData, options);

            _trayManager = new TrayIconManager(this);
            _occlusionMonitor = new OcclusionMonitor();
            _occlusionMonitor.SetEnabled(_settings.autoPauseOnFullscreen);
            _occlusionMonitor.OcclusionChanged += OnOcclusionChanged;
            _occlusionMonitor.Start();

            if (_settings.wallpaperActive)
            {
                await StartWallpaperAsync();
            }
            else
            {
                WriteRuntimeStatus();
            }

            if (!startMinimized)
            {
                ShowControlPanel();
            }
        }

        public async Task StartWallpaperAsync()
        {
            if (_startingWallpaper || _exiting) return;
            _startingWallpaper = true;

            try
            {
                _settings.wallpaperActive = true;
                _settingsManager.Save(_settings);

                if (_wallpaperHost == null || _wallpaperHost.IsDisposed)
                {
                    _wallpaperHost = new DesktopWallpaperHost(
                        _wvEnv,
                        _webDir,
                        _backgroundManager.BackgroundsRootDirectory,
                        _backgroundManager.CustomBackgroundsDirectory);

                    UpdateOcclusionIgnoredHandles();
                    _wallpaperHost.EngineReady += OnWallpaperEngineReady;
                    _wallpaperHost.EngineTelemetryReceived += OnWallpaperTelemetry;

                    await _wallpaperHost.InitializeAsync();
                    _wallpaperHost.AttachToDesktop();

                    if (_mouseTracker == null)
                    {
                        _mouseTracker = new GlobalMouseTracker(OnMouseJson);
                    }
                    UpdateMouseTrackerState();
                    UpdateOcclusionIgnoredHandles();
                }
                else
                {
                    if (!_wallpaperHost.IsAttached)
                    {
                        _wallpaperHost.AttachToDesktop();
                    }
                    PushSettingsToWallpaper();
                    UpdateMouseTrackerState();
                }

                NotifyControlAndTray();
                WriteRuntimeStatus();
            }
            finally
            {
                _startingWallpaper = false;
            }
        }

        public void StopWallpaper()
        {
            _settings.wallpaperActive = false;
            _settings.isPaused = false;
            _isAutoPaused = false;
            _lastFps = 0;
            _settingsManager.Save(_settings);

            if (_mouseTracker != null) _mouseTracker.Stop();

            if (_wallpaperHost != null)
            {
                _wallpaperHost.DetachFromDesktopAndRestore();
                _wallpaperHost.Dispose();
                _wallpaperHost = null;
            }

            UpdateOcclusionIgnoredHandles();
            NotifyControlAndTray();
            WriteRuntimeStatus();
        }

        public void PauseWallpaper()
        {
            if (!_settings.wallpaperActive) return;
            _settings.isPaused = true;
            _lastFps = 0;
            _settingsManager.Save(_settings);

            UpdateMouseTrackerState();
            PushPauseStateToWallpaper();
            NotifyControlAndTray();
            WriteRuntimeStatus();
        }

        public void ResumeWallpaper()
        {
            if (!_settings.wallpaperActive)
            {
                var ignored = StartWallpaperAsync();
                return;
            }
            _settings.isPaused = false;
            _isAutoPaused = false;
            _settingsManager.Save(_settings);

            UpdateMouseTrackerState();
            PushPauseStateToWallpaper();
            NotifyControlAndTray();
            WriteRuntimeStatus();
        }

        public void ToggleMouseInteraction(bool enabled)
        {
            _settings.mouseInteractionEnabled = enabled;
            _settingsManager.Save(_settings);
            UpdateMouseTrackerState();
            PushSettingsToWallpaper();
            NotifyControlAndTray();
            WriteRuntimeStatus();
        }

        public void SelectBackground(string id)
        {
            var item = _backgroundManager.ResolveBackground(id);
            if (item == null) return;

            _settings.selectedBackground = item.id;
            _settingsManager.Save(_settings);
            PushSettingsToWallpaper();
            NotifyControlAndTray();
            WriteRuntimeStatus();
        }

        public void UpdateSettings(WallpaperSettings updated)
        {
            if (updated == null) return;

            bool startupChanged = (_settings.startWithWindows != updated.startWithWindows);
            updated.wallpaperActive = _settings.wallpaperActive;
            updated.isPaused = _settings.isPaused;
            updated.ClampAndNormalize();

            _settings = updated;
            _settingsManager.Save(_settings);

            if (startupChanged)
            {
                _settingsManager.ApplyStartupRegistry(_settings.startWithWindows, _exePath);
            }

            if (_occlusionMonitor != null)
            {
                _occlusionMonitor.SetEnabled(_settings.autoPauseOnFullscreen);
            }

            UpdateMouseTrackerState();
            PushSettingsToWallpaper();
            NotifyControlAndTray();
            WriteRuntimeStatus();
        }

        public void ResetDefaults()
        {
            bool keepActive = _settings.wallpaperActive;
            _settings = new WallpaperSettings();
            _settings.wallpaperActive = keepActive;
            _settings.isPaused = false;
            _settings.ClampAndNormalize();
            _settingsManager.Save(_settings);
            _settingsManager.ApplyStartupRegistry(_settings.startWithWindows, _exePath);

            if (_occlusionMonitor != null)
            {
                _occlusionMonitor.SetEnabled(_settings.autoPauseOnFullscreen);
            }

            UpdateMouseTrackerState();
            PushSettingsToWallpaper();
            PushStateToControlPanel(true);
            if (_trayManager != null) _trayManager.RefreshMenuState();
            WriteRuntimeStatus();
        }

        public void ShowControlPanel()
        {
            if (_exiting) return;
            if (_controlForm == null || _controlForm.IsDisposed)
            {
                _controlForm = new ControlPanelForm(this, _wvEnv, _webDir, _backgroundManager);
                _controlForm.FormClosed += (s, e) =>
                {
                    _controlForm = null;
                    UpdateOcclusionIgnoredHandles();
                };
                _controlForm.Show();
                UpdateOcclusionIgnoredHandles();
            }
            else
            {
                if (_controlForm.WindowState == FormWindowState.Minimized)
                {
                    _controlForm.WindowState = FormWindowState.Normal;
                }
                _controlForm.Show();
                _controlForm.Activate();
            }
        }

        public void ImportCustomBackgroundInteractive()
        {
            if (_controlForm == null || _controlForm.IsDisposed) return;

            using (var dlg = new OpenFileDialog())
            {
                dlg.Title = "Select a Pond Background Image";
                dlg.Filter = "Image Files (*.jpg;*.jpeg;*.png;*.webp;*.bmp)|*.jpg;*.jpeg;*.png;*.webp;*.bmp|All Files (*.*)|*.*";
                dlg.Multiselect = false;
                if (dlg.ShowDialog(_controlForm) == DialogResult.OK)
                {
                    ImportCustomBackgroundFromPath(dlg.FileName, true);
                }
            }
        }

        public bool ImportCustomBackgroundFromPath(string filePath, bool applyImmediately)
        {
            try
            {
                BackgroundItem imported = _backgroundManager.ImportCustomBackground(filePath);
                if (imported != null)
                {
                    if (applyImmediately)
                    {
                        _settings.selectedBackground = imported.id;
                        _settingsManager.Save(_settings);
                        PushSettingsToWallpaper();
                    }
                    PushStateToControlPanel(true);
                    if (_trayManager != null) _trayManager.RefreshMenuState();
                    WriteRuntimeStatus();
                    return true;
                }
            }
            catch (Exception ex)
            {
                if (_controlForm != null && !_controlForm.IsDisposed)
                {
                    MessageBox.Show(_controlForm, ex.Message, "Import Background", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            return false;
        }

        public void DeleteCustomBackground(string id)
        {
            if (_backgroundManager.DeleteCustomBackground(id))
            {
                if (string.Equals(_settings.selectedBackground, id, StringComparison.OrdinalIgnoreCase))
                {
                    var fallback = _backgroundManager.ResolveBackground(null);
                    _settings.selectedBackground = (fallback != null) ? fallback.id : "";
                    _settingsManager.Save(_settings);
                    PushSettingsToWallpaper();
                }
                PushStateToControlPanel(true);
                if (_trayManager != null) _trayManager.RefreshMenuState();
                WriteRuntimeStatus();
            }
        }

        public void OpenBackgroundsFolder()
        {
            try
            {
                Process.Start("explorer.exe", _backgroundManager.BackgroundsRootDirectory);
            }
            catch { }
        }

        public void RefreshBackgrounds()
        {
            PushStateToControlPanel(false);
            if (_trayManager != null) _trayManager.RefreshMenuState();
        }

        public List<BackgroundItem> GetBackgrounds()
        {
            return _backgroundManager.GetAvailableBackgrounds();
        }

        public void PushStateToControlPanel(bool forcePreview)
        {
            if (_controlForm == null || _controlForm.IsDisposed) return;

            var payload = new Dictionary<string, object>();
            payload["type"] = "state";
            payload["settings"] = _settings;
            payload["backgrounds"] = _backgroundManager.GetAvailableBackgrounds();
            payload["status"] = BuildStatusObject();
            payload["forcePreviewToSelected"] = forcePreview;
            _controlForm.PostJsonMessage(_serializer.Serialize(payload));
        }

        public void HandleExternalCommand(string[] args)
        {
            if (args == null || args.Length == 0)
            {
                ShowControlPanel();
                return;
            }

            for (int i = 0; i < args.Length; i++)
            {
                string arg = args[i].Trim().ToLowerInvariant();
                if (arg == "--open-settings") ShowControlPanel();
                else if (arg == "--start") { var t = StartWallpaperAsync(); }
                else if (arg == "--pause") PauseWallpaper();
                else if (arg == "--resume") ResumeWallpaper();
                else if (arg == "--stop") StopWallpaper();
                else if (arg == "--mouse-on") ToggleMouseInteraction(true);
                else if (arg == "--mouse-off") ToggleMouseInteraction(false);
                else if (arg == "--switch-bg" && i + 1 < args.Length)
                {
                    SelectBackground(args[++i]);
                }
                else if (arg == "--import-bg" && i + 1 < args.Length)
                {
                    ImportCustomBackgroundFromPath(args[++i], true);
                }
                else if (arg == "--quit")
                {
                    ExitApplication();
                    return;
                }
            }
        }

        public void ExitApplication()
        {
            if (_exiting) return;
            _exiting = true;

            if (_mouseTracker != null) _mouseTracker.Stop();
            if (_occlusionMonitor != null) _occlusionMonitor.Stop();

            if (_wallpaperHost != null)
            {
                _wallpaperHost.DetachFromDesktopAndRestore();
                _wallpaperHost.Dispose();
                _wallpaperHost = null;
            }

            if (_controlForm != null && !_controlForm.IsDisposed)
            {
                _controlForm.ForceClose();
                _controlForm = null;
            }

            if (_trayManager != null)
            {
                _trayManager.Dispose();
                _trayManager = null;
            }

            WriteRuntimeStatus(true);
            Application.ExitThread();
        }

        private void OnWallpaperEngineReady()
        {
            PushSettingsToWallpaper();
            PushPauseStateToWallpaper();
            WriteRuntimeStatus();
        }

        private void OnWallpaperTelemetry(string json)
        {
            try
            {
                var t = _serializer.Deserialize<RuntimeTelemetry>(json);
                if (t == null) return;
                _lastFps = t.fps;
                _lastMaxScare = t.maxScare;
                _lastActiveRipples = t.activeRipples;
                _lastCursorX = t.cursorX;
                _lastCursorY = t.cursorY;
                _lastMsgType = t.lastMsgType;
                if (t.sampleFish != null) _lastSampleFish = t.sampleFish;

                if (_controlForm != null && !_controlForm.IsDisposed)
                {
                    var msg = new Dictionary<string, object>();
                    msg["type"] = "status";
                    msg["status"] = BuildStatusObject();
                    _controlForm.PostJsonMessage(_serializer.Serialize(msg));
                }
                WriteRuntimeStatus();
            }
            catch { }
        }

        private void OnMouseJson(string json)
        {
            if (_wallpaperHost != null && _wallpaperHost.IsEngineReady)
            {
                _mouseSentCount++;
                _wallpaperHost.PostJsonMessage(json);
            }
        }

        private void OnOcclusionChanged(bool occluded)
        {
            if (!_settings.wallpaperActive || !_settings.autoPauseOnFullscreen) return;
            _isAutoPaused = occluded;
            UpdateMouseTrackerState();
            PushPauseStateToWallpaper();
            NotifyControlAndTray();
            WriteRuntimeStatus();
        }

        private void UpdateMouseTrackerState()
        {
            if (_mouseTracker == null) return;
            bool shouldTrack = _settings.wallpaperActive
                && !_settings.isPaused
                && !_isAutoPaused
                && _settings.mouseInteractionEnabled;

            if (shouldTrack) _mouseTracker.Start();
            else _mouseTracker.Stop();
        }

        private void UpdateOcclusionIgnoredHandles()
        {
            if (_occlusionMonitor == null) return;
            IntPtr h1 = (_wallpaperHost != null && !_wallpaperHost.IsDisposed) ? _wallpaperHost.Handle : IntPtr.Zero;
            IntPtr h2 = (_controlForm != null && !_controlForm.IsDisposed) ? _controlForm.Handle : IntPtr.Zero;
            _occlusionMonitor.SetIgnoredHandles(h1, h2);
        }

        private void PushSettingsToWallpaper()
        {
            if (_wallpaperHost == null || _wallpaperHost.IsDisposed) return;
            var bg = _backgroundManager.ResolveBackground(_settings.selectedBackground);
            string bgUrl = (bg != null) ? bg.url : "";

            var cfg = new Dictionary<string, object>();
            cfg["fishCount"] = _settings.fishCount;
            cfg["swimSpeed"] = _settings.swimSpeed;
            cfg["mouseInteractionEnabled"] = _settings.mouseInteractionEnabled;
            cfg["interactionRadius"] = _settings.interactionRadius;
            cfg["interactionSensitivity"] = _settings.interactionSensitivity;
            cfg["rippleIntensity"] = _settings.rippleIntensity;
            cfg["qualityMode"] = _settings.qualityMode;
            cfg["backgroundUrl"] = bgUrl;

            var msg = new Dictionary<string, object>();
            msg["type"] = "applySettings";
            msg["settings"] = cfg;
            _wallpaperHost.PostJsonMessage(_serializer.Serialize(msg));
        }

        private void PushPauseStateToWallpaper()
        {
            if (_wallpaperHost == null || _wallpaperHost.IsDisposed) return;
            bool effectivePaused = _settings.isPaused || _isAutoPaused;
            var msg = new Dictionary<string, object>();
            msg["type"] = "setPaused";
            msg["paused"] = effectivePaused;
            msg["reason"] = _settings.isPaused ? "user" : (_isAutoPaused ? "occlusion" : "");
            _wallpaperHost.PostJsonMessage(_serializer.Serialize(msg));
        }

        private Dictionary<string, object> BuildStatusObject()
        {
            var st = new Dictionary<string, object>();
            st["active"] = _settings.wallpaperActive;
            st["paused"] = _settings.isPaused;
            st["autoPaused"] = _isAutoPaused;
            st["fps"] = (_settings.wallpaperActive && !_settings.isPaused && !_isAutoPaused) ? _lastFps : 0;
            return st;
        }

        private void NotifyControlAndTray()
        {
            if (_controlForm != null && !_controlForm.IsDisposed)
            {
                PushStateToControlPanel(false);
            }
            if (_trayManager != null)
            {
                _trayManager.RefreshMenuState();
            }
        }

        private void WriteRuntimeStatus()
        {
            WriteRuntimeStatus(false);
        }

        private void WriteRuntimeStatus(bool stoppedFinal)
        {
            try
            {
                string stateStr = "Running";
                if (stoppedFinal || !_settings.wallpaperActive) stateStr = "Stopped";
                else if (_settings.isPaused) stateStr = "Paused";
                else if (_isAutoPaused) stateStr = "AutoPaused";

                Rectangle vScreen = SystemInformation.VirtualScreen;
                var obj = new Dictionary<string, object>();
                obj["pid"] = Process.GetCurrentProcess().Id;
                obj["state"] = stateStr;
                obj["fps"] = (stateStr == "Running") ? _lastFps : 0;
                obj["fishCount"] = _settings.fishCount;
                obj["selectedBackground"] = _settings.selectedBackground;
                obj["mouseInteractionEnabled"] = _settings.mouseInteractionEnabled;
                obj["maxScare"] = _lastMaxScare;
                obj["activeRipples"] = _lastActiveRipples;
                obj["cursorX"] = _lastCursorX;
                obj["cursorY"] = _lastCursorY;
                obj["engineReady"] = (_wallpaperHost != null && _wallpaperHost.IsEngineReady);
                obj["mouseSentCount"] = _mouseSentCount;
                obj["lastPostError"] = (_wallpaperHost != null) ? (_wallpaperHost.LastPostError ?? "") : "";
                obj["lastMsgType"] = _lastMsgType ?? "";
                obj["sampleFish"] = _lastSampleFish;
                obj["wallpaperHwnd"] = (_wallpaperHost != null && !_wallpaperHost.IsDisposed && _wallpaperHost.IsAttached)
                    ? _wallpaperHost.Handle.ToInt64()
                    : 0;
                obj["wallpaperParentHwnd"] = (_wallpaperHost != null && !_wallpaperHost.IsDisposed && _wallpaperHost.IsAttached)
                    ? NativeMethods.GetParent(_wallpaperHost.Handle).ToInt64()
                    : 0;
                obj["controlHwnd"] = (_controlForm != null && !_controlForm.IsDisposed)
                    ? _controlForm.Handle.ToInt64()
                    : 0;
                obj["virtualWidth"] = vScreen.Width;
                obj["virtualHeight"] = vScreen.Height;
                obj["timestampUtc"] = DateTime.UtcNow.ToString("o");

                string statusPath = Path.Combine(_settingsManager.AppDataDirectory, "runtime_status.json");
                string tmpPath = statusPath + ".tmp";
                File.WriteAllText(tmpPath, _serializer.Serialize(obj), Encoding.UTF8);
                if (File.Exists(statusPath))
                {
                    File.Replace(tmpPath, statusPath, null);
                }
                else
                {
                    File.Move(tmpPath, statusPath);
                }
            }
            catch { }
        }

        public void Dispose()
        {
            ExitApplication();
        }
    }
}
