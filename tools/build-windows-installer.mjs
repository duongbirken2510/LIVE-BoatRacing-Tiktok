/**
 * Trình đóng gói Bộ cài đặt Windows (.EXE) + System Tray Guardian v2 + Gói Hot-Patch OTA (.ZIP)
 * Dự án: LIVE-BOAT RACING TIKTOK (v2.1.0 — FREE 100% Community Edition)
 * Phát triển bởi Duong Birken (https://duongbirken.deta.vn)
 *
 * Xuất bản:
 *  1) Release_Windows/LIVE-BoatRacing-Tiktok-v2.1.0-Setup.exe (1-Click GUI & /SILENT OTA Installer)
 *  2) LIVE-BoatRacing-Tiktok.exe (System Tray Guardian v2 + Port Guard :3010 + App-Mode Window)
 *  3) Release_Windows/live-boat-racing-patch-v2.1.0.zip (+ SHA-256)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generate3dAppIcons } from './generate-3d-icon.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
const APP_VERSION = pkg.version || '2.2.0';

const BUILD_TMP = path.join(ROOT_DIR, 'dist_installer_tmp');
const STAGE_DIR = path.join(BUILD_TMP, 'LIVE-BoatRacing-Tiktok');
const PATCH_STAGE_DIR = path.join(BUILD_TMP, 'patch_stage');
const RELEASE_DIR = path.join(ROOT_DIR, 'Release_Windows');
const SETUP_EXE_PATH = path.join(RELEASE_DIR, `LIVE-BoatRacing-Tiktok-v${APP_VERSION}-Setup.exe`);
const PATCH_ZIP_PATH = path.join(RELEASE_DIR, `live-boat-racing-patch-v${APP_VERSION}.zip`);
const PATCH_SHA_PATH = path.join(RELEASE_DIR, 'patch-sha256.txt');
const ROOT_LAUNCHER_EXE = path.join(ROOT_DIR, 'LIVE-BoatRacing-Tiktok.exe');

function findCscExe() {
  const candidates = [
    'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
    'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Không tìm thấy trình biên dịch C# (csc.exe) của Windows .NET Framework.');
}

function copyRecursiveSync(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const child of fs.readdirSync(src)) {
      copyRecursiveSync(path.join(src, child), path.join(dest, child));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

/**
 * Biên dịch Launcher System Tray Guardian v2: LIVE-BoatRacing-Tiktok.exe
 * - Chặn đa tiến trình bằng Mutex("Local\\LiveBoatRacingTrayGuardian_3010")
 * - Port Guard khi khởi chạy mới (createdNew == true): dọn sạch tiến trình mồ côi giữ cổng 3010
 * - Thu gọn xuống khay hệ thống Windows (NotifyIcon) với menu Chuột Trái + Chuột Phải
 * - Nhận diện đóng cửa sổ Admin qua /api/system/tray-ping để bật BalloonTip hướng dẫn 1 lần
 */
