using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace KoiPondSetup
{
    internal static class SetupNative
    {
        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int val, int sz);
    }

    internal static class SetupProgram
    {
        private const string ResourceName = "KoiPondPayload.zip";
        private const string AppFolderName = "KoiPondWallpaper";
        private const string ShortcutName = "Koi Pond Live Wallpaper.lnk";

        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool silent = false;
            bool uninstall = false;
            string customDir = null;

            if (args != null)
            {
                for (int i = 0; i < args.Length; i++)
                {
                    string a = args[i].Trim().ToLowerInvariant();
                    if (a == "--silent" || a == "/s") silent = true;
                    else if (a == "--uninstall" || a == "/u") uninstall = true;
                    else if ((a == "--dir" || a == "/d") && i + 1 < args.Length) customDir = args[++i];
                }
            }

            string defaultDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Programs",
                AppFolderName);
            string installDir = string.IsNullOrEmpty(customDir) ? defaultDir : customDir;

            if (uninstall)
            {
                RunUninstall(installDir, silent);
                return 0;
            }

            if (silent)
            {
                InstallFiles(installDir, true, true, false);
                return 0;
            }

            Application.Run(new InstallerForm(installDir));
            return 0;
        }

        public static void StopRunningInstances()
        {
            try
            {
                foreach (Process p in Process.GetProcessesByName("KoiPondWallpaper"))
                {
                    try
                    {
                        p.Kill();
                        p.WaitForExit(3000);
                    }
                    catch { }
                }
            }
            catch { }
        }

        public static void InstallFiles(string installDir, bool desktopShortcut, bool startMenuShortcut, bool launchAfter)
        {
            StopRunningInstances();
            Thread.Sleep(200);

            Directory.CreateDirectory(installDir);

            // Preserve user's custom backgrounds if reinstalling
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream resStream = asm.GetManifestResourceStream(ResourceName))
            {
                if (resStream == null)
                {
                    throw new InvalidOperationException("Embedded installer payload missing.");
                }

                string tempZip = Path.Combine(Path.GetTempPath(), "KoiPondSetup_" + Guid.NewGuid().ToString("N") + ".zip");
                try
                {
                    using (var fs = new FileStream(tempZip, FileMode.Create, FileAccess.Write))
                    {
                        resStream.CopyTo(fs);
                    }

                    using (ZipArchive archive = ZipFile.OpenRead(tempZip))
                    {
                        foreach (ZipArchiveEntry entry in archive.Entries)
                        {
                            string destPath = Path.Combine(installDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar));
                            if (string.IsNullOrEmpty(entry.Name))
                            {
                                Directory.CreateDirectory(destPath);
                                continue;
                            }
                            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                            entry.ExtractToFile(destPath, true);
                        }
                    }
                }
                finally
                {
                    try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                }
            }

            string exePath = Path.Combine(installDir, "KoiPondWallpaper.exe");
            if (desktopShortcut)
            {
                string desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                CreateShortcut(Path.Combine(desktopDir, ShortcutName), exePath, installDir, "Interactive Koi Fish Live Wallpaper");
            }

            if (startMenuShortcut)
            {
                string startDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.StartMenu),
                    "Programs");
                Directory.CreateDirectory(startDir);
                CreateShortcut(Path.Combine(startDir, ShortcutName), exePath, installDir, "Interactive Koi Fish Live Wallpaper");
            }

            RegisterAddRemovePrograms(installDir, exePath);

            if (launchAfter && File.Exists(exePath))
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = exePath,
                    WorkingDirectory = installDir,
                    UseShellExecute = true
                });
            }
        }

        private static void RunUninstall(string installDir, bool silent)
        {
            StopRunningInstances();
            Thread.Sleep(200);

            try
            {
                using (RegistryKey runKey = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
                {
                    if (runKey != null && runKey.GetValue("KoiPondLiveWallpaper") != null)
                    {
                        runKey.DeleteValue("KoiPondLiveWallpaper", false);
                    }
                }
                Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\KoiPondLiveWallpaper", false);
            }
            catch { }

            try
            {
                string deskLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), ShortcutName);
                if (File.Exists(deskLnk)) File.Delete(deskLnk);

                string startLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs", ShortcutName);
                if (File.Exists(startLnk)) File.Delete(startLnk);
            }
            catch { }

            if (Directory.Exists(installDir))
            {
                try { Directory.Delete(installDir, true); } catch { }
            }

            if (!silent)
            {
                MessageBox.Show("Koi Pond Live Wallpaper has been uninstalled.", "Uninstall Complete", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        }

        private static void CreateShortcut(string shortcutPath, string targetExe, string workDir, string description)
        {
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                if (shellType == null) return;
                object shell = Activator.CreateInstance(shellType);
                object lnk = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
                Type lnkType = lnk.GetType();
                lnkType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, lnk, new object[] { targetExe });
                lnkType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, lnk, new object[] { workDir });
                lnkType.InvokeMember("Description", BindingFlags.SetProperty, null, lnk, new object[] { description });
                lnkType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, lnk, new object[] { targetExe + ",0" });
                lnkType.InvokeMember("Save", BindingFlags.InvokeMethod, null, lnk, null);
            }
            catch { }
        }

        private static void RegisterAddRemovePrograms(string installDir, string exePath)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\KoiPondLiveWallpaper"))
                {
                    if (key == null) return;
                    key.SetValue("DisplayName", "Koi Pond Live Wallpaper");
                    key.SetValue("DisplayVersion", "1.0.0");
                    key.SetValue("Publisher", "KoiPond Desktop");
                    key.SetValue("InstallLocation", installDir);
                    key.SetValue("DisplayIcon", exePath);
                    key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                    key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                }
            }
            catch { }
        }
    }

    internal class InstallerForm : Form
    {
        private TextBox _txtPath;
        private CheckBox _chkDesktop;
        private CheckBox _chkStartMenu;
        private CheckBox _chkLaunch;
        private Button _btnInstall;
        private Label _lblStatus;

        public InstallerForm(string defaultInstallDir)
        {
            Text = "Koi Pond Live Wallpaper — Setup";
            Size = new Size(540, 380);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(8, 20, 25);
            ForeColor = Color.FromArgb(230, 244, 241);
            Font = new Font("Segoe UI", 9.5f);

            Load += (s, e) =>
            {
                try
                {
                    int dark = 1;
                    SetupNative.DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int));
                }
                catch { }
            };

            var lblTitle = new Label
            {
                Text = "Install Koi Pond Live Wallpaper",
                Font = new Font("Segoe UI", 15f, FontStyle.Bold),
                ForeColor = Color.FromArgb(45, 212, 191),
                Location = new Point(26, 22),
                AutoSize = true
            };

            var lblSub = new Label
            {
                Text = "Interactive animated Japanese Koi pond desktop wallpaper for Windows 10 (64-bit).",
                ForeColor = Color.FromArgb(148, 184, 192),
                Location = new Point(28, 56),
                Size = new Size(475, 24)
            };

            var lblDest = new Label
            {
                Text = "Installation Directory:",
                Location = new Point(28, 96),
                AutoSize = true
            };

            _txtPath = new TextBox
            {
                Text = defaultInstallDir,
                Location = new Point(28, 120),
                Size = new Size(385, 26),
                BackColor = Color.FromArgb(15, 34, 42),
                ForeColor = Color.FromArgb(230, 244, 241),
                BorderStyle = BorderStyle.FixedSingle
            };

            var btnBrowse = new Button
            {
                Text = "Browse...",
                Location = new Point(422, 119),
                Size = new Size(80, 27),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(20, 44, 54),
                ForeColor = Color.FromArgb(230, 244, 241)
            };
            btnBrowse.FlatAppearance.BorderColor = Color.FromArgb(42, 90, 107);
            btnBrowse.Click += (s, e) =>
            {
                using (var fbd = new FolderBrowserDialog())
                {
                    fbd.SelectedPath = _txtPath.Text;
                    if (fbd.ShowDialog(this) == DialogResult.OK)
                    {
                        _txtPath.Text = Path.Combine(fbd.SelectedPath, "KoiPondWallpaper");
                    }
                }
            };

            _chkDesktop = new CheckBox
            {
                Text = "Create Desktop shortcut",
                Checked = true,
                Location = new Point(28, 165),
                AutoSize = true
            };

            _chkStartMenu = new CheckBox
            {
                Text = "Create Start Menu shortcut",
                Checked = true,
                Location = new Point(28, 193),
                AutoSize = true
            };

            _chkLaunch = new CheckBox
            {
                Text = "Launch Koi Pond Live Wallpaper after installation",
                Checked = true,
                Location = new Point(28, 221),
                AutoSize = true
            };

            _lblStatus = new Label
            {
                Text = "Ready to install.",
                ForeColor = Color.FromArgb(148, 184, 192),
                Location = new Point(28, 262),
                Size = new Size(475, 22)
            };

            _btnInstall = new Button
            {
                Text = "Install Now",
                Location = new Point(362, 294),
                Size = new Size(140, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(13, 148, 136),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 10f, FontStyle.Bold)
            };
            _btnInstall.FlatAppearance.BorderColor = Color.FromArgb(45, 212, 191);
            _btnInstall.Click += OnInstallClick;

            var btnCancel = new Button
            {
                Text = "Cancel",
                Location = new Point(260, 294),
                Size = new Size(92, 36),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(15, 34, 42),
                ForeColor = Color.FromArgb(200, 220, 225)
            };
            btnCancel.FlatAppearance.BorderColor = Color.FromArgb(30, 68, 82);
            btnCancel.Click += (s, e) => Close();

            Controls.AddRange(new Control[]
            {
                lblTitle, lblSub, lblDest, _txtPath, btnBrowse,
                _chkDesktop, _chkStartMenu, _chkLaunch, _lblStatus,
                btnCancel, _btnInstall
            });
        }

        private void OnInstallClick(object sender, EventArgs e)
        {
            _btnInstall.Enabled = false;
            _lblStatus.Text = "Extracting application files and pond assets...";
            Application.DoEvents();

            try
            {
                SetupProgram.InstallFiles(_txtPath.Text.Trim(), _chkDesktop.Checked, _chkStartMenu.Checked, _chkLaunch.Checked);
                _lblStatus.Text = "Installation complete!";
                MessageBox.Show(this, "Koi Pond Live Wallpaper installed successfully!", "Setup Complete", MessageBoxButtons.OK, MessageBoxIcon.Information);
                Close();
            }
            catch (Exception ex)
            {
                _lblStatus.Text = "Installation failed.";
                _btnInstall.Enabled = true;
                MessageBox.Show(this, "Installation error:\n" + ex.Message, "Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}
