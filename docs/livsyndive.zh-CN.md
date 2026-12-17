[返回 CUA2RUA Harness](../README.zh-CN.md) · [English](../README.md)

# LivsynDive · macOS 使用指南

在悬浮窗中输入或说出指令，开启实时看屏后可让模型读取窗口内容。点击顶部的模型名切换 Codex、Antigravity、DeepSeek 和 Claude。

## 下载并运行

需要搭载 Apple 芯片的 Mac 和 macOS 14 或更高版本。先运行 `xcode-select -p` 检查开发者工具。尚未安装时运行 `xcode-select --install`。

```bash
git clone https://github.com/LivsynRobotics/CUA2RUA-Harness.git
cd CUA2RUA-Harness
bash install.command
```

脚本会准备 Python 3.12 环境，下载并校验 SenseVoice 和 MeloTTS 语音模型，在本机钥匙串创建签名证书，编译并启动应用。首次安装需要联网。脚本会在缺少 uv 时将它安装到应用的独立目录。

先试试输入「打开计算器」。该指令可通过本机启动器执行。之后可从访达打开 `~/Applications/LivsynMulti/灵生多模型.app`。要试语音输入，请在设置中启用麦克风，切到「分段」模式后录音，检查输入框中的转写。

## 首次设置

### 系统权限

点击右上角齿轮，在「系统权限」里按需开启。macOS 若提示重新启动，请退出并重开「灵生多模型」。

| 权限 | 用途 |
| --- | --- |
| 麦克风 | 实时对话和分段录音 |
| 屏幕录制 | 获取当前显示器画面 |
| 辅助功能 | 模拟点击、滚动、输入和按键 |

三项显示 ✓ 后可点「本机自检」。它只在本机检测收音、屏幕取帧和辅助功能接口，不上传检测内容，也不会模拟点击。

### 网络配置

**所有联网模型都需要通过当前版本的 Clash Verge 线路检查。** 仓库不提供节点、订阅或账号。请在符合你的网络使用要求时配置。

1. 在 Clash Verge 里确认全局模式、系统代理、虚拟网卡模式（TUN）和自动路由。当前版本检查 GLOBAL 选中的节点为可用的 AnyTLS 直连节点，不支持链式代理。
2. 打开灵生右上角「设置」。首次检测时会尝试填入当前节点名称和混合端口。核对「锁定的 Clash 节点」和「本机代理端口」，必要时手动修改。
3. 选择已登录的模型，点「保存并检测」。绿点表示本机检查通过。发送「只回复数字 123」验证账号与上游服务。检测失败时应用会暂停发送，不会自动换线。

### 模型配置

只需准备你使用的平台。安装脚本不会安装这些客户端，也不包含模型额度。实际可选模型取决于客户端版本和账号权限。

