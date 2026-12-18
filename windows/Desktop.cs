using System.Drawing.Imaging;
using System.Runtime.InteropServices;

namespace LivsynDive;

internal sealed class Desktop
{
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int Left, Top, Right, Bottom; }
    // x64 INPUT is 40 bytes. MOUSEINPUT and KEYBDINPUT share the union at offset 8.
    [StructLayout(LayoutKind.Explicit, Size = 40)]
    struct Input
    {
        [FieldOffset(0)] public uint Type;
        [FieldOffset(8)] public ushort Key;
        [FieldOffset(10)] public ushort Scan;
        [FieldOffset(12)] public uint KeyFlags;
        [FieldOffset(16)] public int Wheel;
        [FieldOffset(20)] public uint MouseFlags;
    }
    [DllImport("user32")] static extern nint GetForegroundWindow();
    [DllImport("user32")] static extern bool GetWindowRect(nint window, out Rect rect);
    [DllImport("user32")] static extern bool IsIconic(nint window);
    [DllImport("user32")] static extern nint WindowFromPoint(Point pt);
    [DllImport("user32")] static extern nint GetAncestor(nint window, uint flag);
    [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32")] static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(nint hwnd, out uint pid);
    [DllImport("user32")] internal static extern bool RegisterHotKey(nint hwnd, int id, uint modifiers, uint key);
    [DllImport("user32")] internal static extern bool UnregisterHotKey(nint hwnd, int id);
    readonly nint handle = GetForegroundWindow();
    readonly Rectangle bounds;
    readonly uint process;

    internal Desktop()
    {
        GetWindowThreadProcessId(handle, out process);
        if (process == Environment.ProcessId || process == 0)
            throw new InvalidOperationException("请选择其他应用窗口。");
        bounds = Current();
    }

    Rectangle Current()
    {
        GetWindowThreadProcessId(handle, out var pid);
        if (pid != process || handle != GetForegroundWindow() || IsIconic(handle) || !GetWindowRect(handle, out var r))
            throw new InvalidOperationException("目标窗口已切换，操作停止。");
        var area = Rectangle.Intersect(SystemInformation.VirtualScreen, Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom));
        if (area.Width < 64 || area.Height < 64 || (long)area.Width * area.Height > 40_000_000)
            throw new InvalidOperationException("无法截取目标区域。");
        return area;
    }

    void Check()
    {
        if (Current() != bounds) throw new InvalidOperationException("窗口位置或大小改变，操作停止。");
    }

    internal byte[] Capture()
    {
        Check();
        using var bitmap = new Bitmap(bounds.Width, bounds.Height);
        using (var g = Graphics.FromImage(bitmap))
            g.CopyFromScreen(bounds.Location, Point.Empty, bounds.Size);
        Check();
        double scale = Math.Min(1, 1600.0 / Math.Max(bounds.Width, bounds.Height));
        using var small = new Bitmap(bitmap, (int)(bounds.Width * scale), (int)(bounds.Height * scale));
        using var stream = new MemoryStream();
        small.Save(stream, ImageFormat.Jpeg);
        return stream.ToArray();
    }

    internal void Perform(Step step)
    {
        Check();
        if (new[] { 16, 17, 18, 91, 92 }.Any(k => GetAsyncKeyState(k) < 0))
            throw new InvalidOperationException("检测到组合键，已停止。");
        var inputs = new List<Input>();
        void Press(ushort key, ushort scan, uint flags)
        {
            inputs.Add(new Input { Type = 1, Key = key, Scan = scan, KeyFlags = flags });
            inputs.Add(new Input { Type = 1, Key = key, Scan = scan, KeyFlags = flags | 2 });
        }
        if (step.Action == "type")
            foreach (char c in step.Text) Press(0, c, 4);
        else if (step.Action == "key")
        {
            ushort key = step.Text switch { "return" => 13, "escape" => 27, "tab" => 9, "left" => 37, "up" => 38, "right" => 39, "down" => 40, _ => throw new InvalidDataException() };
            Press(key, 0, key >= 37 ? 1u : 0u);
        }
        else
        {
            var pt = new Point(bounds.Left + Step.Pixel(step.X, bounds.Width), bounds.Top + Step.Pixel(step.Y, bounds.Height));
            if (GetAncestor(WindowFromPoint(pt), 2) != handle || !SetCursorPos(pt.X, pt.Y))
                throw new InvalidOperationException("目标位置被遮挡或不可用。");
            if (step.Action is "scrollUp" or "scrollDown")
                inputs.Add(new Input { MouseFlags = 0x800, Wheel = step.Action == "scrollUp" ? 360 : -360 });
            else if (step.Action is "click" or "doubleClick")
                for (int i = 0; i < (step.Action == "click" ? 1 : 2); i++)
                {
                    inputs.Add(new Input { MouseFlags = 2 });
                    inputs.Add(new Input { MouseFlags = 4 });
                }
            if (Cursor.Position != pt || GetAncestor(WindowFromPoint(pt), 2) != handle)
                throw new InvalidOperationException("指针位置变化，已停止。");
        }
        Check();
        if (inputs.Count == 0 || SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<Input>()) != inputs.Count)
            throw new InvalidOperationException("系统未接受全部输入，请检查目标窗口权限。");
    }
}