function compileAppLauncherExe(cscPath, iconPath, outputExePath) {
  const csSource = `
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

public class TrayGuardianContext : ApplicationContext
{
    private const int PORT = 3010;
    private readonly string _appDir;
    private NotifyIcon _trayIcon;
    private System.Windows.Forms.Timer _pollTimer;
    private Process _serverProc;
    private int _lastCloseSeq = -1;
    private bool _balloonShownForClose = false;
    private bool _exiting = false;

    public TrayGuardianContext(string appDir, bool forcePortGuard)
    {
        _appDir = appDir;
        EnsureServerRunning(_appDir, forcePortGuard);
        SetupTrayIcon();
        OpenAppWindow("http://localhost:" + PORT);

        _pollTimer = new System.Windows.Forms.Timer();
        _pollTimer.Interval = 1800;
        _pollTimer.Tick += PollTrayPing;
        _pollTimer.Start();
    }

    public static bool IsPortListening(int port)
    {
        try
        {
            using (TcpClient client = new TcpClient())
            {
                var result = client.BeginConnect("127.0.0.1", port, null, null);
                bool success = result.AsyncWaitHandle.WaitOne(TimeSpan.FromMilliseconds(320));
                if (!success) return false;
                client.EndConnect(result);
                return true;
            }
        }
        catch
        {
            return false;
        }
    }

    public static void KillPortHolder(int port)
    {
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo
            {
                FileName = "cmd.exe",
                Arguments = "/c for /f \\"tokens=5\\" %p in ('netstat -ano ^| findstr \\":" + port + " \\" ^| findstr \\"LISTENING\\"') do @if not \\"%p\\"==\\"0\\" taskkill /F /PID %p",
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            using (Process p = Process.Start(psi))
            {
                if (p != null) p.WaitForExit(2500);
            }
        }
        catch { }
    }

    private static string ResolveNodeExe(string appDir)
    {
        string bundledNode = Path.Combine(appDir, "runtime", "node.exe");
        if (File.Exists(bundledNode)) return bundledNode;
        string progNode = @"C:\\Program Files\\nodejs\\node.exe";
        if (File.Exists(progNode)) return progNode;
        return "node";
    }

    public static void OpenAppWindow(string url)
    {
        string[] browserPaths = new string[]
        {
            @"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
            @"C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
            @"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            @"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
        };

        foreach (string bp in browserPaths)
        {
            if (File.Exists(bp))
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = bp,
                        Arguments = "--app=\\"" + url + "\\" --start-maximized",
                        UseShellExecute = true
                    });
                    return;
                }
                catch { }
            }
        }

        try
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = url,
                UseShellExecute = true
            });
        }
        catch { }
    }

    private void EnsureServerRunning(string appDir, bool killExistingOnPort)
    {
        if (killExistingOnPort && IsPortListening(PORT))
        {
            KillPortHolder(PORT);
            Thread.Sleep(350);
        }

        if (IsPortListening(PORT)) return;

        string serverCjs = Path.Combine(appDir, "server.cjs");
        string serverTs = Path.Combine(appDir, "server.ts");
        string tsxCli = Path.Combine(appDir, "node_modules", "tsx", "dist", "cli.mjs");

        string launchArgs = "";
        if (File.Exists(serverCjs))
        {
            launchArgs = "\\"server.cjs\\"";
        }
        else if (File.Exists(serverTs) && File.Exists(tsxCli))
        {
            launchArgs = "\\"" + tsxCli + "\\" \\"server.ts\\"";
        }
        else
        {
            MessageBox.Show("Không tìm thấy file máy chủ (server.cjs hoặc server.ts) tại: " + appDir, "LIVE-BOAT RACING TIKTOK", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        string nodeExe = ResolveNodeExe(appDir);
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = launchArgs,
                WorkingDirectory = appDir,
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            psi.EnvironmentVariables["NODE_ENV"] = File.Exists(serverCjs) ? "production" : "development";
            psi.EnvironmentVariables["LIVE_MODE"] = "1";
            psi.EnvironmentVariables["PORT"] = PORT.ToString();
            _serverProc = Process.Start(psi);
        }
        catch (Exception ex)
        {
            MessageBox.Show("Không thể khởi động Node Runtime: " + ex.Message, "LIVE-BOAT RACING TIKTOK", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }

        for (int i = 0; i < 32; i++)
        {
            if (IsPortListening(PORT)) break;
            Thread.Sleep(250);
        }
    }

    private void SetupTrayIcon()
    {
        Icon appIcon = SystemIcons.Application;
        try
        {
            string icoFile = Path.Combine(_appDir, "public", "assets", "app-icon.ico");
            if (File.Exists(icoFile)) appIcon = new Icon(icoFile);
            else appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        }
        catch { }

        ContextMenuStrip menu = new ContextMenuStrip();
        ToolStripMenuItem itemOpen = new ToolStripMenuItem("🎮 Mở Bảng Điều Khiển (localhost:3010)");
        itemOpen.Font = new Font(menu.Font, FontStyle.Bold);
        itemOpen.Click += (s, e) => OpenAppWindow("http://localhost:" + PORT);
        menu.Items.Add(itemOpen);

        ToolStripMenuItem itemCopyStage = new ToolStripMenuItem("📋 Chép Link OBS Stage 9:16 (lvh.me:3010)");
        itemCopyStage.Click += (s, e) =>
        {
            try
            {
                Clipboard.SetText("http://lvh.me:" + PORT + "/?view=stage");
                _trayIcon.ShowBalloonTip(2500, "Đã sao chép Link Stage 9:16", "Dán vào Browser Source của OBS hoặc TikTok LIVE Studio (1080 x 1920).", ToolTipIcon.Info);
            }
            catch { }
        };
        menu.Items.Add(itemCopyStage);

        ToolStripMenuItem itemRestart = new ToolStripMenuItem("🔄 Khởi động lại Máy chủ Đua Ghe");
        itemRestart.Click += (s, e) =>
        {
            EnsureServerRunning(_appDir, true);
            OpenAppWindow("http://localhost:" + PORT);
        };
        menu.Items.Add(itemRestart);

        menu.Items.Add(new ToolStripSeparator());

        ToolStripMenuItem itemExit = new ToolStripMenuItem("⏻ Thoát hoàn toàn (Đóng Server & Khay hệ thống)");
        itemExit.Click += (s, e) => ExitCompletely();
        menu.Items.Add(itemExit);

        _trayIcon = new NotifyIcon
        {
            Icon = appIcon,
            Text = "LIVE-BOAT RACING TIKTOK v${APP_VERSION} (Cổng 3010)",
            ContextMenuStrip = menu,
            Visible = true
        };

        _trayIcon.DoubleClick += (s, e) => OpenAppWindow("http://localhost:" + PORT);
        _trayIcon.MouseUp += (s, e) =>
        {
            if (e.Button == MouseButtons.Left)
            {
                try
                {
                    MethodInfo mi = typeof(NotifyIcon).GetMethod("ShowContextMenu", BindingFlags.Instance | BindingFlags.NonPublic);
                    if (mi != null) mi.Invoke(_trayIcon, null);
                    else OpenAppWindow("http://localhost:" + PORT);
                }
                catch
                {
                    OpenAppWindow("http://localhost:" + PORT);
                }
            }
        };
    }

    private void PollTrayPing(object sender, EventArgs e)
    {
        if (_exiting) return;
        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + PORT + "/api/system/tray-ping");
            req.Timeout = 900;
            req.ReadWriteTimeout = 900;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (StreamReader sr = new StreamReader(resp.GetResponseStream()))
            {
                string json = sr.ReadToEnd();
                Match mClose = Regex.Match(json, @"""closeSeq""\\s*:\\s*(\\d+)");
                Match mAdmin = Regex.Match(json, @"""adminCount""\\s*:\\s*(\\d+)");
                int closeSeq = mClose.Success ? int.Parse(mClose.Groups[1].Value) : 0;
                int adminCount = mAdmin.Success ? int.Parse(mAdmin.Groups[1].Value) : 0;

                if (_lastCloseSeq < 0)
                {
                    _lastCloseSeq = closeSeq;
                }
                else if (closeSeq > _lastCloseSeq)
                {
                    _lastCloseSeq = closeSeq;
                    if (adminCount == 0 && !_balloonShownForClose)
                    {
                        _balloonShownForClose = true;
                        _trayIcon.ShowBalloonTip(
                            3500,
                            "🐉 Đua Ghe vẫn đang chạy ngầm cho OBS!",
                            "Sân khấu 9:16 vẫn tiếp tục phát sóng. Nhấp biểu tượng khay hệ thống này để mở lại Bảng điều khiển hoặc Thoát hẳn.",
                            ToolTipIcon.Info
                        );
                    }
                }
                if (adminCount > 0) _balloonShownForClose = false;
            }
        }
        catch
        {
            // Nếu người dùng bấm "Tắt Server" trên Web UI thì tự thoát luôn biểu tượng khay hệ thống
            if (_serverProc != null)
            {
                try
                {
                    if (_serverProc.HasExited && !IsPortListening(PORT))
                    {
                        ExitCompletely();
                    }
                }
                catch { }
            }
        }
    }

    private void ExitCompletely()
    {
        if (_exiting) return;
        _exiting = true;
        try { if (_pollTimer != null) _pollTimer.Stop(); } catch { }
        try { if (_trayIcon != null) { _trayIcon.Visible = false; _trayIcon.Dispose(); } } catch { }

        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + PORT + "/api/shutdown");
            req.Method = "POST";
            req.Timeout = 800;
            using (req.GetResponse()) { }
        }
        catch { }

        try
        {
            if (_serverProc != null && !_serverProc.HasExited)
            {
                _serverProc.Kill();
            }
        }
        catch { }

        KillPortHolder(PORT);
        Application.Exit();
    }
}

class AppLauncher
{
    [STAThread]
    static void Main()
    {
        bool createdNew = false;
        using (Mutex mutex = new Mutex(true, "Local\\\\LiveBoatRacingTrayGuardian_3010", out createdNew))
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory;
            if (!createdNew)
            {
                if (TrayGuardianContext.IsPortListening(3010))
                {
                    TrayGuardianContext.OpenAppWindow("http://localhost:3010");
                    return;
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new TrayGuardianContext(appDir, createdNew));
        }
    }
}
`;
  const tempCs = path.join(BUILD_TMP, '_TempLauncher.cs');
  fs.writeFileSync(tempCs, csSource, 'utf8');
  const cscArgs = [
    '/target:winexe',
    '/optimize+',
    `/out:${outputExePath}`,
    '/r:System.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
  ];
  if (fs.existsSync(iconPath)) {
    cscArgs.push(`/win32icon:${iconPath}`);
  }
  cscArgs.push(tempCs);
  execFileSync(cscPath, cscArgs);
  fs.unlinkSync(tempCs);
}

