using System.Diagnostics;

namespace LivsynDive;

internal sealed class Workspace : Form
{
    readonly Simulation sim = new() { Dock = DockStyle.Fill };
    readonly ComboBox mode = new() { DropDownStyle = ComboBoxStyle.DropDownList, Width = 140 };
    readonly TextBox transcript = new() { Dock = DockStyle.Fill, Multiline = true, ReadOnly = true,
        BackColor = Color.White, ScrollBars = ScrollBars.Vertical, BorderStyle = BorderStyle.None };
    readonly TextBox prompt = new() { Dock = DockStyle.Fill, Multiline = true, ScrollBars = ScrollBars.Vertical,
        PlaceholderText = "描述任务，或按 Win + H 听写。Ctrl + Enter 发送。" };
    readonly Button submit = new() { Text = "发送", Enabled = false, Width = 92, Height = 35,
        BackColor = Color.FromArgb(87, 43, 220), ForeColor = Color.White, FlatStyle = FlatStyle.Flat };
    readonly Button stop = new() { Text = "停止  F8", Enabled = false, Width = 98, Height = 35 };
    readonly Label status = new() { Dock = DockStyle.Fill, Text = "正在加载仿真…", ForeColor = Color.Indigo };
    readonly TableLayoutPanel attachments = new() { Dock = DockStyle.Fill, ColumnCount = 3, RowCount = 1 };
    readonly string[] labels = { "初态", "终态", "视频" };
    readonly Button[] slots = new Button[3];
    readonly byte[][]?[] media = new byte[3][][];
    readonly FlowLayoutPanel tools = new() { Dock = DockStyle.Fill };
    readonly string url, key, model;
    readonly Button inspect = new() { Text = "查看输入", Width = 111, Height = 35, Enabled = false };
    byte[]? lastFrame;
    string lastInput = "";
    IReadOnlyList<(string Label, byte[] Jpeg)>? lastExamples;
    CancellationTokenSource? current;
    bool ready, importing;

