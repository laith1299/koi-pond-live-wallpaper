using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.Windows.Forms;

namespace KoiPondWallpaper.Desktop
{
    public class GlobalMouseTracker : IDisposable
    {
        private readonly Timer _timer;
        private readonly Action<string> _postJsonAction;
        private readonly Stopwatch _stopwatch;

        private bool _hasLast;
        private bool _wasMoving;
        private int _lastX;
        private int _lastY;
        private long _lastTickMs;
        private bool _running;

        public GlobalMouseTracker(Action<string> postJsonAction)
        {
            _postJsonAction = postJsonAction;
            _stopwatch = Stopwatch.StartNew();
            _timer = new Timer();
            _timer.Interval = 16; // ~60 Hz lightweight polling
            _timer.Tick += OnTick;
        }

        public void Start()
        {
            if (_running) return;
            _hasLast = false;
            _wasMoving = false;
            _running = true;
            _timer.Start();
        }

        public void Stop()
        {
            if (!_running) return;
            _running = false;
            _timer.Stop();
            _hasLast = false;
            _wasMoving = false;
        }

        private void OnTick(object sender, EventArgs e)
        {
            if (!_running) return;

            NativeMethods.POINT pt;
            if (!NativeMethods.GetCursorPos(out pt)) return;

            Rectangle vScreen = SystemInformation.VirtualScreen;
            int relX = pt.X - vScreen.Left;
            int relY = pt.Y - vScreen.Top;
            long nowMs = _stopwatch.ElapsedMilliseconds;

            double vx = 0;
            double vy = 0;

            if (_hasLast)
            {
                long dtMs = nowMs - _lastTickMs;
                if (dtMs <= 0) dtMs = 16;

                if (relX == _lastX && relY == _lastY)
                {
                    if (_wasMoving)
                    {
                        // Send one immediate zero-velocity settle packet when cursor stops
                        _wasMoving = false;
                    }
                    else if (dtMs < 250)
                    {
                        return;
                    }
                }
                else
                {
                    _wasMoving = true;
                    double dtSec = dtMs / 1000.0;
                    vx = (relX - _lastX) / dtSec;
                    vy = (relY - _lastY) / dtSec;
                }
            }

            _lastX = relX;
            _lastY = relY;
            _lastTickMs = nowMs;
            _hasLast = true;

            string json = string.Format(
                CultureInfo.InvariantCulture,
                "{{\"type\":\"mouse\",\"x\":{0},\"y\":{1},\"vx\":{2},\"vy\":{3}}}",
                relX, relY, Math.Round(vx, 1), Math.Round(vy, 1));

            _postJsonAction(json);
        }

        public void Dispose()
        {
            Stop();
            _timer.Dispose();
        }
    }
}