/**
 * Biên dịch Setup Stub (WinForms Self-Extracting Installer hỗ trợ cả GUI & /SILENT OTA)
 */
function compileSetupStubExe(cscPath, iconPath, outputStubPath) {
  const csSource = `
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

public class SubStream : Stream
{
    private readonly Stream _baseStream;
    private readonly long _baseOffset;
    private readonly long _length;
    private long _position;

    public SubStream(Stream baseStream, long baseOffset, long length)
    {
        _baseStream = baseStream;
        _baseOffset = baseOffset;
        _length = length;
        _position = 0;
        _baseStream.Seek(_baseOffset, SeekOrigin.Begin);
    }

    public override bool CanRead { get { return true; } }
    public override bool CanSeek { get { return true; } }
    public override bool CanWrite { get { return false; } }
    public override long Length { get { return _length; } }

    public override long Position
    {
        get { return _position; }
        set { Seek(value, SeekOrigin.Begin); }
    }

    public override void Flush() { }

    public override int Read(byte[] buffer, int offset, int count)
    {
        long remaining = _length - _position;
        if (remaining <= 0) return 0;
        if (count > remaining) count = (int)remaining;
        _baseStream.Seek(_baseOffset + _position, SeekOrigin.Begin);
        int read = _baseStream.Read(buffer, offset, count);
        _position += read;
        return read;
    }

    public override long Seek(long offset, SeekOrigin origin)
    {
        long newPos = _position;
        if (origin == SeekOrigin.Begin) newPos = offset;
        else if (origin == SeekOrigin.Current) newPos = _position + offset;
        else if (origin == SeekOrigin.End) newPos = _length + offset;

        if (newPos < 0) newPos = 0;
        if (newPos > _length) newPos = _length;
        _position = newPos;
        _baseStream.Seek(_baseOffset + _position, SeekOrigin.Begin);
        return _position;
    }

    public override void SetLength(long value) { throw new NotSupportedException(); }
    public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
}

public static class InstallerEngine
{
    public static string DefaultInstallDir()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "LIVE-BoatRacing-Tiktok");
    }

    public static void CreateShortcut(string shortcutPath, string targetExe, string workingDir, string description)
    {
        try
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(shellType);
            object shortcut = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { shortcutPath });
            Type scType = shortcut.GetType();
            scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { targetExe });
            scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { workingDir });
            scType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut, new object[] { description });
            string customIco = Path.Combine(workingDir, "public", "assets", "app-icon.ico");
            string iconLoc = File.Exists(customIco) ? customIco : (targetExe + ",0");
            scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { iconLoc });
            scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
        }
        catch { }
    }

    public static void StopRunningAppProcesses(string targetDir)
    {
        try
        {
            foreach (Process p in Process.GetProcessesByName("LIVE-BoatRacing-Tiktok"))
            {
                try { p.Kill(); p.WaitForExit(1500); } catch { }
            }
        }
        catch { }

        string normTarget = "";
        try { normTarget = Path.GetFullPath(targetDir).ToLowerInvariant(); } catch { normTarget = targetDir.ToLowerInvariant(); }

        try
        {
            foreach (Process p in Process.GetProcessesByName("node"))
            {
                bool shouldKill = false;
                try
                {
                    string exePath = p.MainModule.FileName.ToLowerInvariant();
                    if (!string.IsNullOrEmpty(normTarget) && exePath.StartsWith(normTarget))
                    {
                        shouldKill = true;
                    }
                }
                catch { }

                if (shouldKill)
                {
                    try { p.Kill(); p.WaitForExit(1500); } catch { }
                }
            }
        }
        catch { }

        try
        {
            ProcessStartInfo psi = new ProcessStartInfo
            {
                FileName = "cmd.exe",
                Arguments = "/c for /f \\"tokens=5\\" %p in ('netstat -ano ^| findstr \\":3010 \\" ^| findstr \\"LISTENING\\"') do @if not \\"%p\\"==\\"0\\" taskkill /F /PID %p",
                CreateNoWindow = true,
                UseShellExecute = false,
                WindowStyle = ProcessWindowStyle.Hidden
            };
            using (Process kp = Process.Start(psi))
            {
                if (kp != null) kp.WaitForExit(2000);
            }
        }
        catch { }

        Thread.Sleep(400);
    }

    public static void ExtractAndInstall(string targetDir, bool createShortcut, bool launchAfter, Action<string, int> onProgress)
    {
        if (onProgress != null) onProgress("Đang kiểm tra và đóng tiến trình cũ (nếu có)...", 3);
        StopRunningAppProcesses(targetDir);

        string selfExe = Application.ExecutablePath;
        using (FileStream fs = new FileStream(selfExe, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            if (fs.Length < 24)
                throw new Exception("File cài đặt không hợp lệ.");

            fs.Seek(fs.Length - 24, SeekOrigin.Begin);
            byte[] footer = new byte[24];
            fs.Read(footer, 0, 24);

            long zipOffset = BitConverter.ToInt64(footer, 0);
            long zipLength = BitConverter.ToInt64(footer, 8);
            string magic = Encoding.ASCII.GetString(footer, 16, 8);

            if (magic != "LBRTSFX1" || zipOffset <= 0 || zipLength <= 0)
                throw new Exception("Không tìm thấy gói dữ liệu nén bên trong bộ cài đặt (Magic mismatch).");

            Directory.CreateDirectory(targetDir);

            using (SubStream sub = new SubStream(fs, zipOffset, zipLength))
            using (ZipArchive archive = new ZipArchive(sub, ZipArchiveMode.Read))
            {
                int total = archive.Entries.Count;
                int current = 0;

                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    current++;
                    int pct = (int)((current * 94L) / Math.Max(1, total));
                    if (onProgress != null && (current % 5 == 0 || current == total))
                    {
                        onProgress(string.Format("Đang cài đặt ({0}/{1}): {2}", current, total, entry.Name), pct);
                    }

                    string fullPath = Path.Combine(targetDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar));
                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(fullPath);
                        continue;
                    }

                    string parentDir = Path.GetDirectoryName(fullPath);
                    if (!string.IsNullOrEmpty(parentDir))
                    {
                        Directory.CreateDirectory(parentDir);
                    }

                    try
                    {
                        using (Stream inStream = entry.Open())
                        using (FileStream outStream = new FileStream(fullPath, FileMode.Create, FileAccess.Write, FileShare.ReadWrite))
                        {
                            inStream.CopyTo(outStream);
                        }
                    }
                    catch (Exception)
                    {
                        bool written = false;
                        try
                        {
                            if (File.Exists(fullPath))
                            {
                                string backupLocked = fullPath + ".old_" + Environment.TickCount;
                                try { if (File.Exists(backupLocked)) File.Delete(backupLocked); } catch { }
                                File.Move(fullPath, backupLocked);
                            }
                            using (Stream inStream = entry.Open())
                            using (FileStream outStream = new FileStream(fullPath, FileMode.Create, FileAccess.Write, FileShare.ReadWrite))
                            {
                                inStream.CopyTo(outStream);
                            }
                            written = true;
                        }
                        catch { }

                        if (!written && !File.Exists(fullPath))
                        {
                            throw;
                        }
                    }
                }
            }
        }

        string launcherExe = Path.Combine(targetDir, "LIVE-BoatRacing-Tiktok.exe");

        if (createShortcut && File.Exists(launcherExe))
        {
            if (onProgress != null) onProgress("Đang tạo biểu tượng ngoài màn hình Desktop...", 97);
            string desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            CreateShortcut(
                Path.Combine(desktopDir, "LIVE-BoatRacing-Tiktok.lnk"),
                launcherExe,
                targetDir,
                "LIVE-BOAT RACING TIKTOK v${APP_VERSION} — Game Đua Ghe 34 Tỉnh"
            );

            string startMenuDir = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
            CreateShortcut(
                Path.Combine(startMenuDir, "LIVE-BoatRacing-Tiktok.lnk"),
                launcherExe,
                targetDir,
                "LIVE-BOAT RACING TIKTOK v${APP_VERSION} — Game Đua Ghe 34 Tỉnh"
            );
        }

        if (onProgress != null) onProgress("✅ Cài đặt hoàn tất 100%! Đang mở LIVE-BOAT RACING TIKTOK...", 100);

        if (launchAfter && File.Exists(launcherExe))
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = launcherExe,
                WorkingDirectory = targetDir,
                UseShellExecute = true
            });
        }
    }
}

public class SetupForm : Form
{
    private Label lblTitle;
    private Label lblSub;
    private Label lblStatus;
    private ProgressBar progressBar;
    private Button btnInstall;
    private Button btnClose;
    private TextBox txtInstallPath;
    private CheckBox chkDesktopShortcut;
    private CheckBox chkLaunchNow;

    public SetupForm()
    {
        this.Text = "Cài Đặt LIVE-BOAT RACING TIKTOK v${APP_VERSION} — Duong Birken";
        try { this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        this.Size = new Size(585, 410);
        this.FormBorderStyle = FormBorderStyle.FixedDialog;
        this.MaximizeBox = false;
        this.StartPosition = FormStartPosition.CenterScreen;
        this.BackColor = Color.FromArgb(7, 26, 34);
        this.ForeColor = Color.White;
        this.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

        lblTitle = new Label();
        lblTitle.Text = "🐉 LIVE-BOAT RACING TIKTOK v${APP_VERSION} (FREE)";
        lblTitle.Font = new Font("Segoe UI", 15.5f, FontStyle.Bold);
        lblTitle.ForeColor = Color.FromArgb(251, 191, 36);
        lblTitle.Location = new Point(28, 22);
        lblTitle.Size = new Size(525, 34);
        this.Controls.Add(lblTitle);

        lblSub = new Label();
        lblSub.Text = "Game Đua Ghe Ngo & Thuyền Rồng 34 Tỉnh • 23 Chặng Sông • Song Ngữ VI/EN\\nWebAudio 24/7 Chống Mất Tiếng • System Tray Guardian v2 • Duong Birken";
        lblSub.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
        lblSub.ForeColor = Color.FromArgb(153, 246, 228);
        lblSub.Location = new Point(30, 60);
        lblSub.Size = new Size(525, 44);
        this.Controls.Add(lblSub);

        Label lblDir = new Label();
        lblDir.Text = "Thư mục cài đặt trên máy tính:";
        lblDir.ForeColor = Color.FromArgb(148, 163, 184);
        lblDir.Location = new Point(30, 116);
        lblDir.Size = new Size(260, 20);
        this.Controls.Add(lblDir);

        txtInstallPath = new TextBox();
        txtInstallPath.Text = InstallerEngine.DefaultInstallDir();
        txtInstallPath.BackColor = Color.FromArgb(15, 39, 51);
        txtInstallPath.ForeColor = Color.White;
        txtInstallPath.BorderStyle = BorderStyle.FixedSingle;
        txtInstallPath.Location = new Point(30, 138);
        txtInstallPath.Size = new Size(510, 26);
        this.Controls.Add(txtInstallPath);

        chkDesktopShortcut = new CheckBox();
        chkDesktopShortcut.Text = "Tạo biểu tượng 'LIVE-BoatRacing-Tiktok' ngoài màn hình Desktop";
        chkDesktopShortcut.Checked = true;
        chkDesktopShortcut.ForeColor = Color.FromArgb(226, 232, 240);
        chkDesktopShortcut.Location = new Point(30, 176);
        chkDesktopShortcut.Size = new Size(510, 24);
        this.Controls.Add(chkDesktopShortcut);

        chkLaunchNow = new CheckBox();
        chkLaunchNow.Text = "Mở ngay Bảng Điều Khiển LIVE-BOAT RACING TIKTOK sau khi cài xong";
        chkLaunchNow.Checked = true;
        chkLaunchNow.ForeColor = Color.FromArgb(226, 232, 240);
        chkLaunchNow.Location = new Point(30, 202);
        chkLaunchNow.Size = new Size(510, 24);
        this.Controls.Add(chkLaunchNow);

        lblStatus = new Label();
        lblStatus.Text = "Sẵn sàng cài đặt (Đã tích hợp sẵn Node.js Runtime — Miễn phí 100%).";
        lblStatus.ForeColor = Color.FromArgb(52, 211, 153);
        lblStatus.Location = new Point(30, 238);
        lblStatus.Size = new Size(510, 22);
        this.Controls.Add(lblStatus);

        progressBar = new ProgressBar();
        progressBar.Location = new Point(30, 264);
        progressBar.Size = new Size(510, 22);
        progressBar.Minimum = 0;
        progressBar.Maximum = 100;
        progressBar.Value = 0;
        this.Controls.Add(progressBar);

        btnInstall = new Button();
        btnInstall.Text = "🚀 CÀI ĐẶT NGAY (1-CLICK INSTALL)";
        btnInstall.Font = new Font("Segoe UI", 10.5f, FontStyle.Bold);
        btnInstall.BackColor = Color.FromArgb(245, 158, 11);
        btnInstall.ForeColor = Color.FromArgb(15, 23, 42);
        btnInstall.FlatStyle = FlatStyle.Flat;
        btnInstall.FlatAppearance.BorderSize = 0;
        btnInstall.Location = new Point(30, 304);
        btnInstall.Size = new Size(380, 42);
        btnInstall.Cursor = Cursors.Hand;
        btnInstall.Click += BtnInstall_Click;
        this.Controls.Add(btnInstall);

        btnClose = new Button();
        btnClose.Text = "Đóng";
        btnClose.BackColor = Color.FromArgb(30, 58, 70);
        btnClose.ForeColor = Color.White;
        btnClose.FlatStyle = FlatStyle.Flat;
        btnClose.FlatAppearance.BorderSize = 0;
        btnClose.Location = new Point(420, 304);
        btnClose.Size = new Size(120, 42);
        btnClose.Cursor = Cursors.Hand;
        btnClose.Click += (s, e) => this.Close();
        this.Controls.Add(btnClose);
    }

    private void UpdateUi(string status, int progress)
    {
        if (this.InvokeRequired)
        {
            this.BeginInvoke(new Action(() => UpdateUi(status, progress)));
            return;
        }
        lblStatus.Text = status;
        if (progress >= 0 && progress <= 100) progressBar.Value = progress;
    }

    private void BtnInstall_Click(object sender, EventArgs e)
    {
        string targetDir = txtInstallPath.Text.Trim();
        if (string.IsNullOrEmpty(targetDir))
        {
            MessageBox.Show("Vui lòng chọn thư mục cài đặt hợp lệ!", "Thông báo", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }

        btnInstall.Enabled = false;
        txtInstallPath.Enabled = false;
        chkDesktopShortcut.Enabled = false;
        chkLaunchNow.Enabled = false;

        bool createShortcut = chkDesktopShortcut.Checked;
        bool launchAfter = chkLaunchNow.Checked;

        Thread worker = new Thread(() =>
        {
            try
            {
                InstallerEngine.ExtractAndInstall(targetDir, createShortcut, launchAfter, UpdateUi);
                this.BeginInvoke(new Action(() =>
                {
                    MessageBox.Show(
                        "🎉 Đã cài đặt thành công LIVE-BOAT RACING TIKTOK v${APP_VERSION}!\\n\\n" +
                        "👉 Biểu tượng 'LIVE-BoatRacing-Tiktok' đã được tạo ngoài màn hình Desktop.\\n" +
                        "👉 Bảng điều khiển đang tự động mở tại http://localhost:3010 (kèm khay hệ thống System Tray)",
                        "Cài Đặt Hoàn Tất",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information
                    );
                    this.Close();
                }));
            }
            catch (Exception ex)
            {
                this.BeginInvoke(new Action(() =>
                {
                    btnInstall.Enabled = true;
                    UpdateUi("❌ Lỗi cài đặt: " + ex.Message, 0);
                    MessageBox.Show("Lỗi trong quá trình cài đặt:\\n" + ex.Message, "Lỗi Cài Đặt", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }));
            }
        });
        worker.IsBackground = true;
        worker.Start();
    }

    [STAThread]
    public static void Main(string[] args)
    {
        bool silent = false;
        if (args != null)
        {
            foreach (string a in args)
            {
                string u = (a ?? "").Trim().ToUpperInvariant();
                if (u == "/SILENT" || u == "/VERYSILENT" || u == "/S" || u == "-S") silent = true;
            }
        }

        if (silent)
        {
            try
            {
                InstallerEngine.ExtractAndInstall(InstallerEngine.DefaultInstallDir(), true, true, null);
            }
            catch { }
            return;
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new SetupForm());
    }
}
`;
  const tempCs = path.join(BUILD_TMP, '_TempSetupStub.cs');
  fs.writeFileSync(tempCs, csSource, 'utf8');
  const cscArgs = [
    '/target:winexe',
    '/optimize+',
    `/out:${outputStubPath}`,
    '/r:System.dll',
    '/r:System.Drawing.dll',
    '/r:System.Windows.Forms.dll',
    '/r:System.IO.Compression.dll',
    '/r:System.IO.Compression.FileSystem.dll',
  ];
  if (fs.existsSync(iconPath)) {
    cscArgs.push(`/win32icon:${iconPath}`);
  }
  cscArgs.push(tempCs);
  execFileSync(cscPath, cscArgs);
  fs.unlinkSync(tempCs);
}

