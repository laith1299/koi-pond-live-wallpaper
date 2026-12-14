using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

namespace KoiPondWallpaper.Backgrounds
{
    public class BackgroundItem
    {
        public string id { get; set; }
        public string name { get; set; }
        public string description { get; set; }
        public string url { get; set; }
        public string filePath { get; set; }
        public bool isCustom { get; set; }
    }

    internal class BackgroundManifestEntry
    {
        public string file { get; set; }
        public string name { get; set; }
        public string description { get; set; }
    }

    internal class BackgroundManifest
    {
        public List<BackgroundManifestEntry> backgrounds { get; set; }
    }

    public class BackgroundManager
    {
        private static readonly HashSet<string> SupportedExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".jpg", ".jpeg", ".png", ".webp", ".bmp"
        };

        private readonly string _backgroundsRootDir;
        private readonly string _customDir;
        private readonly JavaScriptSerializer _serializer;

        public string BackgroundsRootDirectory
        {
            get { return _backgroundsRootDir; }
        }

        public string CustomBackgroundsDirectory
        {
            get { return _customDir; }
        }

        public BackgroundManager(string appBaseDir)
        {
            _backgroundsRootDir = Path.Combine(appBaseDir, "backgrounds");
            if (!Directory.Exists(_backgroundsRootDir))
            {
                Directory.CreateDirectory(_backgroundsRootDir);
            }

            _customDir = Path.Combine(_backgroundsRootDir, "custom");
            try
            {
                Directory.CreateDirectory(_customDir);
            }
            catch
            {
                _customDir = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    "KoiPondWallpaper", "custom_backgrounds");
                Directory.CreateDirectory(_customDir);
            }

