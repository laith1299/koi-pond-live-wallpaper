using System;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using KoiPondWallpaper.Desktop;
using KoiPondWallpaper.UI;

namespace KoiPondWallpaper
{
    internal static class Program
    {
        private const string MutexName = "KoiPondLiveWallpaper_SingleInstance_Mutex";
        private const string PipeName = "KoiPondLiveWallpaper_IpcPipe";
        private static IntPtr _jobHandle = IntPtr.Zero;

        [STAThread]
        static void Main(string[] args)
        {
            if (args != null && args.Length >= 2 && args[0] == "--gen-icon")
            {
                IconGenerator.SaveMultiSizeIco(args[1]);
                return;
            }

            EnableDpiAwareness();
            AttachJobObject();

            bool createdNew;
            using (var mutex = new Mutex(true, MutexName, out createdNew))
            {
                if (!createdNew)
                {
                    ForwardCommandToExistingInstance(args);
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                bool startMinimized = false;
                if (args != null)
                {
                    foreach (string a in args)
                    {
                        if (string.Equals(a, "--autostart", StringComparison.OrdinalIgnoreCase))
                        {
                            startMinimized = true;
                        }
                    }
                }

                string exePath = Application.ExecutablePath;
                string appBaseDir = Path.GetDirectoryName(exePath);

                using (var ctx = new KoiApplicationContext(appBaseDir, exePath, startMinimized))
                {
                    Application.Run(ctx);
                }
            }
        }

        private static void EnableDpiAwareness()
        {
            try
            {
                if (!NativeMethods.SetProcessDpiAwarenessContext(NativeMethods.DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2))
                {
                    NativeMethods.SetProcessDPIAware();
                }
            }
            catch
            {
                try { NativeMethods.SetProcessDPIAware(); } catch { }
            }
        }

        private static void AttachJobObject()
        {
            try
            {
                _jobHandle = NativeMethods.CreateJobObject(IntPtr.Zero, null);
                if (_jobHandle == IntPtr.Zero) return;

                var info = new NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
                info.BasicLimitInformation.LimitFlags = NativeMethods.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

                int size = Marshal.SizeOf(typeof(NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
                IntPtr ptr = Marshal.AllocHGlobal(size);
                try
                {
                    Marshal.StructureToPtr(info, ptr, false);
                    if (NativeMethods.SetInformationJobObject(_jobHandle, NativeMethods.JobObjectExtendedLimitInformation, ptr, (uint)size))
                    {
                        NativeMethods.AssignProcessToJobObject(_jobHandle, System.Diagnostics.Process.GetCurrentProcess().Handle);
                    }
                }
                finally
                {
                    Marshal.FreeHGlobal(ptr);
                }
            }
            catch { }
        }

        private static void ForwardCommandToExistingInstance(string[] args)
        {
            string payload = (args != null && args.Length > 0) ? string.Join("\n", args) : "--open-settings";
            try
            {
                using (var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out))
                {
                    client.Connect(1500);
                    byte[] bytes = Encoding.UTF8.GetBytes(payload);
                    client.Write(bytes, 0, bytes.Length);
                    client.Flush();
                }
            }
            catch { }
        }

        private class KoiApplicationContext : ApplicationContext
        {
            private readonly WallpaperController _controller;
            private readonly CancellationTokenSource _pipeCts;
            private readonly SynchronizationContext _uiSync;

            public KoiApplicationContext(string appBaseDir, string exePath, bool startMinimized)
            {
                _uiSync = new WindowsFormsSynchronizationContext();
                SynchronizationContext.SetSynchronizationContext(_uiSync);

                _controller = new WallpaperController(appBaseDir, exePath);
                _pipeCts = new CancellationTokenSource();

                StartPipeServer(_pipeCts.Token);
                BootController(startMinimized);
            }

            private async void BootController(bool startMinimized)
            {
                try
                {
                    await _controller.InitializeAsync(startMinimized);
                }
                catch (Exception ex)
                {
                    MessageBox.Show(
                        "Failed to initialize Koi Pond Live Wallpaper:\n\n" + ex.Message,
                        "Koi Pond Live Wallpaper",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    ExitThread();
                }
            }

            private void StartPipeServer(CancellationToken token)
            {
                Task.Run(() =>
                {
                    while (!token.IsCancellationRequested)
                    {
                        try
                        {
                            using (var server = new NamedPipeServerStream(PipeName, PipeDirection.In, 2, PipeTransmissionMode.Byte, PipeOptions.Asynchronous))
                            {
                                var waitTask = Task.Factory.FromAsync(server.BeginWaitForConnection, server.EndWaitForConnection, null);
                                waitTask.Wait(token);

                                using (var reader = new StreamReader(server, Encoding.UTF8))
                                {
                                    string body = reader.ReadToEnd();
                                    string[] cmdArgs = string.IsNullOrEmpty(body)
                                        ? new string[0]
                                        : body.Split(new char[] { '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries);

                                    _uiSync.Post((state) => _controller.HandleExternalCommand(cmdArgs), null);
                                }
                            }
                        }
                        catch (OperationCanceledException)
                        {
                            break;
                        }
                        catch
                        {
                            Thread.Sleep(150);
                        }
                    }
                }, token);
            }

            protected override void Dispose(bool disposing)
            {
                if (disposing)
                {
                    try { _pipeCts.Cancel(); } catch { }
                    _controller.Dispose();
                }
                base.Dispose(disposing);
            }
        }
    }
}
