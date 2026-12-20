<p align="center">
  <img src="docs/media/livsyn-cr.svg" width="308" alt="LIVSYN 灵生 · CUA 到 RUA">
</p>

<h1 align="center">CUA2RUA Harness: From Skydive to Skyline</h1>

<p align="center">给灵生看一段示教，观察它如何在仿真终端写代码、运行，再根据画面纠偏。</p>
<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <a href="https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4">完整演示 · 2 分 49 秒</a> &nbsp;·&nbsp; <a href="#仿真演示">仿真演示</a> &nbsp;·&nbsp; <a href="#运行-livsyndive">安装与配置</a></p>

[Skydive](https://openai.com/index/meet-skydive/) 展示了人们如何用语音实时指导智能体操作不同的应用。[Gemini Robotics 2](https://deepmind.google/blog/gemini-robotics-2-brings-whole-body-intelligence-to-robots/) 则在探索如何让技能在不同形态的机器人之间迁移。在机器人控制台前，这两个方向有了交集。**既然智能体能学会使用各种软件，它能否也像操作员一样，通过电脑操控不同的机器人？**

这正是我们在灵生探索**通用 CUA2RUA 框架**的出发点。我们希望智能体在理解画面、规划动作和纠错上的进步，能惠及不同的机器人。比如，换一台机械臂，「右移」对应的方向和距离可能需要重新设定，但判断螺丝刀是否对准筒口，或许可以沿用同一套方法。

## 2 分 49 秒，四个任务片段

[![观看 CUA2RUA Harness 完整演示](docs/media/film.jpg)](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4)

<p align="center"><a href="https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4">▶ 观看完整版 · 2 分 49 秒 · MP4 原画含配乐</a></p>

### 01–02 · 真机螺丝刀入筒与抓水瓶 · 0:00–1:00

![左侧放置螺丝刀，右侧抓取矿泉水瓶](docs/media/preview.gif)

俯视画面用来判断刀尖与筒口的相对位置，侧视画面用来判断何时松手。抓水瓶时，同样的两个视角帮助判断何时合拢夹爪。

## 仿真演示

### 03 · 跟着示教学螺丝刀入筒 · [1:00–1:34 ↗](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/screwdriver.mp4)

[![在右侧提供示教，灵生在终端输入指令、运行并松爪](docs/media/screwdriver.webp)](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/screwdriver.mp4)

把**初态图、终态图和示教视频**拖入右侧对话框。灵生观察示例后，点击 **CUA 终端**，在编辑区输入控制代码，再点击「运行」。松手前，可以从六路实时画面核对刀尖与筒口的位置。螺丝刀落在筒内即算成功。

### 04 · RoboDojo 双臂交接钥匙与插入纠偏 · [1:34–2:45 ↗](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/key-handoff.mp4)

[![右臂抓住钥匙，交给左臂，结合腕部画面和终端日志修正插入位置](docs/media/key-handoff.webp)](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/key-handoff.mp4)

右臂夹起钥匙，交给左臂。**从 2:31 开始**，画面放大了腕部相机和执行日志。灵生修改终端代码，让左臂先后退 10 毫米，再下降 30 毫米。

```text
left_arm()
step(10)
backward(1)
down(3)
```

这四行代码用于左臂已经接住钥匙、位于锁孔上方的阶段。片中可以看到仿真反馈「已插入」。完整练习还要求继续顺时针转锁，影片到插入确认为止。

## 自己试一次

1. 打开「仿真」（Windows 端为「仿真与示教」），选择 **C2R · 01** 或 **RoboDojo · 11**。工作区共 14 个场景，包含 10 个 C2R 任务，以及 RoboDojo、LIBERO 各 2 个改编练习。数据集原始回放与可操作仿真分开显示。
2. 点「素材文件夹」，把对应的任务文件夹或其中的 TXT、两张图片和 MP4 拖进右侧对话框。选择 **CUA 操作**，试着说「参考示教，在 CUA 终端写代码并运行。根据相机画面和日志检查结果，有偏差就调整。」
3. 观察画面和执行记录。灵生也可以直接点击遥操作按钮。点击仿真区即可接管，或点「停止」中断。手动练习无需模型账号。

**模型能看到什么？** 首步发送你选中的示教图、视频在本机抽取的 6 帧和当前仿真截图。后续步骤带上摘要和新的截图，原视频留在本机。模型拿到的是控件说明和操作员可见的 RGB 界面，无法直接读取隐藏物体位姿或参考动作数组。

**终端能执行什么？** [仿真终端](sim/sim/program.js)每行接受一条运动指令。[界面输入模块](sim/sim/screen.js)要求先点击可见编辑区才能输入。终端无法执行操作系统命令。

在高空，一眼便能望尽一座城。降落伞张开，我们缓缓下降。远处那道天际线渐渐有了屋檐，有了窗，直到一扇窗接住了夕阳。工作台前，「把螺丝刀放好」一口气就能说完。刀尖与筒口之间，只剩几毫米，却还容得下再看一眼。或许，智能就始于这多看的一眼。我们已有了方向，眼前的世界依然来得及改写下一步。

**CUA2RUA，简称 C2R**，连接了两类智能体。计算机使用智能体（Computer Use Agent，CUA）通过 LivsynDive 观察操作界面，选择并点击控件。机器人使用智能体（Robot Use Agent，RUA）执行对应的动作。新的相机画面再回到 CUA，成为下一次决策的依据。

## 从一次点击到一次纠偏

以松开夹爪前的最后一次调整为例。俯视画面能看出刀尖是否对准筒口，侧视画面能看出刀杆已经下降了多少。点击「下降」只说明指令已经发出。接下来该继续下降、向右微调，还是松开夹爪，要看两个视角里发生了什么。

| 设计 | 对操作的影响 |
| --- | --- |
| **让 CUA 操作机器人界面** | 模型从「右移」「下降」「松开」等可见操作中做选择，具体运动由机器人端执行。GUI 将复杂控制收敛到一组明确的动作。 |
| **缩短观察与决策之间的等待** | 每次操作后重新获取画面。反馈一到，模型就能根据新的位置修正下一步，减少沿用旧画面连续操作的风险。 |
| **针对机器人做精确适配** | 找到按钮只是第一步。C2R 还要明确按钮对应哪个坐标系、每次移动多远，以及应从哪个视角判断动作是否到位。 |

我们希望缩短从发现偏差到做出修正的时间。实际响应取决于模型推理、画面刷新和机器人执行。演示视频包含加速与慢放，不能用来推断实时响应频率。

## 运行 LivsynDive

### Windows x64 预览版

[下载 Windows x64 压缩包](https://github.com/LivsynRobotics/CUA2RUA-Harness/releases/download/windows-v2.5.0-preview/LivsynDive-win-x64.zip) · [配置和测试说明](windows/README.md#中文说明)

完整解压后运行 `LivsynDive.exe`。仿真需要 WebView2 Runtime。使用模型时，填写支持图片输入的 Chat Completions、Responses 或 Messages 接口。听写和朗读使用 Windows 系统功能。

### macOS

macOS 版提供本地语音、桌面控制和同一套仿真工作区。Claude 通过 hhdc 转发，Codex 使用本机 ChatGPT 登录。实机驱动和真机控制台未随仓库发布。

使用搭载 Apple 芯片的 Mac，系统需为 macOS 14 或更高版本，并安装 Xcode 命令行工具。请先阅读[安装脚本](install.command)。脚本会下载语音模型，准备 Python 环境，在登录钥匙串中创建本地签名证书并启动应用。

```bash
git clone https://github.com/LivsynRobotics/CUA2RUA-Harness.git
cd CUA2RUA-Harness
bash install.command
```

在悬浮窗里输入「打开计算器」，即可先试用本机启动器。使用在线模型需要自己的账号和符合当前客户端要求的网络配置。详见[模型接入、权限与常见问题](docs/livsyndive.zh-CN.md)。

> [!IMPORTANT]
> 开启看屏后，屏幕截图或提取的文字可能发送给所配置的模型服务。开启电脑操作后，应用会自动执行动作。请先在不含敏感信息的普通窗口中测试。点击停止按钮，或在应用聚焦时按 **Esc**，可以中断桌面会话。已发出的指令无法撤回，这也不能替代机器人的急停。

在仓库根目录运行 `node sim/sim/check.mjs` 可检查全部 14 个任务。素材来源和许可见[仿真组件说明](sim/sim/NOTICE.md)及[示教素材说明](sim/data/NOTICE.md)。

## 许可与致谢

源码采用 [MIT 许可证](LICENSE)，保留 Freefall 贡献者的版权声明。灵生品牌素材、演示视频和配乐不在源码许可范围内。配乐为 Yara Blok 的 [《Warm Rock》](https://www.bilibili.com/video/BV1Mq6mYsEce/)。第三方客户端及语音模型遵循各自的许可条款。