    public Workspace(string url, string key, string model, bool smoke = false)
    {
        this.url = url; this.key = key; this.model = model;
        Text = "LivsynDive   /   C2R 仿真助手";
        WindowState = FormWindowState.Maximized;
        MinimumSize = new Size(960, 640);
        Font = new Font("Microsoft YaHei UI", 10);
        AutoScaleMode = AutoScaleMode.Dpi;
        BackColor = Color.FromArgb(247, 247, 255);
        var panel = new TableLayoutPanel { Dock = DockStyle.Right, Width = 382, ColumnCount = 1,
            Padding = new Padding(12), AllowDrop = true };
        panel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        void Add(Control c, int h)
        {
            int row = panel.RowStyles.Count;
            panel.RowCount = row + 1;
            panel.RowStyles.Add(h == 0 ? new RowStyle(SizeType.Percent, 100) : new RowStyle(SizeType.Absolute, h));
            panel.Controls.Add(c, 0, row);
        }
        Controls.Add(sim);
        Controls.Add(panel);
        Add(new Label { Text = "灵生   /   仿真助手     " + model, Dock = DockStyle.Fill,
            Font = new Font(Font, FontStyle.Bold), AutoEllipsis = true }, 34);
        mode.Items.AddRange(new[] { "CUA 操作", "看屏问答", "纯文字" });
        mode.SelectedIndex = 0;
        var folder = new Button { Text = "素材文件夹", Width = 105, Height = 30 };
        folder.Click += (_, _) => {
            try
            {
                var dir = Path.Combine(AppContext.BaseDirectory, "C2R-teaching");
                if (!Directory.Exists(dir)) throw new IOException("请先解压 sim/data/C2R-teaching.zip 至程序目录。");
                Process.Start(new ProcessStartInfo(dir) { UseShellExecute = true });
            }
            catch (Exception e) { Write(e.Message); }
        };
        var clear = new Button { Text = "清空", Width = 64, Height = 30 };
        clear.Click += (_, _) => { ClearMedia(); prompt.Clear(); transcript.Clear();
            lastFrame = null; lastExamples = null; lastInput = ""; inspect.Enabled = false; };
        tools.Controls.AddRange(new Control[] { mode, folder, clear });
        Add(tools, 44);
        Add(status, 32);
        Add(transcript, 0);
        var choose = new Button { Text = "＋ 添加示教   ·   可拖入任务文件夹或多个文件", Dock = DockStyle.Fill };
        choose.Click += async (_, _) => await Pick(-1);
        Add(choose, 42);
        for (int i = 0; i < 3; i++)
        {
            int slot = i;
            attachments.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100f / 3));
            var button = slots[i] = new Button { Text = labels[i], AccessibleName = labels[i],
                Dock = DockStyle.Fill, BackgroundImageLayout = ImageLayout.Zoom, BackColor = Color.White };
            button.Click += async (_, _) => await Pick(slot);
            var menu = new ContextMenuStrip();
            menu.Items.Add("移除" + labels[i], null, (_, _) => SetMedia(slot, null));
            if (i != 2) menu.Items.Add("交换初态和终态", null, (_, _) => {
                var start = media[0];
                SetMedia(0, media[1]);
                SetMedia(1, start);
            });
            button.ContextMenuStrip = menu;
            button.Disposed += (_, _) => { menu.Dispose(); button.BackgroundImage?.Dispose(); };
            attachments.Controls.Add(button, i, 0);
        }
        Add(attachments, 82);
        Add(prompt, 90);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Fill };
        actions.Controls.AddRange(new Control[] { submit, stop, inspect });
        Add(actions, 46);
        Add(new Label { Dock = DockStyle.Fill, Text = "看屏模式发送仿真截图和所选示教。操作模式会连续执行，点击仿真可接管。", ForeColor = Color.DimGray }, 52);
        inspect.Click += (_, _) => InspectInput();
        mode.SelectedIndexChanged += (_, _) => UpdateControls();
        submit.Click += async (_, _) => await RunTask();
        prompt.KeyDown += (_, e) => {
            if (e.Control && e.KeyCode == Keys.V && Clipboard.ContainsImage())
            {
                e.SuppressKeyPress = true;
                using var image = Clipboard.GetImage();
                if (image != null) SetMedia(media[0] == null ? 0 : 1, new[] { Teaching.Jpeg(image, 960) });
            }
            if (e.Control && e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; submit.PerformClick(); }
        };
        stop.Click += (_, _) => current?.Cancel();
        sim.Interrupted += () => current?.Cancel();
        sim.Resize += (_, _) => current?.Cancel();
        FormClosing += (_, _) => current?.Cancel();
        panel.DragEnter += (_, e) => e.Effect = current == null && !importing &&
            e.Data?.GetDataPresent(DataFormats.FileDrop) == true ? DragDropEffects.Copy : DragDropEffects.None;
        panel.DragDrop += async (_, e) => {
            if (e.Data?.GetData(DataFormats.FileDrop) is string[] paths) await Import(paths, -1);
        };
        Shown += async (_, _) => {
            try
            {
                await sim.Start();
                if (smoke)
                {
                    await sim.Send("begin", CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(5));
                    if ((await sim.CaptureRgb()).Length < 1000) throw new Exception("Empty capture");
                    sim.End(false);
                    var video = Directory.GetFiles(Path.Combine(AppContext.BaseDirectory, "C2R-teaching"),
                        "*.mp4", SearchOption.AllDirectories).First();
                    if ((await Teaching.Decode(video, true)).Length != 6) throw new Exception("Video decoding failed");
                    Close();
                    return;
                }
                ready = true;
                UpdateControls();
                Write("试试「参考示教，在 CUA 终端编写指令并运行，检查结果后纠偏」。可直接手动操作左侧仿真。");
            }
            catch (Exception e)
            {
                if (smoke) { Environment.ExitCode = 1; Console.Error.WriteLine(e); Close(); return; }
                if (!IsDisposed) Write("仿真初始化失败，请检查 WebView2 Runtime。 " + e.Message);
            }
        };
    }

    void Write(string message)
    {
        if (!IsDisposed) transcript.AppendText(message + "\r\n\r\n");
    }

    void UpdateControls()
    {
        if (IsDisposed) return;
        bool idle = current == null && !importing;
        tools.Enabled = attachments.Enabled = prompt.Enabled = idle;
        inspect.Enabled = idle && lastInput.Length > 0;
        submit.Enabled = idle && ready;
        stop.Enabled = current != null;
        status.Text = importing ? "本地解析示教…" : !ready ? "等待仿真" :
            mode.SelectedIndex == 2 ? "纯文字 · 不发送画面和附件" : "仿真 RGB · " + mode.Text;
    }

    void InspectInput()
    {
        using var viewer = new Form { Text = "最近一次模型输入 · 任务、动作与图片", Width = 950, Height = 720,
            StartPosition = FormStartPosition.CenterParent };
        var images = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoScroll = true, WrapContents = false,
            FlowDirection = FlowDirection.TopDown };
        viewer.Controls.Add(images);
        viewer.Controls.Add(new TextBox { Dock = DockStyle.Top, Height = 130, Multiline = true,
            ReadOnly = true, ScrollBars = ScrollBars.Vertical, Text = lastInput.ReplaceLineEndings() });
        void ShowImage(string title, byte[] bytes)
        {
            using var stream = new MemoryStream(bytes);
            using var source = Image.FromStream(stream);
            int width = Math.Min(880, source.Width);
            images.Controls.Add(new Label { Text = title, AutoSize = true });
            var picture = new PictureBox { Width = width, Height = width * source.Height / source.Width,
                SizeMode = PictureBoxSizeMode.Zoom, Image = new Bitmap(source) };
            picture.Disposed += (_, _) => picture.Image?.Dispose();
            images.Controls.Add(picture);
        }
        if (lastExamples != null) foreach (var item in lastExamples) ShowImage(item.Label, item.Jpeg);
        if (lastFrame != null) ShowImage("实时 RGB", lastFrame);
        viewer.ShowDialog(this);
    }

    void SetMedia(int slot, byte[][]? data)
    {
        var button = slots[slot];
        button.BackgroundImage?.Dispose();
        button.BackgroundImage = null;
        button.Text = labels[slot];
        media[slot] = data;
        if (data == null) return;
        using var source = new MemoryStream(data[data.Length / 2]);
        using var photo = Image.FromStream(source);
        button.BackgroundImage = new Bitmap(photo);
        button.Text = "";
    }

    void ClearMedia() { for (int i = 0; i < 3; i++) SetMedia(i, null); }

    async Task Pick(int slot)
    {
        if (current != null || importing) return;
        using var dialog = new OpenFileDialog { Multiselect = slot < 0, Filter = slot switch {
            0 or 1 => "图片|*.jpg;*.jpeg;*.png",
            2 => "视频|*.mp4;*.mov;*.wmv",
            _ => "示教素材|*.jpg;*.jpeg;*.png;*.mp4;*.mov;*.wmv;*.txt" } };
        if (dialog.ShowDialog(this) == DialogResult.OK) await Import(dialog.FileNames, slot);
    }

    async Task Import(string[] paths, int slot)
    {
        if (current != null || importing) return;
        importing = true;
        UpdateControls();
        try
        {
            bool replace = paths.Length == 1 && Directory.Exists(paths[0]);
            if (replace) paths = Directory.GetFiles(paths[0]);
            var staged = new Dictionary<int, byte[][]>();
            string? text = null;
            int Named(string path)
            {
                var name = Path.GetFileNameWithoutExtension(path).ToLowerInvariant();
                return name.Contains("终态") || name.Contains("goal") || name.Contains("end") ? 1 :
                    name.Contains("初态") || name.Contains("start") || name.Contains("initial") ? 0 : -1;
            }
            foreach (var file in paths.OrderByDescending(Named))
            {
                var ext = Path.GetExtension(file).ToLowerInvariant();
                if (ext == ".txt")
                {
                    if (text != null || new FileInfo(file).Length > 32768) throw new IOException("只支持一个 32 KB 内的任务文本。");
                    text = await File.ReadAllTextAsync(file);
                    continue;
                }
                bool video = ext is ".mp4" or ".mov" or ".wmv";
                if (!video && ext is not (".jpg" or ".jpeg" or ".png")) continue;
                int target = slot >= 0 ? slot : video ? 2 : Named(file);
                if (target == -1) target = !staged.ContainsKey(0) && (replace || media[0] == null) ? 0 : 1;
                if (staged.ContainsKey(target)) throw new IOException("同一栏有多个文件，请分别添加。");
                staged[target] = await Teaching.Decode(file, video);
            }
            if (staged.Count == 0 && text == null) throw new IOException("请拖入一个任务的文件夹、图片、视频或 TXT。");
            if (IsDisposed) return;
            if (replace) ClearMedia();
            if (text != null || replace) prompt.Text = text ?? "";
            foreach (var item in staged) SetMedia(item.Key, item.Value);
            var loaded = Enumerable.Range(0, 3).Where(i => media[i] != null)
                .Select(i => i == 2 ? "视频 6 帧" : labels[i]);
            Write("已载入 " + string.Join(" · ", loaded) + (text == null ? "" : " 任务文字"));
        }
        catch (Exception e) { Write("示教导入失败，请检查文件或视频解码器。 " + e.Message); }
        finally { importing = false; UpdateControls(); }
    }

    List<(string Label, byte[] Jpeg)> Examples()
    {
        var list = new List<(string, byte[])>();
        for (int i = 0; i < 3; i++)
            if (media[i] is { } images)
                for (int j = 0; j < images.Length; j++)
                    list.Add(("示教 " + labels[i] + (i == 2 ? $" {j + 1}/6" : ""), images[j]));
        return list;
    }

    protected override void WndProc(ref Message msg)
    {
        if (msg.Msg == 0x312 && msg.WParam == 2) current?.Cancel();
        base.WndProc(ref msg);
    }

    async Task RunTask()
    {
        if (current != null || !ready || importing) return;
        var goal = prompt.Text.Trim();
        if (model == "" || url == "" || goal == "") { Write("请填写任务。模型和接口请在主窗口配置。"); return; }
        using var session = new CancellationTokenSource();
        current = session;
        UpdateControls();
        var token = session.Token;
        var control = mode.SelectedIndex == 0;
        var watch = mode.SelectedIndex != 2;
        bool hotkey = false, complete = false, began = false;
        try
        {
            var endpoint = Agent.Endpoint(url);
            if (watch)
            {
                hotkey = Desktop.RegisterHotKey(Handle, 2, 0x4000, 0x77);
                if (!hotkey) throw new InvalidOperationException("无法注册 F8，请解除其他程序占用。");
            }
            Write("你   " + goal);
            var examples = watch ? Examples() : null;
            var actions = new List<string>();
            string memo = "";
            int count = 0;
            if (control)
            {
                began = true;
                await sim.Send("begin", token).WaitAsync(TimeSpan.FromSeconds(8), token);
            }
            while (true)
            {
                token.ThrowIfCancellationRequested();
                status.Text = $"等待模型 · 第 {count + 1} 步";
                var frame = watch ? await sim.CaptureRgb() : null;
                token.ThrowIfCancellationRequested();
                lastInput = goal + memo + "\n" + string.Join("\n", actions) + (control ? "\n" + sim.Guide : "");
                lastFrame = frame;
                lastExamples = count == 0 ? examples : null;
                var reply = await Agent.Ask(endpoint, key, model, goal + memo, frame, actions, control, token,
                    guide: sim.Guide, examples: lastExamples);
                token.ThrowIfCancellationRequested();
                var step = Step.Parse(reply, control, true);
                if (step == null) { Write("灵生   " + reply); complete = true; break; }
                if (count == 0 && examples?.Count > 0)
                    memo = "\n首步示教摘要（仅供参考） " + (step.Summary == "" ? step.Reason : step.Summary);
                status.Text = "执行中 · 点击仿真接管";
                var result = await sim.Send("act", token, step);
                var entry = step.Description + " · " + result;
                if (actions.Count == 8) actions.RemoveAt(0);
                actions.Add(entry);
                Write($"{++count}   {entry}");
                await Task.Delay(450, token);
            }
        }
        catch (OperationCanceledException) { Write(token.IsCancellationRequested ? "已停止。" : "请求超时。"); }
        catch (Exception e) { Write("已停止 · " + e.Message); }
        finally
        {
            if (hotkey && IsHandleCreated) Desktop.UnregisterHotKey(Handle, 2);
            if (began && !IsDisposed)
            {
                try { sim.End(!complete); }
                catch (InvalidOperationException) { Write("仿真连接已关闭，请重新打开。"); }
            }
            current = null;
            UpdateControls();
        }
    }
}
