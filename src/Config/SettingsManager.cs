using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace KoiPondWallpaper.Config
{
    public class SettingsManager
    {
        private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "KoiPondLiveWallpaper";

        private readonly string _appDataDir;
        private readonly string _settingsFilePath;
        private readonly JavaScriptSerializer _serializer;

        public string AppDataDirectory
        {
            get { return _appDataDir; }
        }

        public string SettingsFilePath
        {
            get { return _settingsFilePath; }
        }

        public SettingsManager()
        {
            _appDataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "KoiPondWallpaper");
            Directory.CreateDirectory(_appDataDir);
            _settingsFilePath = Path.Combine(_appDataDir, "settings.json");
            _serializer = new JavaScriptSerializer();
        }

        public WallpaperSettings Load()
        {
            var settings = new WallpaperSettings();
            try
            {
                if (File.Exists(_settingsFilePath))
                {
                    string json = File.ReadAllText(_settingsFilePath, Encoding.UTF8);
                    var loaded = _serializer.Deserialize<WallpaperSettings>(json);
                    if (loaded != null)
                    {
                        settings = loaded;
                    }
                }
            }
            catch
            {
                settings = new WallpaperSettings();
            }

            settings.ClampAndNormalize();
            return settings;
        }

        public void Save(WallpaperSettings settings)
        {
            if (settings == null) return;
            settings.ClampAndNormalize();
            try
            {
                string json = _serializer.Serialize(settings);
                string tempPath = _settingsFilePath + ".tmp";
                File.WriteAllText(tempPath, json, Encoding.UTF8);
                if (File.Exists(_settingsFilePath))
                {
                    File.Replace(tempPath, _settingsFilePath, null);
                }
                else
                {
                    File.Move(tempPath, _settingsFilePath);
                }
            }
            catch
            {
                try
                {
                    File.WriteAllText(_settingsFilePath, _serializer.Serialize(settings), Encoding.UTF8);
                }
                catch { }
            }
        }

        public void ApplyStartupRegistry(bool enable, string exePath)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true))
                {
                    if (key == null) return;
                    if (enable)
                    {
                        string command = string.Format("\"{0}\" --autostart", exePath);
                        key.SetValue(RunValueName, command, RegistryValueKind.String);
                    }
                    else
                    {
                        if (key.GetValue(RunValueName) != null)
                        {
                            key.DeleteValue(RunValueName, false);
                        }
                    }
                }
            }
            catch { }
        }
    }
}
