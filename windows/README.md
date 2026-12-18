# LivsynDive for Windows · Preview

[Download the x64 executable](https://github.com/LivsynRobotics/CUA2RUA-Harness/releases/download/windows-v0.1.0-preview/LivsynDive-win-x64.exe) · [中文说明](#中文说明) · [Project overview](../README.md)

A standalone Windows 10/11 x64 client for a Chat Completions endpoint. The executable bundles .NET 8. No Python, WSL, administrator rights or separate runtime are required. This preview is unsigned. Verify the published SHA-256 before running it.

1. Enter your API base URL (including the provider's version prefix, e.g. `http://127.0.0.1:1234/v1`), model ID and optional key. The app appends `/chat/completions`. Remote servers require HTTPS. Change the URL before entering the key.
2. Start in **仅对话** (chat). Focus the prompt and use **Win + H** for Windows dictation. **朗读** uses the installed Windows speech synthesizer. Availability depends on system languages and speech settings.
3. For a vision model, choose **查看窗口** (observe), ask a question and switch to the target window within three seconds of confirming. The app returns after the response.
4. Try **操作窗口** (control) with an empty Notepad document. Ask it to type a short phrase. Each action requires confirmation by default. **连续操作** opts into up to 12 actions for this request only. **F8** cancels while observing or controlling. A confirmation prompt may also need to be dismissed.

The UI is in Chinese. Each request starts a fresh task. Optional defaults are `LIVSYN_BASE_URL`, `LIVSYN_MODEL` and `LIVSYN_API_KEY`. The client does not save these fields to disk. It sends prompts, action history and, when enabled, JPEG captures directly to the configured endpoint. The capture includes any overlays within the target's visible rectangle. Keep private data out of view. Windows dictation has separate privacy settings.

The model can make mistakes. Avoid sensitive windows and unattended use. A stop cannot undo input already sent. This build has no robot-specific interlocks. Do not use it to operate physical hardware. The macOS provider routing, local speech pipeline and continuous listening are not included.

## 中文说明

面向 Windows 10 / 11 x64 的免安装预览版。下载后核对发布页的 SHA-256。程序尚未签名，系统可能提示未知发布者。无需管理员权限。

1. 填写兼容 Chat Completions 的接口根地址、模型 ID 和密钥。先填地址再填密钥。远程地址仅支持 HTTPS，本机回环地址可用 HTTP。程序自动追加 `/chat/completions`。
2. 先试「仅对话」。输入框聚焦时按 **Win + H** 使用 Windows 听写，勾选「朗读」调用系统语音。每次发送开始独立任务。
3. 选择「查看窗口」或「操作窗口」需要支持图片输入的模型。确认后在三秒内切换到目标窗口。建议先用空白记事本测试。程序将目标窗口可见区域的截图发送给你指定的服务，截图可能包含遮挡它的其他内容。
4. 默认逐步确认。勾选「连续操作」仅本次生效，最多执行 12 步。按 **F8** 停止看屏或操作，不能撤销已发送的输入。目标窗口切换或改变大小时，程序会在下次检查时停止。

这版不使用 macOS 专属的 CLI 登录、CC Switch 路由或本地语音模型。请勿用于无人值守操作或实机控制。

## Build and test

From the repository root with .NET 8 SDK installed:

```powershell
dotnet run --project windows/tests/Tests.csproj
dotnet publish windows/LivsynDive.csproj -c Release -o out
$p = Start-Process .\out\LivsynDive.exe -ArgumentList '--smoke-test' -Wait -PassThru
if ($p.ExitCode -ne 0) { throw 'Window initialization failed' }
```

The portable tests use an in-memory model service. The Windows smoke test initializes the form and exits without capturing the screen, sending input or contacting an API.
