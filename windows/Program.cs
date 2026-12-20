using System.Speech.Synthesis;

namespace LivsynDive;

internal static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        if (args.Contains("--smoke-sim"))
        {
            using var test = new Workspace("", "", "", true);
            Application.Run(test);
            return;
        }
        using var form = new DiveForm();
        if (args.Contains("--smoke-test"))
        {
            // No screenshots, model traffic, hotkeys or real input in CI.
            form.CreateControl();
            _ = form.Handle;
            if (form.Controls.Count == 0) Environment.ExitCode = 1;
            return;
        }
        Application.Run(form);
    }
}

internal sealed class DiveForm : Form
{
    static readonly Color Purple = Color.FromArgb(85, 22, 215);
    static TextBox Field(string variable, string hint) => new()
    {
        Dock = DockStyle.Fill,
        Text = Environment.GetEnvironmentVariable(variable) ?? "",
        PlaceholderText = hint
    };
    readonly TextBox endpoint = Field("LIVSYN_BASE_URL", "API 根地址，或完整 /messages、/responses 地址");
    readonly TextBox model = Field("LIVSYN_MODEL", "模型 ID");
    readonly TextBox secret = Field("LIVSYN_API_KEY", "API Key（仅本次会话）");
    readonly ComboBox mode = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 165 };
    readonly CheckBox autoRun = new() { Text = "连续操作", AutoSize = true, Enabled = false };
    readonly CheckBox read = new() { Text = "朗读", AutoSize = true };
    readonly TextBox input = new() { Multiline = true, Dock = DockStyle.Fill, PlaceholderText = "输入任务，或按 Win + H 听写" };
    readonly TextBox log = new()
    {
        ReadOnly = true,
        Multiline = true,
        Dock = DockStyle.Fill,
        ScrollBars = ScrollBars.Vertical,
        BackColor = Color.FromArgb(246, 246, 251),
        BorderStyle = BorderStyle.None
    };
    readonly Button openSim = new() { Text = "仿真与示教", Width = 128, Height = 36 };
    readonly Button run = new() { Text = "发送", BackColor = Purple, ForeColor = Color.White, FlatStyle = FlatStyle.Flat, Width = 108, Height = 36 };
    readonly Button stop = new() { Text = "停止  F8", Width = 106, Height = 36 };
    readonly Label status = new() { AutoSize = true, Text = "就绪", ForeColor = Purple, Margin = new Padding(10) };
    CancellationTokenSource? current;
    SpeechSynthesizer? speaker;

    internal DiveForm()
    {
        Text = "LivsynDive  ·  Windows Preview";
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Microsoft YaHei UI", 10);
        BackColor = Color.White;
        AutoScaleMode = AutoScaleMode.Dpi;
        MinimumSize = new Size(530, 570);
        ClientSize = new Size(570, 600);
        secret.UseSystemPasswordChar = true;
        mode.Items.AddRange(new object[] { "仅对话", "查看窗口", "操作窗口" });
        mode.SelectedIndex = 0;
        mode.SelectedIndexChanged += (_, _) => { autoRun.Checked = false; autoRun.Enabled = mode.SelectedIndex == 2; };
        var grid = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(18), ColumnCount = 1, RowCount = 8 };
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        void Add(Control item, int height)
        {
            grid.RowStyles.Add(height == 0 ? new RowStyle(SizeType.Percent, 100) : new RowStyle(SizeType.Absolute, height));
            grid.Controls.Add(item, 0, grid.Controls.Count);
        }
        Add(new Label { Text = "LIVSYN   /   Dive", Font = new Font("Segoe UI", 18, FontStyle.Bold), ForeColor = Purple, Dock = DockStyle.Fill }, 54);
        Add(endpoint, 39);
        var keys = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Margin = Padding.Empty };
        keys.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 43));
        keys.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 57));
        keys.Controls.Add(model, 0, 0); keys.Controls.Add(secret, 1, 0);
        Add(keys, 39);
        var options = new FlowLayoutPanel { Dock = DockStyle.Fill };
        options.Controls.AddRange(new Control[] { mode, autoRun, read, new CheckBox { Text = "置顶", AutoSize = true } });
        ((CheckBox)options.Controls[3]).CheckedChanged += (s, _) => TopMost = ((CheckBox)s!).Checked;
        Add(options, 46);
        Add(log, 0); Add(input, 88);
        var footer = new FlowLayoutPanel { Dock = DockStyle.Fill };
        footer.Controls.AddRange(new Control[] { openSim, run, stop, status });
        Add(footer, 52);
        Add(new Label { Text = "看屏会把窗口区域发送给所填 API。F8 停止，不能撤回已发出的操作。", Dock = DockStyle.Fill, ForeColor = Color.DimGray }, 48);
        Controls.Add(grid);
        openSim.Click += (_, _) =>
        {
            using var workspace = new Workspace(endpoint.Text.Trim(), secret.Text.Trim(), model.Text.Trim());
            workspace.ShowDialog(this);
        };
        run.Click += async (_, _) => await Submit();
        stop.Click += (_, _) => Stop();
        FormClosing += (_, _) => Stop();
        FormClosed += (_, _) => speaker?.Dispose();
        endpoint.TextChanged += (_, _) => secret.Clear();
        Write("点「仿真与示教」可手动练习。要使用模型，请先填写接口和模型。查看或操作窗口时，发送后请在 3 秒内切换到目标窗口。");
    }

    void Write(string message) => log.AppendText(message + Environment.NewLine + Environment.NewLine);
    void Stop() { current?.Cancel(); speaker?.SpeakAsyncCancelAll(); }
    protected override void WndProc(ref Message msg)
    {
        if (msg.Msg == 0x312 && msg.WParam == 1) Stop();
        base.WndProc(ref msg);
    }

    async Task Submit()
    {
        if (current != null) return;
        bool watch = mode.SelectedIndex > 0, control = mode.SelectedIndex == 2;
        var goal = input.Text.Trim();
        if (model.Text.Trim() == "" || goal == "") { Write("请填写模型 ID 和任务。"); return; }
        using var session = new CancellationTokenSource();
        current = session;
        var token = session.Token;
        bool hotkey = false;
        try
        {
            var uri = Agent.Endpoint(endpoint.Text.Trim());
            var apiKey = secret.Text.Trim();
            var modelId = model.Text.Trim();
            var continuous = control && autoRun.Checked;
            speaker?.SpeakAsyncCancelAll();
            if (watch)
            {
                var warning = $"窗口区域内所有可见内容（包括遮挡物）将发送到 {uri.Host}。\n" +
                    (continuous ? "将连续操作至任务结束或手动停止。仅限无风险测试窗口。\n" :
                     control ? "每步操作前会要求确认。\n" : "仅观察，不操作。\n") +
                    "确认后请在 3 秒内切换到目标窗口。按 F8 中止。";
                if (MessageBox.Show(this, warning, Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.OK) return;
                hotkey = Desktop.RegisterHotKey(Handle, 1, 0x4000, 0x77);
                if (!hotkey) throw new InvalidOperationException("无法注册 F8，请先解除其他程序的热键占用。");
            }
            openSim.Enabled = run.Enabled = endpoint.Enabled = secret.Enabled = model.Enabled = mode.Enabled = autoRun.Enabled = false;
            Write("你   " + goal);
            Desktop? desktop = null;
            if (watch)
            {
                Hide();
                await Task.Delay(3000, token);
                desktop = new Desktop();
            }
            var previous = new List<string>();
            int count = 0;
            while (true)
            {
                token.ThrowIfCancellationRequested();
                status.Text = "等待回复";
                var frame = desktop?.Capture();
                var reply = await Agent.Ask(uri, apiKey, modelId, goal, frame, previous, control, token);
                token.ThrowIfCancellationRequested();
                var step = Step.Parse(reply, control);
                if (step == null)
                {
                    Write("Dive   " + reply);
                    if (read.Checked)
                    {
                        speaker ??= new SpeechSynthesizer();
                        speaker.SpeakAsync(reply);
                    }
                    break;
                }
                if (!continuous)
                {
                    var result = MessageBox.Show(step.Description + "\n\n确认执行这一步？", Text,
                        MessageBoxButtons.OKCancel, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2,
                        MessageBoxOptions.DefaultDesktopOnly);
                    if (result != DialogResult.OK) break;
                    await Task.Delay(350, token);
                }
                token.ThrowIfCancellationRequested();
                desktop!.Perform(step);
                if (previous.Count == 8) previous.RemoveAt(0);
                previous.Add(step.Description);
                Write($"{++count:00}   {step.Description}");
                await Task.Delay(650, token);
            }
        }
        catch (OperationCanceledException) { Write(token.IsCancellationRequested ? "已停止。" : "请求超时。"); }
        catch (Exception ex) { Write("已停止 · " + ex.Message); }
        finally
        {
            current = null;
            if (!IsDisposed)
            {
                if (hotkey) Desktop.UnregisterHotKey(Handle, 1);
                openSim.Enabled = run.Enabled = endpoint.Enabled = secret.Enabled = model.Enabled = mode.Enabled = true;
                autoRun.Checked = false;
                autoRun.Enabled = control;
                status.Text = "就绪";
                if (!Visible) { Show(); Activate(); }
            }
        }
    }
}
