using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace KoiPondWallpaper.Desktop
{
    public class DesktopWallpaperHost : Form
    {
        private readonly CoreWebView2Environment _wvEnv;
        private readonly string _webDir;
        private readonly string _backgroundsRootDir;
        private readonly string _customBackgroundsDir;

        private WebView2 _webView;
        private bool _isReady;
        private bool _attached;
        private uint _taskbarCreatedMsg;

        public event Action EngineReady;
        public event Action<string> EngineTelemetryReceived;

        public bool IsEngineReady
        {
            get { return _isReady; }
        }

        public bool IsAttached
        {
            get { return _attached; }
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= (int)(NativeMethods.WS_EX_TOOLWINDOW | NativeMethods.WS_EX_NOACTIVATE);
                return cp;
            }
        }

        protected override bool ShowWithoutActivation
        {
            get { return true; }
        }

        public DesktopWallpaperHost(
            CoreWebView2Environment wvEnv,
            string webDir,
            string backgroundsRootDir,
            string customBackgroundsDir)
        {
            _wvEnv = wvEnv;
            _webDir = webDir;
            _backgroundsRootDir = backgroundsRootDir;
            _customBackgroundsDir = customBackgroundsDir;
            _taskbarCreatedMsg = NativeMethods.RegisterWindowMessage("TaskbarCreated");

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(4, 19, 22);
            TopMost = false;

            // Start offscreen at real desktop dimensions before WebView2 initialization
            Rectangle vScreen = SystemInformation.VirtualScreen;
            Location = new Point(-32000, -32000);
            Size = new Size(Math.Max(1, vScreen.Width), Math.Max(1, vScreen.Height));

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            _webView.DefaultBackgroundColor = Color.FromArgb(4, 19, 22);
            Controls.Add(_webView);

            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
        }

        public async Task InitializeAsync()
        {
            if (!IsHandleCreated)
            {
                CreateHandle();
            }
            Show();

            await _webView.EnsureCoreWebView2Async(_wvEnv);

            CoreWebView2 core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsPinchZoomEnabled = false;

            core.SetVirtualHostNameToFolderMapping(
                "app.koipond.local",
                _webDir,
                CoreWebView2HostResourceAccessKind.Allow);

            core.SetVirtualHostNameToFolderMapping(
                "bg.koipond.local",
                _backgroundsRootDir,
                CoreWebView2HostResourceAccessKind.Allow);

            if (!_customBackgroundsDir.StartsWith(_backgroundsRootDir, StringComparison.OrdinalIgnoreCase))
            {
                core.SetVirtualHostNameToFolderMapping(
                    "bgcustom.koipond.local",
                    _customBackgroundsDir,
                    CoreWebView2HostResourceAccessKind.Allow);
            }

            core.WebMessageReceived += OnWebMessageReceived;
            core.Navigate("https://app.koipond.local/wallpaper.html");
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string json = e.WebMessageAsJson;
            if (string.IsNullOrEmpty(json)) return;

            if (json.IndexOf("\"ready\"", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                _isReady = true;
                var handler = EngineReady;
                if (handler != null) handler();
            }
            else if (json.IndexOf("\"telemetry\"", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                var tHandler = EngineTelemetryReceived;
                if (tHandler != null) tHandler(json);
            }
        }

        public string LastPostError { get; private set; }

        public void PostJsonMessage(string json)
        {
            if (_webView == null || _webView.CoreWebView2 == null) return;
            try
            {
                _webView.CoreWebView2.PostWebMessageAsJson(json);
            }
            catch (Exception ex)
            {
                LastPostError = ex.Message + " | json=" + json;
            }
        }

        public bool AttachToDesktop()
        {
            if (!IsHandleCreated) CreateHandle();

            IntPtr progman = NativeMethods.FindWindow("Progman", null);
            if (progman == IntPtr.Zero) return false;

            IntPtr result;
            NativeMethods.SendMessageTimeout(progman, 0x052C, new IntPtr(0xD), new IntPtr(0x1), NativeMethods.SMTO_NORMAL, 1000, out result);
            NativeMethods.SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, NativeMethods.SMTO_NORMAL, 1000, out result);

            IntPtr defViewInProgman = NativeMethods.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
            Rectangle vScreen = SystemInformation.VirtualScreen;

            // Ensure wallpaper window never grabs focus or blocks desktop clicks
            NativeMethods.EnableWindow(Handle, false);
            long exStyle = NativeMethods.GetWindowLongPtr(Handle, NativeMethods.GWL_EXSTYLE);
            exStyle |= NativeMethods.WS_EX_TOOLWINDOW | NativeMethods.WS_EX_NOACTIVATE;
            NativeMethods.SetWindowLongPtr(Handle, NativeMethods.GWL_EXSTYLE, exStyle);

            long style = NativeMethods.GetWindowLongPtr(Handle, NativeMethods.GWL_STYLE);
            style &= ~((long)NativeMethods.WS_POPUP);
            style |= (long)(NativeMethods.WS_CHILD | NativeMethods.WS_VISIBLE | NativeMethods.WS_CLIPSIBLINGS | NativeMethods.WS_CLIPCHILDREN | NativeMethods.WS_DISABLED);
            NativeMethods.SetWindowLongPtr(Handle, NativeMethods.GWL_STYLE, style);

            if (defViewInProgman != IntPtr.Zero)
            {
                // Windows 10 Build 19045.4651+ Layered Progman Mode
                NativeMethods.SetParent(Handle, progman);

                var pt = new NativeMethods.POINT { X = vScreen.Left, Y = vScreen.Top };
                NativeMethods.ScreenToClient(progman, ref pt);

                // Place immediately behind SHELLDLL_DefView in Z-order
                NativeMethods.SetWindowPos(
                    Handle,
                    defViewInProgman,
                    pt.X, pt.Y, vScreen.Width, vScreen.Height,
                    NativeMethods.SWP_NOACTIVATE | NativeMethods.SWP_SHOWWINDOW | NativeMethods.SWP_FRAMECHANGED);

                // If Explorer created a child WorkerW inside Progman, push it behind our wallpaper
                IntPtr childWorkerW = NativeMethods.FindWindowEx(progman, IntPtr.Zero, "WorkerW", null);
                if (childWorkerW != IntPtr.Zero && childWorkerW != Handle)
                {
                    NativeMethods.SetWindowPos(
                        childWorkerW,
                        Handle,
                        0, 0, 0, 0,
                        NativeMethods.SWP_NOMOVE | NativeMethods.SWP_NOSIZE | NativeMethods.SWP_NOACTIVATE);
                }
            }
            else
            {
                // Classic WorkerW Mode (older Windows 10)
                IntPtr targetWorkerW = IntPtr.Zero;
                NativeMethods.EnumWindows((topHandle, lParam) =>
                {
                    IntPtr def = NativeMethods.FindWindowEx(topHandle, IntPtr.Zero, "SHELLDLL_DefView", null);
                    if (def != IntPtr.Zero)
                    {
                        targetWorkerW = NativeMethods.FindWindowEx(IntPtr.Zero, topHandle, "WorkerW", null);
                        return false;
                    }
                    return true;
                }, IntPtr.Zero);

                IntPtr parentTarget = (targetWorkerW != IntPtr.Zero) ? targetWorkerW : progman;
                NativeMethods.SetParent(Handle, parentTarget);

                var pt = new NativeMethods.POINT { X = vScreen.Left, Y = vScreen.Top };
                NativeMethods.ScreenToClient(parentTarget, ref pt);

                NativeMethods.SetWindowPos(
                    Handle,
                    IntPtr.Zero,
                    pt.X, pt.Y, vScreen.Width, vScreen.Height,
                    NativeMethods.SWP_NOZORDER | NativeMethods.SWP_NOACTIVATE | NativeMethods.SWP_SHOWWINDOW | NativeMethods.SWP_FRAMECHANGED);
            }

            _attached = true;
            return true;
        }

        public void DetachFromDesktopAndRestore()
        {
            if (!_attached) return;
            _attached = false;

            try
            {
                NativeMethods.SetWindowPos(Handle, IntPtr.Zero, -32000, -32000, 1, 1,
                    NativeMethods.SWP_HIDEWINDOW | NativeMethods.SWP_NOACTIVATE | NativeMethods.SWP_NOZORDER);
                NativeMethods.SetParent(Handle, IntPtr.Zero);
            }
            catch { }

            RestoreStaticDesktopWallpaper();
        }

        public static void RestoreStaticDesktopWallpaper()
        {
            try
            {
                var sb = new StringBuilder(1024);
                if (NativeMethods.SystemParametersInfo(NativeMethods.SPI_GETDESKWALLPAPER, (uint)sb.Capacity, sb, 0))
                {
                    string path = sb.ToString();
                    NativeMethods.SystemParametersInfo(NativeMethods.SPI_SETDESKWALLPAPER, 0, path, NativeMethods.SPIF_SENDCHANGE);
                }
                IntPtr progman = NativeMethods.FindWindow("Progman", null);
                if (progman != IntPtr.Zero)
                {
                    NativeMethods.InvalidateRect(progman, IntPtr.Zero, true);
                }
            }
            catch { }
        }

        private void OnDisplaySettingsChanged(object sender, EventArgs e)
        {
            if (_attached && !IsDisposed)
            {
                try
                {
                    BeginInvoke((Action)(() => AttachToDesktop()));
                }
                catch { }
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (_taskbarCreatedMsg != 0 && m.Msg == (int)_taskbarCreatedMsg)
            {
                if (_attached)
                {
                    BeginInvoke((Action)(() => AttachToDesktop()));
                }
            }
            base.WndProc(ref m);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
                if (_attached)
                {
                    DetachFromDesktopAndRestore();
                }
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
