<p align="center">
  <img src="docs/media/livsyn-cr.svg" width="308" alt="LIVSYN 灵生 · CUA 到 RUA">
</p>

<h1 align="center">CUA2RUA Harness: From Skydive to Skyline</h1>

<p align="center">让智能体看着操作员眼前的界面，控制真实的机械臂。</p>
<p align="center"><a href="README.md">English</a> &nbsp;·&nbsp; <a href="https://github.com/user-attachments/assets/6908f3c7-c92e-42c5-9541-b2abdafce9cd">完整演示 · 75 秒</a> &nbsp;·&nbsp; <a href="docs/livsyndive.zh-CN.md">安装与配置</a></p>

[Skydive](https://openai.com/index/meet-skydive/) 展示了人们如何用语音实时指导智能体操作不同的应用。[Gemini Robotics 2](https://deepmind.google/blog/gemini-robotics-2-brings-whole-body-intelligence-to-robots/) 则在探索如何让技能在不同形态的机器人之间迁移。在机器人控制台前，这两个方向有了交集。**既然智能体能学会使用各种软件，它能否也像操作员一样，通过电脑操控不同的机器人？**

这正是我们在灵生探索**通用 CUA2RUA 框架**的出发点。我们希望智能体在理解画面、规划动作和纠错上的进步，能惠及不同的机器人。比如，换一台机械臂，「右移」对应的方向和距离可能需要重新设定，但判断螺丝刀是否对准筒口，或许可以沿用同一套方法。

把螺丝刀放回筒里，拿起一瓶水。我们从这两项实机任务开始探索，想在这里和大家分享目前的发现和进展，以及仍待解决的问题。

https://github.com/user-attachments/assets/6908f3c7-c92e-42c5-9541-b2abdafce9cd

<p align="center"><sub>75 秒 &nbsp; · &nbsp; <a href="https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4">下载原画 MP4</a></sub></p>

![左侧放置螺丝刀，右侧抓取矿泉水瓶](docs/media/preview.gif)

<p align="center"><sub>01 &nbsp; 放置螺丝刀 &nbsp; · &nbsp; 02 &nbsp; 抓取矿泉水瓶</sub></p>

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

[下载 Windows 免安装版](https://github.com/LivsynRobotics/CUA2RUA-Harness/releases/tag/windows-v0.1.0-preview) · [配置与使用说明](windows/README.md#中文说明)

支持对话、窗口观察、桌面操作、Windows 听写和系统朗读。使用兼容 Chat Completions 的接口，默认每步操作前确认。建议先用空白记事本测试。

### macOS

**LivsynDive macOS 客户端**包括语音输入、本地语音合成、屏幕观察、桌面操作以及 Codex、Antigravity、DeepSeek 和 Claude 的模型适配。视频中的机器人控制台、硬件驱动和面向实机的 C2R 适配代码尚未包含在本次发布中。

使用搭载 Apple 芯片的 Mac，系统需为 macOS 14 或更高版本，并安装 Xcode 命令行工具。请先阅读[安装脚本](install.command)。脚本会下载语音模型，准备 Python 环境，在登录钥匙串中创建本地签名证书并启动应用。

```bash
git clone https://github.com/LivsynRobotics/CUA2RUA-Harness.git
cd CUA2RUA-Harness
bash install.command
```

在悬浮窗里输入「打开计算器」，即可先试用本机启动器。使用在线模型需要自己的账号和符合当前客户端要求的网络配置。详见[模型接入、权限与常见问题](docs/livsyndive.zh-CN.md)。

> [!IMPORTANT]
> 开启看屏后，屏幕截图或提取的文字可能发送给所配置的模型服务。开启电脑操作后，应用会自动执行动作。请先在不含敏感信息的普通窗口中测试。点击停止按钮，或在应用聚焦时按 **Esc**，可以中断桌面会话。已发出的指令无法撤回，这也不能替代机器人的急停。

## 下一步

一座桥也要让人看得清来路。我们希望从机械臂的每一次移动，都能回溯到界面上的一次选择，以及促成这次选择的那一帧画面。我们计划陆续开放更多 C2R 代码，逐步公开控件与机器人动作之间的映射，以及动作执行后的反馈核验逻辑。

## 许可与致谢

源码采用 [MIT 许可证](LICENSE)，保留 Freefall 贡献者的版权声明。灵生品牌素材、演示视频和配乐不在源码许可范围内。配乐为 Yara Blok 的 [《Warm Rock》](https://www.bilibili.com/video/BV1Mq6mYsEce/)。第三方客户端及语音模型遵循各自的许可条款。
