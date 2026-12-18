<p align="center">
  <img src="docs/media/livsyn-cr.svg" width="308" alt="LIVSYN 灵生 · CUA to RUA">
</p>

<h1 align="center">CUA2RUA Harness: From Skydive to Skyline</h1>

<p align="center">
  A Computer Use Agent operates a robot through the same controls a human sees.
</p>

<p align="center">
  <a href="https://github.com/user-attachments/assets/6908f3c7-c92e-42c5-9541-b2abdafce9cd">Full demo · 75 s</a> &nbsp;·&nbsp;
  <a href="#the-c2r-loop">How it works</a> &nbsp;·&nbsp;
  <a href="#run-livsyndive">Quickstart</a> &nbsp;·&nbsp;
  <a href="README.zh-CN.md">简体中文</a>
</p>

[Skydive](https://openai.com/index/meet-skydive/) shows how people can guide an agent by voice as it works across apps. [Gemini Robotics 2](https://deepmind.google/blog/gemini-robotics-2-brings-whole-body-intelligence-to-robots/) explores how skills can transfer between robots with different bodies. For us, these two fields meet at the robot operator’s console. **If an agent can learn to use new software, could it also learn to operate different robots through the interfaces people already use?**

That’s why we’re exploring a **general-purpose CUA2RUA framework** at Livsyn. We want advances in how agents interpret a scene, plan actions and correct mistakes to carry over from one robot to the next. Each arm may need its own definition of **Right**, but the same approach to judging whether a screwdriver lines up with its holder could work across many arms.

Our first experiments used a real robot arm to put away a screwdriver and pick up a bottle. Here we share what we’ve learned, what we’ve built so far and the questions that remain open.

https://github.com/user-attachments/assets/6908f3c7-c92e-42c5-9541-b2abdafce9cd

<p align="center"><sub>75 s &nbsp; · &nbsp; <a href="https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4">Download original MP4</a></sub></p>

![Place a screwdriver (left) and pick up a bottle (right)](docs/media/preview.gif)

<p align="center"><sub>01 &nbsp; Place a screwdriver &nbsp; · &nbsp; 02 &nbsp; Pick up a bottle</sub></p>

From high above, a whole city fits in a single glance. As we drift down beneath the canopy, the skyline unfolds into rooftops and windows, until a single pane of glass catches the evening sun. At the workbench, “put the screwdriver away” fits in a single breath. In the last few millimetres between the tip and the rim of the holder, there is still room for a second glance. Perhaps intelligence begins with that second glance. Even when we know where we are going, the world still has a say in how we get there.

**CUA2RUA**, or **C2R**, connects a **Computer Use Agent (CUA)** to a **Robot Use Agent (RUA)**. LivsynDive is the desktop software behind the first half of that connection. The CUA reads the operator interface and selects a control. The RUA carries out the corresponding robot action. The next camera view tells the CUA what changed.

## The C2R loop

Consider the last move before the gripper opens. The overhead view shows whether the screwdriver is centred over the holder. The side view shows how far the tip has descended. A click on **Down** only tells us which command was issued. The camera views tell us whether to keep lowering, correct the alignment, or release.

| Design choice | What it changes |
| --- | --- |
| **Use the operator's GUI** | The model chooses among visible controls such as Right, Down and Open. The robot software handles the mechanics of each move. |
| **Keep the decision cycle short** | After each action, the desktop agent requests a fresh observation. It can revise the next step as soon as feedback arrives. |
| **Make the bridge robot-specific** | Each control needs a defined direction, step size and visual check. The active camera and the robot's coordinate frame determine what a movement means. |

The goal is to reduce the time between seeing an error and choosing a correction. Model inference, screen updates and robot motion all contribute to that interval. The film uses speed changes and slow motion to show the two tasks. It is not a latency benchmark.

## Run LivsynDive

### Windows x64 · Preview

[Download LivsynDive.exe](https://github.com/LivsynRobotics/CUA2RUA-Harness/releases/tag/windows-v0.1.0-preview) · [Setup and source](windows/README.md)

The standalone Windows client supports chat, window observation and desktop actions using a compatible Chat Completions API. It uses Windows dictation and speech synthesis. Start with an empty Notepad window and keep per-step confirmation enabled.

### macOS

**Available today** · The macOS client includes voice input, local speech synthesis, screen observation, desktop actions and model adapters for Codex, Antigravity, DeepSeek and Claude. The robot console, hardware drivers and robot-specific C2R integration shown in the film are outside this release.

#### Install on Apple silicon

Use macOS 14 or later with the Xcode Command Line Tools installed. Review the [installer](install.command) before running it. It downloads speech models, prepares a Python environment, creates a local signing identity in your login keychain and launches the app.

```bash
git clone https://github.com/LivsynRobotics/CUA2RUA-Harness.git
cd CUA2RUA-Harness
bash install.command
```

1. **Try a local command.** Type `打开计算器` (“Open Calculator”) in the floating window. This checks the local launcher without a model account.
2. **Configure a provider.** Online requests require your own account and the current client's Clash Verge network check. Codex and Claude also require CC Switch. See the [provider setup guide in Chinese](docs/livsyndive.zh-CN.md#模型配置).
3. **Observe before acting.** Enable screen viewing in a non-sensitive window. Ask which controls are visible. Then enable computer control and try scrolling one page.

> [!IMPORTANT]
> Screen viewing can send screenshots or extracted text to your configured provider. Computer control executes actions automatically. Press **Esc** while the app is focused or use the stop button to interrupt the desktop session. This does not undo a command or stop a robot already in motion.

### Source guide

| Component | Entry point |
| --- | --- |
| Window, shortcuts and process coordination | [main.swift](src/main.swift) |
| Screen capture, input and text recognition | [Desktop.swift](src/Desktop.swift) · [ScreenText.swift](src/ScreenText.swift) |
| Observe, act and check again | [ui.js](src/ui.js) |
| Model routing and speech | [route.py](src/route.py) · [voice.py](src/voice.py) |

Run the desktop tests from the repository root with `/usr/bin/python3 -B tests.py` and `node test-ui.js`. They do not require a robot.

## What's next

A useful bridge has to work in both directions. A person should be able to trace a spoken request to a particular movement, then see the observation that justified the next one. We plan to release more of the C2R integration code, including the mapping between interface controls and robot actions and the checks that close the loop.

## License & credits

The [MIT license](LICENSE) covers the source code, including the original Freefall attribution. Livsyn branding, demo footage and music are excluded.
