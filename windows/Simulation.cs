using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Reflection;
using System.Text.Json;

namespace LivsynDive;

internal sealed class Simulation : WebView2
{
    const string Host = "c2r.livsyn.invalid";
    const string Page = "https://" + Host + "/index.html";
    readonly TaskCompletionSource ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    TaskCompletionSource<string>? pending;
    int serial;
    public event Action? Interrupted;
    public string Guide { get; private set; } = "";

    public async Task Start()
    {
        var root = Path.Combine(AppContext.BaseDirectory, "sim");
        if (!File.Exists(Path.Combine(root, "index.html")))
            throw new FileNotFoundException("请完整解压 Windows 安装包，保留 sim 文件夹。");
        var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "LivsynDive", "WebView2");
        await EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, profile));
        var core = CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        AllowExternalDrop = false;
        core.SetVirtualHostNameToFolderMapping(Host, root, CoreWebView2HostResourceAccessKind.Deny);
        core.NavigationStarting += (_, e) => e.Cancel = e.Uri != Page || ready.Task.IsCompleted;
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.DownloadStarting += (_, e) => e.Cancel = true;
        core.ProcessFailed += (_, _) => Fail("仿真进程已中断，请重新打开仿真。");
        core.NavigationCompleted += (_, e) => {
            if (!e.IsSuccess && !ready.Task.IsCompleted) Fail("无法加载仿真页面。");
        };
        core.WebMessageReceived += (_, e) => {
            if (e.Source != Page) return;
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var obj = doc.RootElement;
            if (obj.TryGetProperty("event", out var ev))
            {
                switch (ev.GetString())
                {
                    case "ready": ready.TrySetResult(); break;
                    case "error": Fail("仿真引擎加载失败，请检查 WebGL 和安装包。"); break;
                    case "takeover": case "clear": Interrupted?.Invoke(); break;
                }
                return;
            }
            if (!obj.TryGetProperty("id", out var id) || id.GetInt32() != serial) return;
            if (obj.TryGetProperty("error", out var error))
                pending?.TrySetException(new InvalidOperationException(error.GetString()));
            else pending?.TrySetResult(obj.GetProperty("result").GetString() ?? "");
        };
        using var script = new StreamReader(Assembly.GetExecutingAssembly()
            .GetManifestResourceStream("LivsynDive.bridge.js")!);
        await core.AddScriptToExecuteOnDocumentCreatedAsync(script.ReadToEnd());
        core.Navigate(Page);
        await ready.Task.WaitAsync(TimeSpan.FromSeconds(60));
        // Only static control definitions are shared. No scene data or solution.
        Guide = string.Join("\n", File.ReadLines(Path.Combine(root, "sim", "guide.js"))
            .Select(s => s.Trim()).Where(s => s.StartsWith("'") && s.EndsWith("',")).Select(s => s[1..^2]));
    }

    void Fail(string message)
    {
        var error = new InvalidOperationException(message);
        ready.TrySetException(error);
        pending?.TrySetException(error);
        Interrupted?.Invoke();
    }

    public async Task<byte[]> CaptureRgb()
    {
        if (!Visible || FindForm()?.WindowState == FormWindowState.Minimized)
            throw new InvalidOperationException("请保持仿真窗口可见。");
        using var jpeg = new MemoryStream();
        await CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Jpeg, jpeg);
        jpeg.Position = 0;
        using var image = Image.FromStream(jpeg);
        return Teaching.Jpeg(image, 1600);
    }

    public async Task<string> Send(string op, CancellationToken token, Step? step = null)
    {
        token.ThrowIfCancellationRequested();
        var reply = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending = reply;
        var action = step == null ? null : new { action = step.Action, x = step.X, y = step.Y, text = step.Text };
        CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id = ++serial, op, action }));
        try { return await reply.Task.WaitAsync(token); }
        finally { pending = null; }
    }

    public void End(bool cancel)
    {
        if (!IsDisposed && CoreWebView2 != null)
            CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id = ++serial, op = cancel ? "cancel" : "finish" }));
    }
}
