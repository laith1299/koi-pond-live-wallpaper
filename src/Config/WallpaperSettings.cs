using System;

namespace KoiPondWallpaper.Config
{
    public class WallpaperSettings
    {
        public bool wallpaperActive { get; set; }
        public bool isPaused { get; set; }
        public bool mouseInteractionEnabled { get; set; }
        public string selectedBackground { get; set; }
        public int fishCount { get; set; }
        public double swimSpeed { get; set; }
        public int interactionRadius { get; set; }
        public double interactionSensitivity { get; set; }
        public double rippleIntensity { get; set; }
        public string qualityMode { get; set; }
        public bool startWithWindows { get; set; }
        public bool minimizeToTray { get; set; }
        public bool autoPauseOnFullscreen { get; set; }

        public WallpaperSettings()
        {
            wallpaperActive = true;
            isPaused = false;
            mouseInteractionEnabled = true;
            selectedBackground = "obsidian_emerald_depths.jpg";
            fishCount = 18;
            swimSpeed = 1.0;
            interactionRadius = 190;
            interactionSensitivity = 1.0;
            rippleIntensity = 1.0;
            qualityMode = "Balanced";
            startWithWindows = false;
            minimizeToTray = true;
            autoPauseOnFullscreen = true;
        }

        public WallpaperSettings Clone()
        {
            var copy = new WallpaperSettings();
            copy.wallpaperActive = this.wallpaperActive;
            copy.isPaused = this.isPaused;
            copy.mouseInteractionEnabled = this.mouseInteractionEnabled;
            copy.selectedBackground = this.selectedBackground;
            copy.fishCount = this.fishCount;
            copy.swimSpeed = this.swimSpeed;
            copy.interactionRadius = this.interactionRadius;
            copy.interactionSensitivity = this.interactionSensitivity;
            copy.rippleIntensity = this.rippleIntensity;
            copy.qualityMode = this.qualityMode;
            copy.startWithWindows = this.startWithWindows;
            copy.minimizeToTray = this.minimizeToTray;
            copy.autoPauseOnFullscreen = this.autoPauseOnFullscreen;
            return copy;
        }

        public void ClampAndNormalize()
        {
            if (string.IsNullOrEmpty(selectedBackground))
            {
                selectedBackground = "obsidian_emerald_depths.jpg";
            }
            if (fishCount < 5) fishCount = 5;
            if (fishCount > 45) fishCount = 45;

            if (swimSpeed < 0.4) swimSpeed = 0.4;
            if (swimSpeed > 2.2) swimSpeed = 2.2;

            if (interactionRadius < 80) interactionRadius = 80;
            if (interactionRadius > 400) interactionRadius = 400;

            if (interactionSensitivity < 0.3) interactionSensitivity = 0.3;
            if (interactionSensitivity > 2.0) interactionSensitivity = 2.0;

            if (rippleIntensity < 0.2) rippleIntensity = 0.2;
            if (rippleIntensity > 1.6) rippleIntensity = 1.6;

            if (qualityMode != "Low" && qualityMode != "Balanced" && qualityMode != "High")
            {
                qualityMode = "Balanced";
            }
        }
    }
}