            _serializer = new JavaScriptSerializer();
        }

        private Dictionary<string, BackgroundManifestEntry> LoadManifest()
        {
            var dict = new Dictionary<string, BackgroundManifestEntry>(StringComparer.OrdinalIgnoreCase);
            string manifestPath = Path.Combine(_backgroundsRootDir, "backgrounds.json");
            if (!File.Exists(manifestPath)) return dict;

            try
            {
                string json = File.ReadAllText(manifestPath, Encoding.UTF8);
                var manifest = _serializer.Deserialize<BackgroundManifest>(json);
                if (manifest != null && manifest.backgrounds != null)
                {
                    foreach (var entry in manifest.backgrounds)
                    {
                        if (!string.IsNullOrEmpty(entry.file))
                        {
                            dict[entry.file] = entry;
                        }
                    }
                }
            }
            catch { }
            return dict;
        }

        private static string PrettifyFilename(string fileNameWithoutExt)
        {
            string cleaned = fileNameWithoutExt.Replace('_', ' ').Replace('-', ' ').Trim();
            if (string.IsNullOrEmpty(cleaned)) return "Custom Pond";
            return CultureInfo.InvariantCulture.TextInfo.ToTitleCase(cleaned.ToLowerInvariant());
        }

        public List<BackgroundItem> GetAvailableBackgrounds()
        {
            var list = new List<BackgroundItem>();
            var manifest = LoadManifest();

            // 1. Built-in / root backgrounds (in manifest order first, then any newly dropped images)
            var seenFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var kvp in manifest)
            {
                string fullPath = Path.Combine(_backgroundsRootDir, kvp.Key);
                if (File.Exists(fullPath) && SupportedExtensions.Contains(Path.GetExtension(fullPath)))
                {
                    seenFiles.Add(kvp.Key);
                    list.Add(new BackgroundItem
                    {
                        id = kvp.Key,
                        name = string.IsNullOrEmpty(kvp.Value.name) ? PrettifyFilename(Path.GetFileNameWithoutExtension(kvp.Key)) : kvp.Value.name,
                        description = kvp.Value.description ?? "Built-in Japanese pond environment.",
                        url = "https://bg.koipond.local/" + Uri.EscapeDataString(kvp.Key),
                        filePath = fullPath,
                        isCustom = false
                    });
                }
            }

            // Auto-discover any extra image files dropped directly into backgrounds/
            string[] rootFiles = Directory.GetFiles(_backgroundsRootDir);
            Array.Sort(rootFiles, StringComparer.OrdinalIgnoreCase);
            foreach (string path in rootFiles)
            {
                string fileName = Path.GetFileName(path);
                if (seenFiles.Contains(fileName)) continue;
                if (!SupportedExtensions.Contains(Path.GetExtension(fileName))) continue;

                list.Add(new BackgroundItem
                {
                    id = fileName,
                    name = PrettifyFilename(Path.GetFileNameWithoutExtension(fileName)),
                    description = "Added pond background image.",
                    url = "https://bg.koipond.local/" + Uri.EscapeDataString(fileName),
                    filePath = path,
                    isCustom = false
                });
            }

            // 2. Custom imported backgrounds in backgrounds/custom/
            if (Directory.Exists(_customDir))
            {
                string[] customFiles = Directory.GetFiles(_customDir);
                Array.Sort(customFiles, StringComparer.OrdinalIgnoreCase);
                bool underBgRoot = _customDir.StartsWith(_backgroundsRootDir, StringComparison.OrdinalIgnoreCase);
                foreach (string path in customFiles)
                {
                    string fileName = Path.GetFileName(path);
                    if (!SupportedExtensions.Contains(Path.GetExtension(fileName))) continue;
                    string id = "custom/" + fileName;
                    string url = underBgRoot
                        ? "https://bg.koipond.local/custom/" + Uri.EscapeDataString(fileName)
                        : "https://bgcustom.koipond.local/" + Uri.EscapeDataString(fileName);

                    list.Add(new BackgroundItem
                    {
                        id = id,
                        name = PrettifyFilename(Path.GetFileNameWithoutExtension(fileName)),
                        description = "Custom imported pond background.",
                        url = url,
                        filePath = path,
                        isCustom = true
                    });
                }
            }

            return list;
        }

        public BackgroundItem ResolveBackground(string idOrDefault)
        {
            var all = GetAvailableBackgrounds();
            if (all.Count == 0) return null;

            if (!string.IsNullOrEmpty(idOrDefault))
            {
                foreach (var item in all)
                {
                    if (string.Equals(item.id, idOrDefault, StringComparison.OrdinalIgnoreCase))
                    {
                        return item;
                    }
                }
            }
            return all[0];
        }

        public BackgroundItem ImportCustomBackground(string sourceFilePath)
        {
            if (string.IsNullOrEmpty(sourceFilePath) || !File.Exists(sourceFilePath))
            {
                throw new FileNotFoundException("Background image file not found.", sourceFilePath);
            }

            string ext = Path.GetExtension(sourceFilePath);
            if (!SupportedExtensions.Contains(ext))
            {
                throw new InvalidOperationException("Unsupported image format. Please select a JPG, PNG, WebP, or BMP image.");
            }

            Directory.CreateDirectory(_customDir);
            string baseName = Path.GetFileNameWithoutExtension(sourceFilePath);
            foreach (char c in Path.GetInvalidFileNameChars())
            {
                baseName = baseName.Replace(c, '_');
            }
            if (string.IsNullOrEmpty(baseName)) baseName = "custom_pond";

            string destName = baseName + ext;
            string destPath = Path.Combine(_customDir, destName);
            int counter = 1;
            while (File.Exists(destPath))
            {
                destName = string.Format("{0}_{1}{2}", baseName, counter, ext);
                destPath = Path.Combine(_customDir, destName);
                counter++;
            }

            File.Copy(sourceFilePath, destPath, false);
            return ResolveBackground("custom/" + destName);
        }

        public bool DeleteCustomBackground(string id)
        {
            if (string.IsNullOrEmpty(id) || !id.StartsWith("custom/", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            string fileName = id.Substring("custom/".Length);
            string fullPath = Path.Combine(_customDir, Path.GetFileName(fileName));
            if (File.Exists(fullPath))
            {
                File.Delete(fullPath);
                return true;
            }
            return false;
        }
    }
}
