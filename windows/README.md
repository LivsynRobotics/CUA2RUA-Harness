# LivsynDive for Windows x64 · 2.5.0 Preview

[Download the portable ZIP](https://github.com/LivsynRobotics/CUA2RUA-Harness/releases/download/windows-v2.5.0-preview/LivsynDive-win-x64.zip) · [SHA-256 and release notes](https://github.com/LivsynRobotics/CUA2RUA-Harness/releases/tag/windows-v2.5.0-preview) · [中文说明](#中文说明) · [Project overview](../README.md)

Use Windows 10 version 2004 or newer, or Windows 11 x64. Extract the **entire ZIP** and open `LivsynDive.exe`. The build bundles .NET 8. Simulation requires [Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and WebGL. Local video sampling uses Windows media codecs. This unsigned preview was cross-compiled on macOS. Native Windows startup and media decoding still need verification.

## Simulation and teaching

1. Click **仿真与示教** for manual practice, even without a model. For agent control set the endpoint, model ID and optional key in the main window **before** opening simulation. Use a model with image input.
2. Select **C2R · 01** or **RoboDojo · 11**. Click **素材文件夹**. Drag one matching task folder into the right panel, or use **添加示教** to select the TXT, start image, goal image and MP4 together. Check the thumbnails and task text. Click a thumbnail to replace it or right-click to swap images or remove a file. Paste an image in the prompt with **Ctrl + V**.
3. Choose **CUA 操作** (act), **看屏问答** (observe) or **纯文字** (text only). Ask the agent to *“Use CUA Terminal to write and run a short program. Check the camera views and correct any error.”* Press **Ctrl + Enter** to send. You can inspect commands and feedback in the terminal.
4. Press **F8**, click **停止** or interact with the simulator to take over. CUA runs continuously without a fixed action count. Long runs can incur model charges.

The simulation agent uses only the embedded console for screenshots and input. It receives the prompt, control descriptions for action mode, recent actions and visible feedback. The initial visual request also includes chosen photos and six locally decoded video frames. Subsequent steps use the demonstration summary. A new task reuses the attached examples until cleared. Text-only mode omits all images. The model cannot read local video files, execute shell commands through the simulator or access hidden object poses.

## Model connection

Enter the URL before the key. Changing the URL clears the key. Use HTTPS for remote services. Plain HTTP is allowed on loopback. Optional environment defaults are `LIVSYN_BASE_URL`, `LIVSYN_MODEL` and `LIVSYN_API_KEY`. Keys are not saved by the client.

| API | URL format | Authentication |
| --- | --- | --- |
| Chat Completions | Base URL ending in `/v1` or full `/v1/chat/completions` | Bearer |
| Responses | Full URL ending in `/responses` | Bearer |
| Claude Messages | Full gateway URL ending in `/messages` | x-api-key |

Use a configured relay for Claude, such as your hhdc gateway. For a Codex-compatible model use a Responses endpoint that accepts image input. Windows uses the supplied endpoint directly and does not import macOS account, CLI or CC Switch settings. No automatic provider switching occurs.

## Desktop assistant

The main window also supports chat, observation and Windows input. Test with an empty Notepad window. After confirmation, switch to the target within three seconds. The visible rectangle, including overlays, goes to the configured API. Keep private content out of view. Desktop control asks before each action unless **连续操作** is enabled for this request. Press **F8** to stop. A modal confirmation may also need dismissal. **Win + H** uses Windows dictation. **朗读** uses the installed speech synthesizer.

## 中文说明

适用于 Windows 10 2004 及以上版本或 Windows 11 x64。核对发布页 SHA-256 后**完整解压**，运行 `LivsynDive.exe`。预览版尚未签名。已打包 .NET 8，仿真需要 WebView2 Runtime 和 WebGL，视频抽帧依赖系统解码器。此包在 macOS 交叉编译，Windows 原生启动与视频解码待实机验证。

1. 手动练习可直接点「仿真与示教」。使用模型前，在主窗口依次填写接口、模型 ID 和密钥，再打开仿真。Chat Completions 可只填根地址，Responses 和 Claude Messages 需填完整路径。Claude 请填写自己的 hhdc 转发地址。Windows 不读取 Mac 上的账号配置。
2. 选「C2R · 01」或「RoboDojo · 11」。从「素材文件夹」拖入对应的任务文件夹，或点「添加示教」多选 TXT、初态图、终态图和视频。核对缩略图及任务文字。点击缩略图可替换附件，右键可移除或交换初态和终态。输入框也支持 **Ctrl + V** 粘贴图片。点「查看输入」可核对最近一次发送的任务和图片。
3. 「CUA 操作」可以点击按钮、在可见的仿真终端输入指令并运行。「看屏问答」只读画面。「纯文字」不附图片。按 **Ctrl + Enter** 发送。首次视觉请求附带选中的两张图和视频本机抽取的 6 帧。后续操作使用摘要和最新仿真截图。保留附件时，下一次新任务会重新发送示教图。
4. 「停止」、**F8** 或手动接管仿真均可中断。连续操作不设固定步数上限，请注意模型用量。桌面操作默认逐步确认，确认后 3 秒内切换到目标窗口。窗口截图包含其上方遮挡内容。按 **Win + H** 使用系统听写。

Stopping cannot undo an input already sent. Do not use desktop control for unattended tasks or physical hardware. 停止无法撤回已执行的输入。请勿用于无人值守任务或实机控制。

## Build and test

Use the .NET 8 SDK from the repository root. Run the two smoke tests on an interactive Windows desktop.

```powershell
dotnet run --project windows/tests/Tests.csproj
dotnet publish windows/LivsynDive.csproj -c Release -o out
foreach ($test in '--smoke-test', '--smoke-sim') {
    $p = Start-Process .\out\LivsynDive.exe -ArgumentList $test -Wait -PassThru
    if ($p.ExitCode -ne 0) { throw "Failed $test" }
}
```

The portable tests use mock endpoints. The Windows simulation smoke test loads the local scene, captures the embedded view and samples a bundled video. It sends no API requests or desktop input. With Playwright and Chrome installed, `node windows/tests/bridge.cjs out/sim` exercises the packaged page with a simulated WebView2 message transport.
