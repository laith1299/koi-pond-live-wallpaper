using System;
using System.Collections.Generic;
using System.Drawing;
using System.Windows.Forms;
using KoiPondWallpaper.Backgrounds;

namespace KoiPondWallpaper.UI
{
    internal class DarkTrayColorTable : ProfessionalColorTable
    {
        public override Color MenuBorder { get { return Color.FromArgb(30, 68, 82); } }
        public override Color MenuItemBorder { get { return Color.FromArgb(45, 212, 191); } }
        public override Color MenuItemSelected { get { return Color.FromArgb(20, 52, 64); } }
        public override Color MenuItemSelectedGradientBegin { get { return Color.FromArgb(20, 52, 64); } }
        public override Color MenuItemSelectedGradientEnd { get { return Color.FromArgb(20, 52, 64); } }
        public override Color ToolStripDropDownBackground { get { return Color.FromArgb(10, 24, 30); } }
        public override Color ImageMarginGradientBegin { get { return Color.FromArgb(10, 24, 30); } }
        public override Color ImageMarginGradientMiddle { get { return Color.FromArgb(10, 24, 30); } }
        public override Color ImageMarginGradientEnd { get { return Color.FromArgb(10, 24, 30); } }
        public override Color SeparatorDark { get { return Color.FromArgb(27, 59, 71); } }
        public override Color CheckBackground { get { return Color.FromArgb(13, 148, 136); } }
        public override Color CheckSelectedBackground { get { return Color.FromArgb(20, 184, 166); } }
    }

    public class TrayIconManager : IDisposable
    {
        private readonly WallpaperController _controller;
        private readonly NotifyIcon _notifyIcon;
        private readonly ContextMenuStrip _menu;

        private ToolStripMenuItem _miOpen;
        private ToolStripMenuItem _miStart;
        private ToolStripMenuItem _miPauseResume;
        private ToolStripMenuItem _miStop;
        private ToolStripMenuItem _miMouse;
        private ToolStripMenuItem _miBackgrounds;
        private ToolStripMenuItem _miQuality;
        private ToolStripMenuItem _miExit;

        public TrayIconManager(WallpaperController controller)
        {
            _controller = controller;
            _menu = new ContextMenuStrip();
            _menu.Renderer = new ToolStripProfessionalRenderer(new DarkTrayColorTable());
            _menu.ForeColor = Color.FromArgb(230, 244, 241);
            _menu.BackColor = Color.FromArgb(10, 24, 30);

            _miOpen = new ToolStripMenuItem("Open Settings...", null, (s, e) => _controller.ShowControlPanel());
            _miOpen.Font = new Font(_miOpen.Font, FontStyle.Bold);

            _miStart = new ToolStripMenuItem("Start Wallpaper", null, (s, e) => { var ignored = _controller.StartWallpaperAsync(); });
            _miPauseResume = new ToolStripMenuItem("Pause Animation", null, (s, e) =>
            {
                if (_controller.Settings.isPaused) _controller.ResumeWallpaper();
                else _controller.PauseWallpaper();
            });
            _miStop = new ToolStripMenuItem("Stop Wallpaper", null, (s, e) => _controller.StopWallpaper());

            _miMouse = new ToolStripMenuItem("Mouse Interaction", null, (s, e) =>
            {
                _controller.ToggleMouseInteraction(!_controller.Settings.mouseInteractionEnabled);
            });

            _miBackgrounds = new ToolStripMenuItem("Pond Background");
            _miQuality = new ToolStripMenuItem("Quality Mode");
            BuildQualitySubmenu();

            _miExit = new ToolStripMenuItem("Exit", null, (s, e) => _controller.ExitApplication());

            _menu.Items.Add(_miOpen);
            _menu.Items.Add(new ToolStripSeparator());
            _menu.Items.Add(_miStart);
            _menu.Items.Add(_miPauseResume);
            _menu.Items.Add(_miStop);
            _menu.Items.Add(new ToolStripSeparator());
            _menu.Items.Add(_miMouse);
            _menu.Items.Add(_miBackgrounds);
            _menu.Items.Add(_miQuality);
            _menu.Items.Add(new ToolStripSeparator());
            _menu.Items.Add(_miExit);

            _menu.Opening += (s, e) => RefreshMenuState();

            _notifyIcon = new NotifyIcon();
            _notifyIcon.Icon = IconGenerator.CreateTrayIcon();
            _notifyIcon.Text = "Koi Pond Live Wallpaper";
            _notifyIcon.ContextMenuStrip = _menu;
            _notifyIcon.Visible = true;
            _notifyIcon.DoubleClick += (s, e) => _controller.ShowControlPanel();

            RefreshMenuState();
        }

        private void BuildQualitySubmenu()
        {
            string[] modes = new string[] { "Low", "Balanced", "High" };
            foreach (string mode in modes)
            {
                string captured = mode;
                var item = new ToolStripMenuItem(captured, null, (s, e) =>
                {
                    var clone = _controller.Settings.Clone();
                    clone.qualityMode = captured;
                    _controller.UpdateSettings(clone);
                });
                _miQuality.DropDownItems.Add(item);
            }
        }

        public void RefreshMenuState()
        {
            var s = _controller.Settings;
            _miStart.Enabled = !s.wallpaperActive;
            _miPauseResume.Enabled = s.wallpaperActive;
            _miPauseResume.Text = s.isPaused ? "Resume Animation" : "Pause Animation";
            _miStop.Enabled = s.wallpaperActive;
            _miMouse.Checked = s.mouseInteractionEnabled;

            // Quality checks
            foreach (ToolStripMenuItem qi in _miQuality.DropDownItems)
            {
                qi.Checked = string.Equals(qi.Text, s.qualityMode, StringComparison.OrdinalIgnoreCase);
            }

            // Dynamic backgrounds list
            _miBackgrounds.DropDownItems.Clear();
            List<BackgroundItem> bgs = _controller.GetBackgrounds();
            foreach (BackgroundItem bg in bgs)
            {
                string bgId = bg.id;
                var bi = new ToolStripMenuItem(bg.name, null, (sender, args) => _controller.SelectBackground(bgId));
                bi.Checked = string.Equals(bgId, s.selectedBackground, StringComparison.OrdinalIgnoreCase);
                _miBackgrounds.DropDownItems.Add(bi);
            }
        }

        public void Dispose()
        {
            if (_notifyIcon != null)
            {
                _notifyIcon.Visible = false;
                _notifyIcon.Dispose();
            }
            if (_menu != null)
            {
                _menu.Dispose();
            }
        }
    }
}
