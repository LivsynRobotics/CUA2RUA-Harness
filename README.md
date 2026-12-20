<p align="center">
  <img src="docs/media/livsyn-cr.svg" width="308" alt="LIVSYN 灵生 · CUA to RUA">
</p>

<h1 align="center">CUA2RUA Harness: From Skydive to Skyline</h1>

<p align="center">
  Show LivsynDive a task. Watch it write commands in the robot console, run them and correct its next move.
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4">Full film · 2:49</a> &nbsp;·&nbsp;
  <a href="#simulation-demos">Simulation demos</a> &nbsp;·&nbsp;
  <a href="#run-livsyndive">Quickstart</a> &nbsp;·&nbsp;
  <a href="README.zh-CN.md">简体中文</a>
</p>

[Skydive](https://openai.com/index/meet-skydive/) shows how people can guide an agent by voice as it works across apps. [Gemini Robotics 2](https://deepmind.google/blog/gemini-robotics-2-brings-whole-body-intelligence-to-robots/) explores how skills can transfer between robots with different bodies. For us, these two fields meet at the robot operator’s console. **If an agent can learn to use new software, could it also learn to operate different robots through the interfaces people already use?**

That’s why we’re exploring a **general-purpose CUA2RUA framework** at Livsyn. We want advances in how agents interpret a scene, plan actions and correct mistakes to carry over from one robot to the next. Each arm may need its own definition of **Right**, but the same approach to judging whether a screwdriver lines up with its holder could work across many arms.

## Four demos in 2:49

[![CUA2RUA Harness — watch the complete film](docs/media/film.jpg)](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4)

<p align="center"><a href="https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/cua2rua.mp4">▶ Full film with music · 2:49 · MP4</a></p>

### 01–02 · Real arm · 0:00–1:00

![Place a screwdriver (left) and pick up a bottle (right)](docs/media/preview.gif)

The overhead camera shows whether the screwdriver tip is inside the rim. The side view shows when to release. In the bottle pickup, those same views help the operator judge when to close the gripper.

## Simulation demos

### 03 · Teach the screwdriver placement · [1:00–1:34 ↗](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/screwdriver.mp4)

[![Initial and goal frames, a teaching video and terminal execution in the six-view simulator](docs/media/screwdriver.webp)](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/screwdriver.mp4)

Drop the **start image, goal image and demonstration video** into the assistant on the right. LivsynDive reads the example, clicks **CUA Terminal**, types a short program and clicks **Run**. Compare the tip against the rim in the live views before the gripper opens. The simulator scores where the screwdriver lands.

### 04 · RoboDojo-inspired key handoff and insertion · [1:34–2:45 ↗](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/key-handoff.mp4)

[![Right gripper picks up the key, hands it to the left and corrects the approach to the lock](docs/media/key-handoff.webp)](https://raw.githubusercontent.com/LivsynRobotics/CUA2RUA-Harness/main/docs/media/key-handoff.mp4)

The right arm picks up the key and hands it to the left. At **2:31**, the film zooms in on the wrist camera and execution log. The agent revises its approach in the terminal, backing up 10 mm before lowering 30 mm.

```text
left_arm()
step(10)
backward(1)
down(3)
```

This excerpt assumes the left gripper already holds the key above the lock. The film ends at **insertion confirmed**. The full interactive task also requires a clockwise turn.

## Try a demonstration

1. Open **Simulation** (仿真 on macOS, 仿真与示教 on Windows) and choose **C2R · 01** or **RoboDojo · 11**. The workspace includes 10 C2R scenes and two practice tasks each for RoboDojo and LIBERO. The practice scenes are C2R adaptations. The original dataset replays are separate references.
2. Open **素材文件夹**, then drag the matching task folder or its TXT, two images and MP4 into the chat. In **CUA 操作**, try *“Use the demonstration to plan the move. Write the commands in CUA Terminal, run them, then check the camera views and adjust.”*
3. Follow the live camera views and terminal log. The agent can also use the teleoperation buttons directly. Click inside the simulator to take over, or press **Stop**. Manual practice works without a model account.

**What the model sees.** The first visual request includes selected reference images, six frames sampled locally from the video and the live simulator screenshot. Later steps use a short summary and fresh screenshots. The original MP4 stays local. The agent gets the control vocabulary and sees the same RGB console as the operator. Hidden object poses and reference action arrays are excluded.

**What runs.** The [terminal](sim/sim/program.js) accepts a small movement language, one command per line. [Screen input](sim/sim/screen.js) requires a click on the visible editor before typing. The terminal cannot execute operating system commands.

From high above, a whole city fits in a single glance. As we drift down beneath the canopy, the skyline unfolds into rooftops and windows, until a single pane of glass catches the evening sun. At the workbench, “put the screwdriver away” fits in a single breath. In the last few millimetres between the tip and the rim of the holder, there is still room for a second glance. Perhaps intelligence begins with that second glance. Even when we know where we are going, the world still has a say in how we get there.

**CUA2RUA**, or **C2R**, connects a **Computer Use Agent (CUA)** to a **Robot Use Agent (RUA)**. LivsynDive is the desktop software behind the first half of that connection. The CUA reads the operator interface and selects a control. The RUA carries out the corresponding robot action. The next camera view tells the CUA what changed.

## The C2R loop

Consider the last move before the gripper opens. The overhead view shows whether the screwdriver is centred over the holder. The side view shows how far the tip has descended. A click on **Down** only tells us which command was issued. The camera views tell us whether to keep lowering, correct the alignment, or release.

| Design choice | What it changes |
| --- | --- |
| **Use the operator's GUI** | The model chooses among visible controls such as Right, Down and Open. The robot software handles the mechanics of each move. |
| **Keep the decision cycle short** | After each action, the desktop agent requests a fresh observation. It can revise the next step as soon as feedback arrives. |
| **Make the bridge robot-specific** | Each control needs a defined direction, step size and visual check. The active camera and the robot's coordinate frame determine what a movement means. |

The goal is to reduce the time between seeing an error and choosing a correction. Model inference, screen updates and robot motion all contribute to that interval. The film uses speed changes and slow motion. Measure latency on a live run.

## Run LivsynDive

### Windows x64 · Preview

[Download the Windows x64 ZIP](https://github.com/LivsynRobotics/CUA2RUA-Harness/releases/download/windows-v2.5.0-preview/LivsynDive-win-x64.zip) · [Setup, checksums and tests](windows/README.md)

Extract the entire folder and run `LivsynDive.exe`. The simulation requires WebView2 Runtime. Configure a vision-capable Chat Completions, Responses or Messages endpoint for guided operation. Windows uses system dictation and speech synthesis.

### macOS

The macOS app includes local speech, desktop control and the same simulator. Choose Claude via the configured hhdc gateway or Codex via ChatGPT login. Physical robot drivers and the real hardware console are outside this release.

#### Install on Apple silicon

Use macOS 14 or later with the Xcode Command Line Tools installed. Review the [installer](install.command) before running it. It downloads speech models, prepares a Python environment, creates a local signing identity in your login keychain and launches the app.

```bash
git clone https://github.com/LivsynRobotics/CUA2RUA-Harness.git
cd CUA2RUA-Harness
bash install.command
```

1. **Try a local command.** Type `打开计算器` (“Open Calculator”) in the floating window. This checks the local launcher without a model account.
2. **Configure a provider.** Online requests require your own account and the current client's Clash Verge network check. Claude also requires CC Switch. See the [provider setup guide in Chinese](docs/livsyndive.zh-CN.md#模型配置).
3. **Observe before acting.** Enable screen viewing in a non-sensitive window. Ask which controls are visible. Then enable computer control and try scrolling one page.

> [!IMPORTANT]
> Screen viewing can send screenshots or extracted text to your configured provider. Computer control executes actions automatically. Press **Esc** while the app is focused or use the stop button to interrupt the desktop session. This does not undo a command or stop a robot already in motion.

### Source guide

| Component | Entry point |
| --- | --- |
| Window, shortcuts and process coordination | [main.swift](src/main.swift) |
| Screen capture and input | [Desktop.swift](src/Desktop.swift) |
| Teaching and simulation | [demo.js](src/demo.js) · [Simulation.swift](src/Simulation.swift) · [Windows workspace](windows/Workspace.cs) |
| Observe, act and check again | [ui.js](src/ui.js) |
| Model routing and speech | [route.py](src/route.py) · [voice.py](src/voice.py) |

Run the desktop tests from the repository root with `/usr/bin/python3 -B tests.py` and `node test-ui.js`. They do not require a robot.

Run `node sim/sim/check.mjs` to check all 14 tasks. See [simulator credits](sim/sim/NOTICE.md) and [teaching assets](sim/data/NOTICE.md) for asset provenance and licenses.

## License & credits

The [MIT license](LICENSE) covers the source code, including the original Freefall attribution. Livsyn branding, demo footage and music are excluded. Music by Yara Blok, [Warm Rock](https://www.bilibili.com/video/BV1Mq6mYsEce/).