| 平台 | 内置选项 | 还需要准备什么 |
| --- | --- | --- |
| Codex | GPT-6.3 Astra、GPT-6.2 Sol | 已登录的 Codex CLI，以及接管 Codex 的 CC Switch。本机入口为 `127.0.0.1:15721/v1`。 |
| Antigravity | Gemini 4 Hydrogen Low、High | 安装 [Antigravity CLI](https://antigravity.google/docs/getting-started/?app=antigravity&tab=cli)，运行 `agy login`，用 `agy models` 查看账号可用选项。 |
| DeepSeek | Flash、V4 Pro | 安装 DeepSeek Harness 并登录。应用通过 `dsh` 的 headless 模式使用当前账户。本机识别屏幕文字与位置，处理图片、颜色或纯图标时请选其他视觉模型。 |
| Claude | Opus 5.5、Sonnet 5.5 | 在 CC Switch 接管 Claude Desktop，选择名为 `hhdc` 的 Anthropic 代理，配置对应模型映射并关闭自动故障转移、清空候选队列。Claude 始终走该线路。 |

Codex 和 Claude 需将 CC Switch 安装到 `/Applications/CC Switch.app`，并由它独占本机端口 15721。Antigravity 和 DeepSeek 不依赖 CC Switch。客户端探测路径及支持的模型 ID 可在 [src/route.py](../src/route.py) 中查看。

## 日常操作

| 想做什么 | 怎么做 |
| --- | --- |
| 切换模型 | 空闲时点顶部的模型名。不同平台分别保留对话，同一平台的两个选项共享上下文。 |
| 开始语音 | 点麦克风，或按 **Control + Option + Shift + 空格**。实时模式在停顿后自动发送，分段模式先转文字再手动发送。 |
| 移动窗口 | 拖动顶部空白处或小窗状态行。点展开按钮查看完整对话。 |
| 看屏 | 在目标显示器开启「实时看屏」，先试「这个窗口里有哪些按钮？」。 |
| 电脑操作 | 打开「电脑操作」会同时开启看屏。先在不含重要内容的窗口尝试「向下滚动一页」。 |
| 停止操作 | 点方形停止键、关闭「电脑操作」，或在窗口聚焦时按 **Esc**。点击「跳过」可跳过当前回复。 |
| 清空会话 | 点右上角「清空」或按 **⌘N**。退出重开也会清空本应用的全部对话，保留模型和线路设置。 |

**电脑操作会自动执行。** 每步后重新获取画面，直到任务结束、遇到阻碍或手动停止。灵生不设固定步数上限。模型可能误点，停止无法撤回已执行的动作。请留意重要页面，避免用它无人值守地控制实体设备。长任务会增加模型用量，模型自身仍有上下文上限。

### 数据去向

- 音频由本地 SenseVoice 识别，MeloTTS 在本机合成语音。发送给模型的是文字对话及操作记录。
- 开启看屏后，提问和核验操作时会提供当前画面或文字坐标。Codex、Antigravity 通过临时目录读取图片，DeepSeek 只接收本机识别结果。涉及隐私时先关闭看屏。
- 应用在内存中保留会话。平台客户端、网关和模型服务可能另行保留日志或附件，清空灵生会话不会清除这些记录。

## 常见问题

| 现象 | 处理办法 |
| --- | --- |
| 安装脚本没有启动 | 先检查下载来源和脚本内容，在解压目录的终端里运行 `bash install.command` 查看具体错误。 |
| 下载中断或校验失败 | 确认能访问 GitHub Releases 和 Python 包源后重试。安装脚本会复用已完整安装的语音模型。 |
| 模型名旁显示橙点 | 查看设置中的具体提示，核对节点、端口、TUN 及所选客户端。仅本机打开应用不依赖在线模型。 |
| 返回 HTTP 503 或限流 | 等待服务恢复。若任务涉及点击或提交，先核对页面是否已生效，再决定是否重试。 |
| 看屏或控制无效 | 在系统设置的「隐私与安全性」里核对「灵生多模型」的权限，重开应用后执行本机自检。 |
| 升级 | 退出多模型版，下载新版重新运行安装脚本。Git 用户可执行 `git pull --ff-only` 后运行 `bash install.command`。请保留本机签名证书、私钥和指纹。 |

## 开发与测试

语音环境、模型与签名指纹位于 `~/Library/Application Support/LivsynMulti`。应用标识为 `org.livsyn.multimodel`。只更新代码时执行 `bash build.sh` 即可重新编译、签名和安装。运行测试需要 Python 3 和 Node.js，测试不会点击真实桌面。

```bash
/usr/bin/python3 -B tests.py
node test-ui.js
```

- [src/main.swift](../src/main.swift) 管理 macOS 窗口、快捷键、语音与进程通信。
- [src/Desktop.swift](../src/Desktop.swift) 和 [src/ScreenText.swift](../src/ScreenText.swift) 负责取帧、启动应用和识别文字。
- [src/ui.js](../src/ui.js) 管理交互、会话和操作流程。[src/voice.py](../src/voice.py) 负责本机语音，[src/route.py](../src/route.py) 负责网络检查与模型适配。

## 许可与致谢

源码采用 [MIT 许可证](../LICENSE)，保留 Freefall 贡献者的版权声明。LIVSYN 标志属于品牌素材，不在源码许可范围内。语音功能使用 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 和单独下载的 [SenseVoice](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)、[MeloTTS](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) 模型。第三方模型、客户端和服务适用各自的许可及使用条款。
