// BLACK MARKET PC 프로그램: 브라우저를 거치지 않고, 켜자마자 전체 화면으로 게임만 띄운다.
// 게임은 웹과 같은 index.html 한 장(game.html)이고, 그리는 일은 윈도우에 들어 있는 WebView2(엣지의 엔진)가 한다. 게임 규칙은 여기서 모른다.
// 게임과 주고받는 말은 src/app.js의 host와 짝이다. 받는 말: full · window · quit / 보내는 말: full · window · away
// 윈도우에 들어 있는 C# 5 컴파일러로 만든다(build.mjs): $"", ?., => 멤버 같은 뒤 버전 문법은 쓸 수 없다.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("BLACK MARKET: 괴물의 비밀")]
[assembly: AssemblyProduct("BLACK MARKET")]
[assembly: TargetFramework(".NETFramework,Version=v4.7.2")]   // 적지 않으면 옛 방식으로 돌아 https(TLS 1.2 이상)로 새 버전을 받지 못한다

sealed class Game : Form
{
    const string Home = "https://blackmarket.example/";   // 실제로는 없는 주소. 게임 파일을 여기에 얹는다. 저장(localStorage)이 이 주소에 묶이므로 바꾸면 기록이 사라진다
    const string Live = "https://sungsoo-p.github.io/black-market-game/index.html";   // 새 버전을 받는 곳
    static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BLACK MARKET");   // data: 기록 · web: 받아 둔 새 버전 · window.txt: 창 모양
    static readonly string Mine = Path.Combine(Application.StartupPath, "game.html"), Fresh = Path.Combine(Dir, "web", "game.html"), Memo = Path.Combine(Dir, "window.txt");

    readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black, AllowExternalDrop = false };
    bool full = true, ready, leaving;   // ready: 게임에 말을 걸 수 있다 · leaving: 저장을 마치고 닫는 중
    Rectangle box;                      // 창으로 할 때의 자리

    Game()
    {
        Text = "BLACK MARKET: 괴물의 비밀"; BackColor = Color.Black; AutoScaleMode = AutoScaleMode.None; StartPosition = FormStartPosition.Manual; MinimumSize = new Size(640, 420);
        using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("icon.ico")) Icon = new Icon(s);
        Rectangle a = Screen.FromPoint(Cursor.Position).WorkingArea;   // 처음에는 마우스가 있는 모니터 한가운데
        box = new Rectangle(a.X + a.Width / 10, a.Y + a.Height / 10, a.Width * 4 / 5, a.Height * 4 / 5);
        try
        {
            string[] m = File.ReadAllText(Memo).Split(' '); var r = new Rectangle(int.Parse(m[1]), int.Parse(m[2]), int.Parse(m[3]), int.Parse(m[4])); full = m[0] != "window";
            if (!full && Screen.FromRectangle(r).WorkingArea.IntersectsWith(Rectangle.Inflate(r, -80, -80))) box = r;   // 뽑아 버린 모니터에 있던 창은 되살리지 않는다
        }
        catch { /* 처음 켰다 */ }
        Controls.Add(web); Shape();
        SystemEvents.DisplaySettingsChanged += delegate { if (full && WindowState == FormWindowState.Normal) Bounds = Screen.FromControl(this).Bounds; };
        Start();
    }

    // 테두리 없는 창으로 모니터를 꽉 채우거나, 보통 창으로 둔다
    void Shape()
    {
        WindowState = FormWindowState.Normal; FormBorderStyle = full ? FormBorderStyle.None : FormBorderStyle.Sizable;
        Bounds = full ? Screen.FromRectangle(box).Bounds : box;
    }
    void SetFull(bool v)
    {
        if (v != full) { if (v) box = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; full = v; Shape(); }
        Tell(full ? "full" : "window");
    }
    void Tell(string s) { if (ready && !leaving) web.CoreWebView2.PostWebMessageAsString(s); }

    async void Start()
    {
        try
        {
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, Path.Combine(Dir, "data")));
            CoreWebView2 c = web.CoreWebView2; CoreWebView2Settings s = c.Settings; CoreWebView2Environment env = c.Environment;
            // 브라우저의 단축키(새로 고침·찾기·인쇄·확대), 오른쪽 클릭 메뉴, 주소 안내 등은 모두 끈다: 숙이기(Ctrl)와 겹쳐 눌러도 게임이 꺼지지 않는다
            s.AreBrowserAcceleratorKeysEnabled = s.AreDefaultContextMenusEnabled = s.AreDevToolsEnabled = s.IsZoomControlEnabled = s.IsPinchZoomEnabled = s.IsSwipeNavigationEnabled = false;
            s.IsStatusBarEnabled = s.IsGeneralAutofillEnabled = s.IsPasswordAutosaveEnabled = s.AreHostObjectsAllowed = s.IsReputationCheckingRequired = false;
            byte[] page = File.ReadAllBytes(Newest());
            c.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
            c.WebResourceRequested += delegate(object o, CoreWebView2WebResourceRequestedEventArgs e)
            {
                e.Response = new Uri(e.Request.Uri).AbsolutePath == "/" ? env.CreateWebResourceResponse(new MemoryStream(page), 200, "OK", "Content-Type: text/html; charset=utf-8") : env.CreateWebResourceResponse(null, 404, "Not Found", "");
            };
            c.WebMessageReceived += delegate(object o, CoreWebView2WebMessageReceivedEventArgs e)
            {
                string m = e.TryGetWebMessageAsString();
                if (m == "quit") Close(); else if (m == "full" || m == "window") SetFull(m == "full");
            };
            // 바깥 주소는 이 창에서 열지 않고 늘 쓰는 브라우저로 보낸다
            c.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; Browse(e.Uri); };
            c.NavigationStarting += delegate(object o, CoreWebView2NavigationStartingEventArgs e) { if (!e.Uri.StartsWith(Home)) { e.Cancel = true; Browse(e.Uri); } };
            c.NavigationCompleted += delegate { ready = true; Tell(full ? "full" : "window"); web.Focus(); };
            c.ProcessFailed += delegate(object o, CoreWebView2ProcessFailedEventArgs e)
            {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { ready = false; leaving = true; Close(); }
                else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { ready = false; c.Reload(); }   // 저장은 5초마다 하고 있다
            };
            await c.AddScriptToExecuteOnDocumentCreatedAsync("window.__bmApp='" + (full ? "full" : "window") + "'");
            c.Navigate(Home);
            ThreadPool.QueueUserWorkItem(delegate { Fetch(); });
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show(this, "게임 화면을 그리는 WebView2가 이 PC에 없습니다.\n[확인]을 누르면 마이크로소프트의 설치 파일을 받습니다. 그것을 설치한 뒤 다시 켜세요.", Text, MessageBoxButtons.OKCancel) == DialogResult.OK) Browse("https://go.microsoft.com/fwlink/p/?LinkId=2124703");
            leaving = true; Close();
        }
        catch (Exception e) { if (!leaving) { MessageBox.Show(this, "게임을 켜지 못했습니다.\n" + e.Message, Text); leaving = true; Close(); } }
    }
    static void Browse(string u) { if (u.StartsWith("https://") || u.StartsWith("http://")) try { Process.Start(u); } catch { /* 브라우저를 열지 못해도 게임은 그대로 한다 */ } }

    // 담아 온 게임과 웹에서 받아 둔 게임 가운데 새로운 쪽. 파일 시각이 곧 버전이다: 담아 온 것은 만든 때, 받은 것은 배포한 때
    static string Newest() { return File.Exists(Fresh) && File.GetLastWriteTimeUtc(Fresh) > File.GetLastWriteTimeUtc(Mine) ? Fresh : Mine; }
    // 웹에 더 새로운 게임이 있으면 받아 둔다. 하는 중에 바뀌지 않게 다음에 켤 때부터 쓴다
    static void Fetch()
    {
        try
        {
            DateTime have = File.GetLastWriteTimeUtc(Newest()); var q = (HttpWebRequest)WebRequest.Create(Live);
            q.IfModifiedSince = have.ToLocalTime(); q.AutomaticDecompression = DecompressionMethods.GZip; q.Timeout = 30000;
            using (var r = (HttpWebResponse)q.GetResponse()) using (var m = new MemoryStream())
            {
                r.GetResponseStream().CopyTo(m); byte[] b = m.ToArray(); string t = Encoding.UTF8.GetString(b); DateTime at = r.LastModified.ToUniversalTime();
                if (at <= have || b.Length < 500000 || !t.Contains("__bmApp") || !t.TrimEnd().EndsWith("</html>")) return;   // 받다 끊겼거나, 이 프로그램과 말이 통하지 않는 것은 버린다
                Directory.CreateDirectory(Path.GetDirectoryName(Fresh)); File.WriteAllBytes(Fresh + ".new", b); File.SetLastWriteTimeUtc(Fresh + ".new", at);
                File.Delete(Fresh); File.Move(Fresh + ".new", Fresh);
            }
        }
        catch { /* 인터넷이 없거나 새 버전이 없다(304) */ }
    }

    protected override CreateParams CreateParams { get { CreateParams p = base.CreateParams; p.Style |= 0x20000; return p; } }   // WS_MINIMIZEBOX: 테두리가 없어도 작업 표시줄에서 눌러 내릴 수 있다
    protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); if (full) Tell("away"); }   // 전체 화면에서 다른 창으로 가면 일시정지. 창으로 할 때는 옆에 두고 볼 수 있게 그대로 둔다
    protected override void OnActivated(EventArgs e) { base.OnActivated(e); if (ready) web.Focus(); }
    protected override void OnResize(EventArgs e) { base.OnResize(e); if (web != null) web.Visible = WindowState != FormWindowState.Minimized; }   // 내려 두면 게임도 화면이 가려진 줄 알고 멈춘다
    protected override async void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (ready && !leaving && e.CloseReason == CloseReason.UserClosing)   // 한 번 멈추고, 브라우저 탭을 닫을 때처럼 게임이 저장하게 한 뒤 닫는다
        {
            e.Cancel = true; leaving = true;
            try { await Task.WhenAny(web.CoreWebView2.ExecuteScriptAsync("dispatchEvent(new Event('beforeunload'))"), Task.Delay(1000)); } catch { /* 저장은 5초마다 하고 있다 */ }
            Close(); return;
        }
        Rectangle r = full ? box : WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        try { Directory.CreateDirectory(Dir); File.WriteAllText(Memo, (full ? "full " : "window ") + r.X + " " + r.Y + " " + r.Width + " " + r.Height); } catch { /* 다음에 처음 모양으로 켜질 뿐이다 */ }
    }

    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int id);
    [STAThread] static void Main()
    {
        // 하나만 켠다: 두 개가 같은 기록을 두고 다투지 않게. 이미 켜져 있으면 그것을 앞으로 부른다. 이름은 setup.iss의 AppMutex와 같아야 한다
        bool first; var one = new Mutex(true, "BLACK MARKET running", out first); var show = new EventWaitHandle(false, EventResetMode.AutoReset, "BLACK MARKET show");
        if (!first)
        {
            AllowSetForegroundWindow(-1); show.Set();
            try { if (!one.WaitOne(2000)) return; } catch (AbandonedMutexException) { }   // 마침 닫히는 중이었다면 이어받아 새로 켠다
            show.Reset();
        }
        Application.EnableVisualStyles(); var g = new Game();
        ThreadPool.RegisterWaitForSingleObject(show, delegate { try { g.BeginInvoke((Action)delegate { if (g.WindowState == FormWindowState.Minimized) g.WindowState = FormWindowState.Normal; g.Activate(); }); } catch (InvalidOperationException) { } }, null, -1, false);
        Application.Run(g); one.ReleaseMutex();
    }
}
