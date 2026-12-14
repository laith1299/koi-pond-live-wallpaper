using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

namespace KoiPondWallpaper.UI
{
    public static class IconGenerator
    {
        public static Bitmap RenderKoiIconBitmap(int size)
        {
            var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(Color.Transparent);

                float pad = size * 0.06f;
                float d = size - pad * 2f;

                // Deep emerald pond disc
                using (var path = new GraphicsPath())
                {
                    path.AddEllipse(pad, pad, d, d);
                    using (var pgb = new PathGradientBrush(path))
                    {
                        pgb.CenterColor = Color.FromArgb(255, 16, 78, 86);
                        pgb.SurroundColors = new Color[] { Color.FromArgb(255, 5, 25, 30) };
                        g.FillPath(pgb, path);
                    }
                    using (var rimPen = new Pen(Color.FromArgb(220, 45, 212, 191), Math.Max(1.2f, size * 0.045f)))
                    {
                        g.DrawEllipse(rimPen, pad, pad, d, d);
                    }
                }

                // Stylized curved Koi silhouette inside the pond disc
                g.TranslateTransform(size * 0.5f, size * 0.5f);
                g.RotateTransform(-32f);
                float s = size / 64f;

                // Tail fin
                using (var tailBrush = new SolidBrush(Color.FromArgb(225, 255, 232, 204)))
                {
                    var tailPts = new PointF[]
                    {
                        new PointF(-12f * s, 1f * s),
                        new PointF(-24f * s, -7f * s),
                        new PointF(-19f * s, 1f * s),
                        new PointF(-24f * s, 9f * s)
                    };
                    g.FillPolygon(tailBrush, tailPts);
                }

                // Koi body (porcelain white base)
                using (var bodyPath = new GraphicsPath())
                {
                    bodyPath.AddCurve(new PointF[]
                    {
                        new PointF(18f * s, 0f),
                        new PointF(8f * s, -7.2f * s),
                        new PointF(-6f * s, -5.0f * s),
                        new PointF(-15f * s, 0f),
                        new PointF(-6f * s, 5.2f * s),
                        new PointF(8f * s, 7.2f * s)
                    }, 0.55f);
                    bodyPath.CloseFigure();

                    using (var whiteBrush = new SolidBrush(Color.FromArgb(255, 248, 246, 240)))
                    {
                        g.FillPath(whiteBrush, bodyPath);
                    }

                    // Vermilion-orange Kohaku markings clipped inside body
                    g.SetClip(bodyPath);
                    using (var orangeBrush = new SolidBrush(Color.FromArgb(255, 240, 82, 22)))
                    {
                        g.FillEllipse(orangeBrush, 3f * s, -7f * s, 14f * s, 12f * s);
                        g.FillEllipse(orangeBrush, -11f * s, -5f * s, 10f * s, 9f * s);
                    }
                    g.ResetClip();
                }

                // Subtle eye dot
                using (var eyeBrush = new SolidBrush(Color.FromArgb(255, 20, 22, 26)))
                {
                    float rEye = Math.Max(1.0f, 1.5f * s);
                    g.FillEllipse(eyeBrush, 12f * s, -4.5f * s, rEye * 2, rEye * 2);
                    g.FillEllipse(eyeBrush, 12f * s, 2.0f * s, rEye * 2, rEye * 2);
                }
            }
            return bmp;
        }

        public static Icon CreateTrayIcon()
        {
            using (Bitmap bmp = RenderKoiIconBitmap(32))
            {
                IntPtr hIcon = bmp.GetHicon();
                return Icon.FromHandle(hIcon);
            }
        }

        public static void SaveMultiSizeIco(string outputPath)
        {
            int[] sizes = new int[] { 16, 32, 48, 256 };
            byte[][] pngChunks = new byte[sizes.Length][];

            for (int i = 0; i < sizes.Length; i++)
            {
                using (Bitmap bmp = RenderKoiIconBitmap(sizes[i]))
                using (var ms = new MemoryStream())
                {
                    bmp.Save(ms, ImageFormat.Png);
                    pngChunks[i] = ms.ToArray();
                }
            }

            Directory.CreateDirectory(Path.GetDirectoryName(outputPath));
            using (var fs = new FileStream(outputPath, FileMode.Create, FileAccess.Write))
            using (var bw = new BinaryWriter(fs))
            {
                // ICONDIR header
                bw.Write((ushort)0);
                bw.Write((ushort)1);
                bw.Write((ushort)sizes.Length);

                int dataOffset = 6 + (16 * sizes.Length);
                for (int i = 0; i < sizes.Length; i++)
                {
                    int sz = sizes[i];
                    bw.Write((byte)(sz >= 256 ? 0 : sz));
                    bw.Write((byte)(sz >= 256 ? 0 : sz));
                    bw.Write((byte)0);
                    bw.Write((byte)0);
                    bw.Write((ushort)1);
                    bw.Write((ushort)32);
                    bw.Write((uint)pngChunks[i].Length);
                    bw.Write((uint)dataOffset);
                    dataOffset += pngChunks[i].Length;
                }

                for (int i = 0; i < sizes.Length; i++)
                {
                    bw.Write(pngChunks[i]);
                }
            }
        }
    }
}