async function main() {
  console.log('======================================================================');
  console.log(`  📦 ĐANG ĐÓNG GÓI WINDOWS (.EXE + OTA .ZIP) — LIVE-BOAT RACING v${APP_VERSION}`);
  console.log('======================================================================');

  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  if (fs.existsSync(BUILD_TMP)) {
    fs.rmSync(BUILD_TMP, { recursive: true, force: true });
  }
  fs.mkdirSync(STAGE_DIR, { recursive: true });
  fs.mkdirSync(PATCH_STAGE_DIR, { recursive: true });

  const cscPath = findCscExe();
  console.log('  [1/8] Đang tạo bộ biểu tượng 3D đa kích thước (app-icon.png & app-icon.ico)...');
  const { outIco: iconPath } = await generate3dAppIcons();

  console.log('  [2/8] Đang biên dịch giao diện Frontend Production (vite build)...');
  execSync('npm run build', { cwd: ROOT_DIR, stdio: 'inherit' });

  console.log('  [3/8] Đang đóng gói máy chủ server.ts -> server.cjs độc lập (esbuild)...');
  const serverCjsPath = path.join(STAGE_DIR, 'server.cjs');
  const esbuildCmd = [
    'npx',
    'esbuild',
    'server.ts',
    '--bundle',
    '--platform=node',
    '--target=node20',
    '--format=cjs',
    '--external:vite',
    '--banner:js="const import_meta_url = require(\'url\').pathToFileURL(__filename).href;"',
    '--define:import.meta.url=import_meta_url',
    `--outfile="${serverCjsPath}"`,
  ].join(' ');
  execSync(esbuildCmd, { cwd: ROOT_DIR, stdio: 'inherit' });

  console.log('  [4/8] Đang sao chép tài nguyên (dist, public, tools, BAT-LIVE, TAT-LIVE)...');
  copyRecursiveSync(path.join(ROOT_DIR, 'dist'), path.join(STAGE_DIR, 'dist'));
  copyRecursiveSync(path.join(ROOT_DIR, 'public'), path.join(STAGE_DIR, 'public'));
  copyRecursiveSync(path.join(ROOT_DIR, 'tools', 'vieneu-worker.py'), path.join(STAGE_DIR, 'tools', 'vieneu-worker.py'));

  for (const f of ['package.json', 'BAT-LIVE.bat', 'TAT-LIVE.bat', 'CAI-GIONG-ADAM.bat', 'README.md', 'HUONG-DAN-SU-DUNG.md']) {
    const src = path.join(ROOT_DIR, f);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(STAGE_DIR, f));
    }
  }

  console.log('  [5/8] Đang nhúng Node.js Runtime độc lập (runtime/node.exe)...');
  const runtimeDir = path.join(STAGE_DIR, 'runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.copyFileSync(process.execPath, path.join(runtimeDir, 'node.exe'));

  console.log('  [6/8] Đang biên dịch System Tray Guardian v2: LIVE-BoatRacing-Tiktok.exe...');
  const stageLauncherExe = path.join(STAGE_DIR, 'LIVE-BoatRacing-Tiktok.exe');
  compileAppLauncherExe(cscPath, iconPath, stageLauncherExe);
  fs.copyFileSync(stageLauncherExe, ROOT_LAUNCHER_EXE);

  console.log(`  [7/8] Đang tạo gói Hot-Patch OTA siêu nhẹ: live-boat-racing-patch-v${APP_VERSION}.zip...`);
  copyRecursiveSync(path.join(STAGE_DIR, 'dist'), path.join(PATCH_STAGE_DIR, 'dist'));
  copyRecursiveSync(path.join(STAGE_DIR, 'public'), path.join(PATCH_STAGE_DIR, 'public'));
  copyRecursiveSync(path.join(STAGE_DIR, 'tools'), path.join(PATCH_STAGE_DIR, 'tools'));
  for (const pf of ['server.cjs', 'LIVE-BoatRacing-Tiktok.exe', 'package.json', 'BAT-LIVE.bat', 'TAT-LIVE.bat']) {
    const pSrc = path.join(STAGE_DIR, pf);
    if (fs.existsSync(pSrc)) fs.copyFileSync(pSrc, path.join(PATCH_STAGE_DIR, pf));
  }
  if (fs.existsSync(PATCH_ZIP_PATH)) fs.unlinkSync(PATCH_ZIP_PATH);
  execSync(
    `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${PATCH_STAGE_DIR.replace(/'/g, "''")}', '${PATCH_ZIP_PATH.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false)"`,
    { stdio: 'inherit' }
  );
  const patchSha256 = crypto.createHash('sha256').update(fs.readFileSync(PATCH_ZIP_PATH)).digest('hex');
  fs.writeFileSync(PATCH_SHA_PATH, `${patchSha256}\n`, 'utf8');

  console.log(`  [8/8] Đang nén Payload và xuất bộ cài 1-Click: LIVE-BoatRacing-Tiktok-v${APP_VERSION}-Setup.exe...`);
  const payloadZipPath = path.join(BUILD_TMP, '_payload.zip');
  execSync(
    `powershell -NoProfile -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${STAGE_DIR.replace(/'/g, "''")}', '${payloadZipPath.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false)"`,
    { stdio: 'inherit' }
  );

  const stubExePath = path.join(BUILD_TMP, '_SetupStub.exe');
  compileSetupStubExe(cscPath, iconPath, stubExePath);

  const stubBuf = fs.readFileSync(stubExePath);
  const zipStat = fs.statSync(payloadZipPath);
  const zipOffset = BigInt(stubBuf.length);
  const zipLength = BigInt(zipStat.size);

  const footerBuf = Buffer.alloc(24);
  footerBuf.writeBigInt64LE(zipOffset, 0);
  footerBuf.writeBigInt64LE(zipLength, 8);
  footerBuf.write('LBRTSFX1', 16, 8, 'ascii');

  const outFd = fs.openSync(SETUP_EXE_PATH, 'w');
  fs.writeSync(outFd, stubBuf);

  const zipFd = fs.openSync(payloadZipPath, 'r');
  const chunkBuf = Buffer.alloc(4 * 1024 * 1024);
  let bytesRead = 0;
  while ((bytesRead = fs.readSync(zipFd, chunkBuf, 0, chunkBuf.length, null)) > 0) {
    fs.writeSync(outFd, chunkBuf, 0, bytesRead);
  }
  fs.closeSync(zipFd);
  fs.writeSync(outFd, footerBuf);
  fs.closeSync(outFd);

  fs.rmSync(BUILD_TMP, { recursive: true, force: true });

  const setupSizeMb = (fs.statSync(SETUP_EXE_PATH).size / (1024 * 1024)).toFixed(2);
  const patchSizeMb = (fs.statSync(PATCH_ZIP_PATH).size / (1024 * 1024)).toFixed(2);
  console.log('\n======================================================================');
  console.log(`  ✅ ĐÓNG GÓI WINDOWS v${APP_VERSION} THÀNH CÔNG 100%!`);
  console.log(`  👉 Bộ cài đặt Setup: ${SETUP_EXE_PATH} (${setupSizeMb} MB)`);
  console.log(`  👉 Launcher Tray v2: ${ROOT_LAUNCHER_EXE}`);
  console.log(`  👉 Gói Hot-Patch OTA: ${PATCH_ZIP_PATH} (${patchSizeMb} MB)`);
  console.log(`  🔐 Patch SHA-256:    ${patchSha256}`);
  console.log('======================================================================');
}

main().catch((err) => {
  console.error('❌ Lỗi khi đóng gói bộ cài Windows:', err);
  process.exit(1);
});
