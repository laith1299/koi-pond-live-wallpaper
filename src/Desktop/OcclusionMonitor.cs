using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;

namespace KoiPondWallpaper.Desktop
{
    public class OcclusionMonitor : IDisposable
    {
        private readonly Timer _timer;
        private bool _isOccluded;
        private bool _enabled;
        private IntPtr _ignoredHandle1;
        private IntPtr _ignoredHandle2;

        public event Action<bool> OcclusionChanged;

        public bool IsOccluded
        {
            get { return _isOccluded; }
        }

        public OcclusionMonitor()
        {
            _enabled = true;
            _timer = new Timer();
            _timer.Interval = 500;
            _timer.Tick += OnTick;
        }

        public void SetIgnoredHandles(IntPtr wallpaperHost, IntPtr controlForm)
        {
            _ignoredHandle1 = wallpaperHost;
            _ignoredHandle2 = controlForm;
        }

        public void SetEnabled(bool enabled)
        {
            _enabled = enabled;
            if (!enabled)
            {
                UpdateState(false);
                _timer.Stop();
            }
            else
            {
                _timer.Start();
            }
        }

        public void Start()
        {
            if (_enabled) _timer.Start();
        }

        public void Stop()
        {
            _timer.Stop();
            UpdateState(false);
        }

        private void UpdateState(bool occluded)
        {
            if (_isOccluded == occluded) return;
            _isOccluded = occluded;
            var handler = OcclusionChanged;
            if (handler != null) handler(_isOccluded);
        }

        private void OnTick(object sender, EventArgs e)
        {
            if (!_enabled) return;

            bool occluded = CheckFullscreenOrOccluded();
            UpdateState(occluded);
        }

        private bool CheckFullscreenOrOccluded()
        {
            try
            {
                int quns;
                if (NativeMethods.SHQueryUserNotificationState(out quns) == 0)
                {
                    if (quns == NativeMethods.QUNS_RUNNING_D3D_FULL_SCREEN ||
                        quns == NativeMethods.QUNS_PRESENTATION_MODE)
                    {
                        return true;
                    }
                }
            }
            catch { }

            Screen[] screens = Screen.AllScreens;
            if (screens == null || screens.Length == 0) return false;

            var coveredScreens = new bool[screens.Length];
            var windowRects = new List<Rectangle>();

            NativeMethods.EnumWindows((hwnd, lParam) =>
            {
                if (hwnd == _ignoredHandle1 || hwnd == _ignoredHandle2) return true;
                if (!NativeMethods.IsWindowVisible(hwnd) || NativeMethods.IsIconic(hwnd)) return true;

                int cloaked = 0;
                NativeMethods.DwmGetWindowAttribute(hwnd, NativeMethods.DWMWA_CLOAKED, out cloaked, sizeof(int));
                if (cloaked != 0) return true;

                string cls = NativeMethods.GetWindowClass(hwnd);
                if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" ||
                    cls == "Shell_SecondaryTrayWnd" || cls == "Windows.UI.Core.CoreWindow")
                {
                    return true;
                }

                NativeMethods.RECT r;
                if (!NativeMethods.GetWindowRect(hwnd, out r)) return true;
                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                if (w < 200 || h < 200) return true;

                windowRects.Add(new Rectangle(r.Left, r.Top, w, h));
                return true;
            }, IntPtr.Zero);

            for (int i = 0; i < screens.Length; i++)
            {
                Rectangle area = screens[i].WorkingArea;
                long areaPx = (long)area.Width * area.Height;
                if (areaPx <= 0)
                {
                    coveredScreens[i] = true;
                    continue;
                }

                foreach (Rectangle wr in windowRects)
                {
                    Rectangle inter = Rectangle.Intersect(area, wr);
                    long interPx = (long)inter.Width * inter.Height;
                    if (interPx * 100 >= areaPx * 95)
                    {
                        coveredScreens[i] = true;
                        break;
                    }
                }
            }

            foreach (bool covered in coveredScreens)
            {
                if (!covered) return false;
            }
            return true;
        }

        public void Dispose()
        {
            _timer.Dispose();
        }
    }
}
