# C2R MuJoCo Scenes & 6-View Teleop Console

1:1 metric MuJoCo 3.x reconstruction of all 10 C2R Playground scenes with real rigid-body physics, articulated mechanisms, watertight CAD meshes for the vertical inline electric screwdriver & hollow tool cup, and a 6-view interactive web teleop console (`teleop.html` + `mujoco_server.py`).

## Coordinate Mapping (1:1 Metric)

C2R `scene.js` / `tasks.js` uses decimetres (`1 dm = 0.1 m`, Y-up, `+Z` toward operator). Mapped to MuJoCo's right-handed metre frame (Z-up, `-Y` toward operator):

- `X_mj = 0.30 + 0.1 * x_c2r`
- `Y_mj = -0.13 - 0.1 * z_c2r`
- `Z_mj = 0.1 * y_c2r`

Franka Emika Panda base sits at `(0, 0, 0)` and the workbench top surface lies at exact `Z = 0.0 m`.

## Scenes

| Scene ID | Group | Name | Physics & Articulation |
|---|---|---|---|
| `01_screwdriver_cup` | 实机同款 | 螺丝刀入筒 | `freejoint` vertical inline electric screwdriver (clamped in Panda gripper) + 12-wall hollow steel cup |
| `02_grasp_bottle` | 实机同款 | 抓取水瓶 | `freejoint` water bottle + 120 mm target lift site |
| `03_breakfast_egg` | 家庭 | 早餐运蛋 | `freejoint` egg + starter nest + 2-slot egg tray |
| `04_barista` | 家庭 | 咖啡师 | Two spring-damped `slide`-joint buttons (coffee / milk) |
| `05_qc_sorting` | 工厂 | 质检分拣 | `freejoint` parcel + pass/rework sorting platforms |
| `06_barrier_gear` | 工厂 | 跨线搬运 | `freejoint` 12-tooth gear + 106 mm safety barrier + assembly dock |
| `07_sample_handover` | 医院 | 样本交接 | `freejoint` sample tube + `slide`-joint receiving hand |
| `08_corridor_stop` | 医院 | 走廊急停 | `freejoint` supply box + `slide`-joint crossing nurse |
| `09_block_stack` | 经典基准 | 积木堆叠 | `freejoint` red block + 80 mm blue base block |
| `10_table_push` | 经典基准 | 桌面推块 | Low-friction `freejoint` slider + twin guide rails + target ring |

## Quick Start

```bash
# 1. Install dependencies
pip install mujoco numpy pillow

# 2. Fetch Franka Emika Panda MJCF/meshes from MuJoCo Menagerie (Apache-2.0)
bash mujoco_scenes/setup_panda_assets.sh

# 3. Launch the 6-view MuJoCo teleop console
python3 mujoco_server.py --port 8765
# Open http://127.0.0.1:8765/
```

To regenerate all 10 `scene.xml` files from parameters:

```bash
python3 mujoco_scenes/build_c2r_mujoco.py
```
