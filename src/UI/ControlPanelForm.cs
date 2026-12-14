using System;
using System.Collections.Generic;
using System.Drawing;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using KoiPondWallpaper.Backgrounds;
using KoiPondWallpaper.Config;
using KoiPondWallpaper.Desktop;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace KoiPondWallpaper.UI
{
    public class ControlPanelForm : Form
    {
        private readonly WallpaperController _controller;
        private readonly CoreWebView2Environment _wvEnv;
        private readonly string _webDir;
        private readonly BackgroundManager _bgManager;
        private readonly JavaScriptSerializer _serializer;

        private WebView2 _webView;
        private bool _forceClose;

        public ControlPanelForm(
            WallpaperController controller,
            CoreWebView2Environment wvEnv,
            string webDir,
            BackgroundManager bgManager)
        {
            _controller = controller;
            _wvEnv = wvEnv;
            _webDir = webDir;
            _bgManager = bgManager;
            _serializer = new JavaScriptSerializer();

            Text = "Koi Pond Live Wallpaper — Control Center";
            Size = new Size(980, 690);
            MinimumSize = new Size(760, 540);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(6, 16, 20);
            Icon = IconGenerator.CreateTrayIcon();

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            _webView.DefaultBackgroundColor = Color.FromArgb(6, 16, 20);
            Controls.Add(_webView);

            Load += OnFormLoad;
            FormClosing += OnFormClosing;
        }

        private async void OnFormLoad(object sender, EventArgs e)
        {
            try
            {
                int useDark = 1;
                NativeMethods.DwmSetWindowAttribute(Handle, NativeMethods.DWMWA_USE_IMMERSIVE_DARK_MODE, ref useDark, sizeof(int));
            }
            catch { }

            await InitializeWebViewAsync();
        }

        private async Task InitializeWebViewAsync()
        {
            await _webView.EnsureCoreWebView2Async(_wvEnv);

            CoreWebView2 core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;

            core.SetVirtualHostNameToFolderMapping(
                "app.koipond.local",
                _webDir,
                CoreWebView2HostResourceAccessKind.Allow);

            core.SetVirtualHostNameToFolderMapping(
                "bg.koipond.local",
                _bgManager.BackgroundsRootDirectory,
                CoreWebView2HostResourceAccessKind.Allow);

            if (!_bgManager.CustomBackgroundsDirectory.StartsWith(_bgManager.BackgroundsRootDirectory, StringComparison.OrdinalIgnoreCase))
            {
                core.SetVirtualHostNameToFolderMapping(
                    "bgcustom.koipond.local",
                    _bgManager.CustomBackgroundsDirectory,
                    CoreWebView2HostResourceAccessKind.Allow);
            }

            core.WebMessageReceived += OnWebMessageReceived;
            core.Navigate("https://app.koipond.local/control/control.html");
        }

        public void PostJsonMessage(string json)
        {
            if (_webView == null || _webView.CoreWebView2 == null || IsDisposed) return;
            try
            {
                _webView.CoreWebView2.PostWebMessageAsJson(json);
            }
            catch { }
        }

        public void ForceClose()
        {
            _forceClose = true;
            Close();
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (_forceClose) return;

            if (e.CloseReason == CloseReason.UserClosing)
            {
                if (_controller.Settings.minimizeToTray)
                {
                    // Allow Form to close and dispose its WebView2 renderer process to save RAM;
                    // WallpaperController + TrayIconManager keep running cleanly.
                    return;
                }
                else
                {
                    e.Cancel = true;
                    _controller.ExitApplication();
                }
            }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string raw = e.WebMessageAsJson;
            if (string.IsNullOrEmpty(raw)) return;

            Dictionary<string, object> msg = null;
            try
            {
                msg = _serializer.Deserialize<Dictionary<string, object>>(raw);
            }
            catch { return; }

            if (msg == null || !msg.ContainsKey("type")) return;
            string type = Convert.ToString(msg["type"]);

            if (type == "controlReady")
            {
                _controller.PushStateToControlPanel(true);
            }
            else if (type == "command")
            {
                string action = msg.ContainsKey("action") ? Convert.ToString(msg["action"]) : "";
                if (action == "start") { var ignored = _controller.StartWallpaperAsync(); }
                else if (action == "pause") _controller.PauseWallpaper();
                else if (action == "resume") _controller.ResumeWallpaper();
                else if (action == "stop") _controller.StopWallpaper();
                else if (action == "quit") _controller.ExitApplication();
            }
            else if (type == "updateSettings")
            {
                if (msg.ContainsKey("settings"))
                {
                    string sJson = _serializer.Serialize(msg["settings"]);
                    var updated = _serializer.Deserialize<WallpaperSettings>(sJson);
                    _controller.UpdateSettings(updated);
                }
            }
            else if (type == "selectBackground")
            {
                string id = msg.ContainsKey("id") ? Convert.ToString(msg["id"]) : "";
                _controller.SelectBackground(id);
            }
            else if (type == "importBackground")
            {
                _controller.ImportCustomBackgroundInteractive();
            }
            else if (type == "deleteBackground")
            {
                string id = msg.ContainsKey("id") ? Convert.ToString(msg["id"]) : "";
                _controller.DeleteCustomBackground(id);
            }
            else if (type == "openBackgroundsFolder")
            {
                _controller.OpenBackgroundsFolder();
            }
            else if (type == "refreshBackgrounds")
            {
                _controller.RefreshBackgrounds();
            }
            else if (type == "resetDefaults")
            {
                _controller.ResetDefaults();
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_webView != null)
                {
                    _webView.Dispose();
                    _webView = null;
                }
            }
            base.Dispose(disposing);
        }
    }
}
