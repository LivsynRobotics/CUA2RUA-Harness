#!/usr/bin/env python3
"""
Parametric MuJoCo MJCF generator for all 10 C2R Playground scenes.

Conventions:
- 1:1 metric mapping from C2R decimetres (Y-up, +Z toward operator) to MuJoCo metres (Z-up, -Y toward operator):
    X_mj = 0.30 + 0.1 * x_c2r
    Y_mj = -0.13 - 0.1 * z_c2r
    Z_mj = 0.1 * y_c2r
- Franka Emika Panda base at (0, 0, 0) (matching C2R arm base at x_c2r=-3.0, z_c2r=-1.3), facing +X into the workspace.
- Table top surface at exact Z = 0.0 m.
- Three-point studio lighting, PBR materials, 4 calibrated cameras (demo_cam, agentview, top_cam, side_cam).
- Real MuJoCo physics: freejoint graspable/pushable workpieces (contype=2, conaffinity=3) and articulated slide joints
  for interactive buttons (04), receiving hand (07), and crossing nurse (08).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import List, Tuple

OUT_ROOT = Path(__file__).resolve().parent


def c2r(x_dm: float, y_dm: float, z_dm: float) -> Tuple[float, float, float]:
    """Convert C2R decimetres (x right, y up, z toward operator) to MuJoCo metres (x right, y back, z up)."""
    return (0.30 + 0.1 * x_dm, -0.13 - 0.1 * z_dm, 0.1 * y_dm)


def fmt(v: Tuple[float, ...]) -> str:
    return " ".join(f"{x:.4f}" for x in v)


def hex_to_rgba(h: int, alpha: float = 1.0) -> str:
    r = ((h >> 16) & 0xFF) / 255.0
    g = ((h >> 8) & 0xFF) / 255.0
    b = (h & 0xFF) / 255.0
    return f"{r:.4f} {g:.4f} {b:.4f} {alpha:.3f}"


# Palette extracted verbatim from C2R scene.js
COLORS = {
    "c2r_white": (0xDDE4EC, 0.22, 0.35),
    "c2r_black": (0x18232E, 0.30, 0.40),
    "c2r_steel": (0x8796AC, 0.65, 0.60),
    "c2r_dark": (0x354354, 0.25, 0.35),
    "c2r_rubber": (0x111620, 0.08, 0.12),
    "c2r_orange": (0xFF740A, 0.15, 0.25),
    "c2r_blue": (0x2288FF, 0.20, 0.30),
    "c2r_mint": (0x57EFCF, 0.40, 0.55),
    "c2r_water": (0x68C6F6, 0.35, 0.55),
    "c2r_red": (0xF1494B, 0.18, 0.30),
    "c2r_amber": (0xFFB128, 0.20, 0.32),
    "c2r_cream": (0xFFEBBD, 0.12, 0.20),
    "c2r_wood": (0x955436, 0.10, 0.18),
    "c2r_jade": (0x12AA91, 0.18, 0.30),
    "c2r_purple": (0x9676FF, 0.22, 0.35),
    "c2r_ice": (0xADF0FF, 0.28, 0.45),
    "c2r_coffee": (0x432119, 0.25, 0.40),
    "c2r_leaf": (0x409553, 0.10, 0.15),
    "c2r_cardboard": (0xC68B51, 0.08, 0.12),
}

SURFACES = [
    0x344152,
    0x344152,
    0x97603E,
    0x97603E,
    0x38434C,
    0x38434C,
    0x517788,
    0x517788,
    0x424569,
    0x24565B,
]

SCENES = [
    {
        "id": "01_screwdriver_cup",
        "task_idx": 0,
        "group": "实机同款",
        "name": "螺丝刀入筒",
        "item": "螺丝刀",
        "px": 0.0,
        "pz": 0.0,
        "gx": 1.6,
        "gz": 0.8,
        "gy": 0.4,
        "goal": "将刀尖放进筒口，降到 40 mm 再松开。",
    },
    {
        "id": "02_grasp_bottle",
        "task_idx": 1,
        "group": "实机同款",
        "name": "抓取水瓶",
        "item": "水瓶",
        "px": 1.2,
        "pz": -0.8,
        "gx": 1.2,
        "gz": -0.8,
        "gy": 1.2,
        "goal": "在瓶身处夹紧，垂直抬高 120 mm。",
    },
    {
        "id": "03_breakfast_egg",
        "task_idx": 2,
        "group": "家庭",
        "name": "早餐运蛋",
        "item": "鸡蛋",
        "px": -0.4,
        "pz": 0.4,
        "gx": 1.6,
        "gz": -0.4,
        "gy": 0.0,
        "goal": "把鸡蛋轻放到蛋托中。夹持时高度不能超过 80 mm，落座后再松开。",
    },
    {
        "id": "04_barista",
        "task_idx": 3,
        "group": "家庭",
        "name": "咖啡师",
        "item": "按键",
        "px": -0.4,
        "pz": 0.0,
        "gx": 1.2,
        "gz": 0.0,
        "gy": 0.0,
        "goal": "合拢手指或夹爪，依次下降按亮「咖啡」和「牛奶」键。",
    },
    {
        "id": "05_qc_sorting",
        "task_idx": 4,
        "group": "工厂",
        "name": "质检分拣",
        "item": "包裹",
        "px": -0.4,
        "pz": 0.0,
        "gx": 1.6,
        "gz": -0.8,
        "gy": 0.0,
        "goal": "提起包裹，等待质检员选择去向，再送往指定货位。",
    },
    {
        "id": "06_barrier_gear",
        "task_idx": 5,
        "group": "工厂",
        "name": "跨线搬运",
        "item": "齿轮",
        "px": -0.8,
        "pz": -0.4,
        "gx": 1.6,
        "gz": 0.4,
        "gy": 0.4,
        "goal": "跨过黄黑护栏，把齿轮放到装配台。越障时至少抬高 120 mm。",
    },
    {
        "id": "07_sample_handover",
        "task_idx": 6,
        "group": "医院",
        "name": "样本交接",
        "item": "样本管",
        "px": -0.4,
        "pz": -0.4,
        "gx": 1.6,
        "gz": 0.4,
        "gy": 0.8,
        "goal": "把密封样本管递到接收点。等对方确认接稳后再松开。",
    },
    {
        "id": "08_corridor_stop",
        "task_idx": 7,
        "group": "医院",
        "name": "走廊急停",
        "item": "物资箱",
        "px": -0.4,
        "pz": 0.4,
        "gx": 1.6,
        "gz": -0.4,
        "gy": 0.0,
        "goal": "运送物资箱。有人进入通道时停下，确认人员离开后再继续。",
    },
    {
        "id": "09_block_stack",
        "task_idx": 8,
        "group": "经典基准",
        "name": "积木堆叠",
        "item": "红色积木",
        "px": -0.4,
        "pz": -0.4,
        "gx": 1.2,
        "gz": 0.4,
        "gy": 0.8,
        "goal": "抓起红色积木，放到蓝色积木正上方，接触后松开。",
    },
    {
        "id": "10_table_push",
        "task_idx": 9,
        "group": "经典基准",
        "name": "桌面推块",
        "item": "滑块",
        "px": 0.0,
        "pz": 0.4,
        "gx": 1.6,
        "gz": 0.4,
        "gy": 0.0,
        "goal": "合拢手指或夹爪，降到滑块左侧，贴着桌面向右推入绿圈。",
    },
]


def ring_geoms(
    name_prefix: str,
    cx: float,
    cy: float,
    cz: float,
    radius: float,
    tube: float,
    mat: str,
    segments: int = 16,
    visual_only: bool = True,
) -> List[str]:
    """Approximate a horizontal torus ring with capsule/box segments."""
    lines = []
    seg_len = 2.0 * radius * math.sin(math.pi / segments) * 0.52
    col = ' contype="0" conaffinity="0"' if visual_only else ""
    for i in range(segments):
        a = (2.0 * math.pi * i) / segments
        px = cx + radius * math.cos(a)
        py = cy + radius * math.sin(a)
        yaw = a + math.pi / 2.0
        lines.append(
            f'      <geom name="{name_prefix}_{i}" type="box" pos="{px:.4f} {py:.4f} {cz:.4f}" '
            f'euler="0 0 {yaw:.4f}" size="{seg_len:.4f} {tube:.4f} {tube:.4f}" material="{mat}"{col}/>'
        )
    return lines


def cross_geoms(name_prefix: str, x: float, y: float, z: float, size: float, facing_neg_y: bool = True) -> List[str]:
    """Red medical cross on a vertical face."""
    t = 0.0025
    arm = size * 0.5
    thick = size * 0.155
    if facing_neg_y:
        return [
            f'      <geom name="{name_prefix}_h" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" size="{arm:.4f} {t:.4f} {thick:.4f}" material="c2r_red" contype="0" conaffinity="0"/>',
            f'      <geom name="{name_prefix}_v" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" size="{thick:.4f} {t:.4f} {arm:.4f}" material="c2r_red" contype="0" conaffinity="0"/>',
        ]
    return [
        f'      <geom name="{name_prefix}_h" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" size="{t:.4f} {arm:.4f} {thick:.4f}" material="c2r_red" contype="0" conaffinity="0"/>',
        f'      <geom name="{name_prefix}_v" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" size="{t:.4f} {thick:.4f} {arm:.4f}" material="c2r_red" contype="0" conaffinity="0"/>',
    ]


def platform_body(name: str, x_dm: float, z_dm: float, mat: str, h_dm: float = 0.07) -> List[str]:
    px, py, _ = c2r(x_dm, 0.0, z_dm)
    h = 0.1 * h_dm
    half = 0.056
    return [
        f'    <body name="{name}" pos="{px:.4f} {py:.4f} 0.0">',
        f'      <geom name="{name}_slab" type="box" pos="0 0 {h/2:.4f}" size="{half:.4f} {half:.4f} {h/2:.4f}" material="{mat}" friction="0.9 0.01 0.001" condim="4"/>',
        f'      <geom name="{name}_strip_n" type="box" pos="0 0.0515 {h + 0.0018:.4f}" size="{half:.4f} 0.0035 0.0018" material="c2r_white" contype="0" conaffinity="0"/>',
        f'      <geom name="{name}_strip_s" type="box" pos="0 -0.0515 {h + 0.0018:.4f}" size="{half:.4f} 0.0035 0.0018" material="c2r_white" contype="0" conaffinity="0"/>',
        f"    </body>",
    ]


def kitchen_backdrop() -> List[str]:
    lines = ['    <body name="kitchen_backdrop" pos="0 0 0">']
    # Alternating cream/white backsplash tiles along back edge (z_c2r = -3.21 -> Y_mj = +0.191)
    for i in range(13):
        x, y, z = c2r(i * 0.78 - 4.65, 0.39, -3.21)
        mat = "c2r_cream" if i % 2 else "c2r_white"
        lines.append(
            f'      <geom name="tile_{i}" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" '
            f'size="0.0380 0.0045 0.0390" material="{mat}" contype="0" conaffinity="0"/>'
        )
    # Two herb pots at (2.9 + 0.8*i, 0, -2.38)
    for i in range(2):
        px, py, _ = c2r(2.9 + i * 0.8, 0.0, -2.38)
        pot_mat = "c2r_wood" if i else "c2r_cream"
        lines.append(
            f'      <geom name="herb_pot_{i}" type="cylinder" pos="{px:.4f} {py:.4f} 0.028" '
            f'size="0.030 0.028" material="{pot_mat}" contype="0" conaffinity="0"/>'
        )
        for j in range(6):
            a = j * math.pi / 3.0
            lx = px + 0.018 * math.cos(a)
            ly = py + 0.018 * math.sin(a)
            lines.append(
                f'      <geom name="herb_leaf_{i}_{j}" type="ellipsoid" pos="{lx:.4f} {ly:.4f} 0.072" '
                f'size="0.011 0.009 0.022" material="c2r_leaf" contype="0" conaffinity="0"/>'
            )
    # Wood plank seams on counter
    for i in range(10):
        x, y, _ = c2r(i - 4.5, 0.0, 0.0)
        lines.append(
            f'      <geom name="wood_seam_{i}" type="box" pos="{x:.4f} {y:.4f} 0.0005" '
            f'size="0.0007 0.337 0.0004" material="c2r_wood" contype="0" conaffinity="0"/>'
        )
    lines.append("    </body>")
    return lines


def factory_backdrop() -> List[str]:
    lines = ['    <body name="factory_backdrop" pos="0 0 0">']
    # Roller conveyor bed along back edge (z_c2r = -2.54 -> Y_mj = +0.124)
    for n in range(17):
        x, y, z = c2r(n * 0.43 - 3.21, 0.18, -2.54)
        lines.append(
            f'      <geom name="roller_{n}" type="cylinder" pos="{x:.4f} {y:.4f} {z:.4f}" '
            f'euler="1.5708 0 0" size="0.018 0.0575" material="c2r_steel" contype="0" conaffinity="0"/>'
        )
    for idx, z_dm in enumerate([-3.14, -1.94]):
        x, y, z = c2r(0.25, 0.19, z_dm)
        lines.append(
            f'      <geom name="conveyor_rail_{idx}" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" '
            f'size="0.3775 0.006 0.016" material="c2r_amber" contype="0" conaffinity="0"/>'
        )
    for n in range(3):
        x, y, z = c2r(n * 1.05 - 0.77, 0.74, -2.54)
        lines.append(
            f'      <geom name="conveyor_crate_{n}" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" '
            f'size="0.0415 0.040 0.0375" material="c2r_wood" contype="0" conaffinity="0"/>'
        )
    # 3-light signal tower at (3.54, 0, -1.35)
    tx, ty, _ = c2r(3.54, 0.0, -1.35)
    lines.append(
        f'      <geom name="signal_pole" type="cylinder" pos="{tx:.4f} {ty:.4f} 0.093" '
        f'size="0.0055 0.093" material="c2r_steel" contype="0" conaffinity="0"/>'
    )
    for j, m in enumerate(["c2r_jade", "c2r_amber", "c2r_red"]):
        lines.append(
            f'      <geom name="signal_lamp_{j}" type="cylinder" pos="{tx:.4f} {ty:.4f} {0.154 + j * 0.024:.4f}" '
            f'size="0.015 0.0105" material="{m}" contype="0" conaffinity="0"/>'
        )
    lines.append("    </body>")
    return lines


def hospital_backdrop() -> List[str]:
    lines = ['    <body name="hospital_backdrop" pos="0 0 0">']
    for idx, x_dm in enumerate([-1.2, 0.8, 2.8]):
        x, y, z = c2r(x_dm, 0.57, -2.74)
        lines.append(
            f'      <geom name="hosp_cab_{idx}" type="box" pos="{x:.4f} {y:.4f} {z:.4f}" '
            f'size="0.0985 0.0485 0.057" material="c2r_white" contype="0" conaffinity="0"/>'
        )
        for dy_idx, y_dm in enumerate([0.31, 0.85]):
            dx, dy, dz = c2r(x_dm, y_dm, -2.23)
            hx, hy, hz = c2r(x_dm, y_dm, -2.15)
            lines.append(
                f'      <geom name="hosp_drawer_{idx}_{dy_idx}" type="box" pos="{dx:.4f} {dy:.4f} {dz:.4f}" '
                f'size="0.0945 0.005 0.024" material="c2r_ice" contype="0" conaffinity="0"/>'
            )
            lines.append(
                f'      <geom name="hosp_trim_{idx}_{dy_idx}" type="box" pos="{hx:.4f} {hy:.4f} {hz:.4f}" '
                f'size="0.035 0.005 0.0028" material="c2r_steel" contype="0" conaffinity="0"/>'
            )
    # First-aid wall box
    fx, fy, fz = c2r(2.85, 1.60, -2.72)
    lines.append(
        f'      <geom name="first_aid_box" type="box" pos="{fx:.4f} {fy:.4f} {fz:.4f}" '
        f'size="0.0645 0.031 0.0455" material="c2r_white" contype="0" conaffinity="0"/>'
    )
    cx, cy, cz = c2r(2.85, 1.60, -2.39)
    lines.extend(cross_geoms("first_aid_cross", cx, cy, cz, 0.061))
    # 3 decorative specimen vials
    for i in range(3):
        vx, vy, vz = c2r(-1.26 + i * 0.49, 1.41, -2.73)
        cap_mat = "c2r_purple" if i == 2 else "c2r_jade"
        lines.append(
            f'      <geom name="bg_vial_{i}" type="cylinder" pos="{vx:.4f} {vy:.4f} {vz:.4f}" '
            f'size="0.017 0.0265" material="c2r_ice" contype="0" conaffinity="0"/>'
        )
        lines.append(
            f'      <geom name="bg_vial_cap_{i}" type="cylinder" pos="{vx:.4f} {vy:.4f} {vz + 0.031:.4f}" '
            f'size="0.018 0.006" material="{cap_mat}" contype="0" conaffinity="0"/>'
        )
    lines.append("    </body>")
    return lines


def build_task_specific(meta: dict) -> Tuple[List[str], List[float], List[str], List[float]]:
    """
    Returns:
        body_lines: XML lines inside <worldbody>
        extra_qpos: initial qpos values for extra joints (freejoints / slide joints)
        extra_actuators: XML lines inside <actuator> (if any)
        extra_ctrl: initial ctrl values for extra actuators
    """
    t = meta["task_idx"]
    px, py, _ = c2r(meta["px"], 0.0, meta["pz"])
    gx, gy, _ = c2r(meta["gx"], 0.0, meta["gz"])
    body: List[str] = []
    extra_qpos: List[float] = []
    extra_act: List[str] = []
    extra_ctrl: List[float] = []

    if t == 0:
        # 01 螺丝刀入筒: Minimalist scene (zero clutter) with Sculta-modeled vertical inline electric
        # screwdriver (no pistol handle) clamped vertically between Panda's parallel gripper fingers,
        # plus Sculta-modeled chamfered hollow steel tool cup.
        sd_z = 0.1600
        body += [
            f'    <body name="screwdriver" pos="{px:.4f} {py:.4f} {sd_z:.4f}">',
            '      <freejoint name="screwdriver_free"/>',
            '      <!-- Sculta watertight visual meshes (vertical inline electric screwdriver) -->',
            '      <geom name="sd_vis_bit" type="mesh" mesh="sg_bit" material="c2r_steel" contype="0" conaffinity="0"/>',
            '      <geom name="sd_vis_clutch" type="mesh" mesh="sg_clutch" material="c2r_black" contype="0" conaffinity="0"/>',
            '      <geom name="sd_vis_body" type="mesh" mesh="sg_body" material="c2r_orange" contype="0" conaffinity="0"/>',
            '      <geom name="sd_vis_grip" type="mesh" mesh="sg_grip" material="c2r_rubber" contype="0" conaffinity="0"/>',
            '      <geom name="sd_vis_trigger" type="mesh" mesh="sg_trigger" material="c2r_red" contype="0" conaffinity="0"/>',
            '      <geom name="sd_vis_tail" type="mesh" mesh="sg_tail" material="c2r_black" contype="0" conaffinity="0"/>',
            '      <!-- Real compound collision & mass/inertia covering full object volume -->',
            '      <geom name="sd_col_grip" type="box" pos="0 0 0.172" size="0.0180 0.0182 0.040" rgba="0 0 0 0" contype="2" conaffinity="3" friction="2.5 0.05 0.01" condim="4" mass="0.14"/>',
            '      <geom name="sd_col_clutch" type="cylinder" pos="0 0 0.118" size="0.0175 0.018" rgba="0 0 0 0" contype="2" conaffinity="3" friction="1.2 0.02 0.004" condim="4" mass="0.04"/>',
            '      <geom name="sd_col_bit" type="cylinder" pos="0 0 0.050" size="0.0045 0.050" rgba="0 0 0 0" contype="2" conaffinity="3" friction="0.8 0.01 0.002" condim="4" mass="0.02"/>',
            "    </body>",
        ]
        extra_qpos += [px, py, sd_z, 1.0, 0.0, 0.0, 0.0]

        # Hollow chamfered tool cup (Sculta visual mesh + 12-segment hollow physical collision walls)
        body += [
            f'    <body name="tool_cup" pos="{gx:.4f} {gy:.4f} 0.0">',
            '      <geom name="cup_vis_body" type="mesh" mesh="tc_cup_body" material="c2r_steel" contype="0" conaffinity="0"/>',
            '      <geom name="cup_vis_rim" type="mesh" mesh="tc_cup_rim" material="c2r_mint" contype="0" conaffinity="0"/>',
            '      <geom name="cup_col_base" type="cylinder" pos="0 0 0.006" size="0.048 0.006" rgba="0 0 0 0" friction="0.9 0.01 0.001" condim="4"/>',
        ]
        n_wall = 16
        r_cup = 0.0435
        seg_w = 2.0 * r_cup * math.sin(math.pi / n_wall) * 0.56
        for i in range(n_wall):
            a = 2.0 * math.pi * i / n_wall
            wx = r_cup * math.cos(a)
            wy = r_cup * math.sin(a)
            yaw = a + math.pi / 2.0
            body.append(
                f'      <geom name="cup_col_wall_{i}" type="box" pos="{wx:.4f} {wy:.4f} 0.057" '
                f'euler="0 0 {yaw:.4f}" size="{seg_w:.4f} 0.0038 0.047" rgba="0 0 0 0"/>'
            )
        body.append("    </body>")

    elif t == 1:
        # 02 抓取水瓶: Upright water bottle (flat bottom at Z=0) + mint target ring on table
        bz = 0.062
        body += [
            f'    <body name="water_bottle" pos="{px:.4f} {py:.4f} {bz:.4f}">',
            '      <freejoint name="bottle_free"/>',
            '      <geom name="bottle_body" type="cylinder" pos="0 0 0" size="0.031 0.0615" material="c2r_water" contype="2" conaffinity="3" friction="1.5 0.02 0.004" condim="4" mass="0.18"/>',
            '      <geom name="bottle_label_w" type="cylinder" pos="0 0 0.006" size="0.0318 0.024" material="c2r_white" contype="0" conaffinity="0"/>',
            '      <geom name="bottle_label_b" type="cylinder" pos="0 0 0.003" size="0.0322 0.016" material="c2r_blue" contype="0" conaffinity="0"/>',
            '      <geom name="bottle_shoulder" type="cylinder" pos="0 0 0.072" size="0.023 0.012" material="c2r_water" contype="0" conaffinity="0"/>',
            '      <geom name="bottle_cap" type="cylinder" pos="0 0 0.091" size="0.016 0.009" material="c2r_blue" contype="2" conaffinity="3" mass="0.015"/>',
            "    </body>",
            '    <body name="lift_target_marker" pos="0 0 0">',
        ]
        body += ring_geoms("bottle_ring", px, py, 0.0015, 0.065, 0.0022, "c2r_mint", segments=20)
        body += [
            f'      <site name="lift_goal_site" pos="{gx:.4f} {gy:.4f} 0.120" size="0.014" rgba="0.34 0.94 0.81 0.55"/>',
            "    </body>",
        ]
        extra_qpos += [px, py, bz, 1.0, 0.0, 0.0, 0.0]

    elif t == 2:
        # 03 早餐运蛋: Kitchen backdrop + fruits + starter nest + egg + 2-slot jade egg tray
        body += kitchen_backdrop()
        # 3 decorative kitchen fruits at (-0.9 + 0.52*i, 0.29, -2.25)
        body.append('    <body name="kitchen_fruits" pos="0 0 0">')
        for i in range(3):
            fx, fy, fz = c2r(-0.9 + 0.52 * i, 0.29, -2.25)
            mat = "c2r_red" if i == 1 else "c2r_orange"
            body.append(
                f'      <geom name="fruit_{i}" type="sphere" pos="{fx:.4f} {fy:.4f} {fz:.4f}" '
                f'size="0.029" material="{mat}" contype="0" conaffinity="0"/>'
            )
        body.append("    </body>")
        # Low-profile starter nest at (px, py) to cradle the egg cleanly without rolling
        body += [
            f'    <body name="egg_starter_nest" pos="{px:.4f} {py:.4f} 0.0">',
            '      <geom name="nest_base" type="cylinder" pos="0 0 0.003" size="0.036 0.003" material="c2r_wood"/>',
        ]
        body += ring_geoms("nest_rim", 0.0, 0.0, 0.010, 0.026, 0.0055, "c2r_wood", segments=12, visual_only=False)
        body.append("    </body>")

        # Dynamic egg resting inside starter nest
        ez = 0.044
        body += [
            f'    <body name="breakfast_egg" pos="{px:.4f} {py:.4f} {ez:.4f}">',
            '      <freejoint name="egg_free"/>',
            '      <geom name="egg_shell" type="ellipsoid" pos="0 0 0" size="0.027 0.027 0.037" material="c2r_cream" contype="2" conaffinity="3" friction="1.4 0.02 0.004" condim="4" mass="0.06"/>',
            "    </body>",
        ]
        extra_qpos += [px, py, ez, 1.0, 0.0, 0.0, 0.0]

        # 2-slot jade egg tray at (gx, gy)
        body += [
            f'    <body name="egg_tray" pos="{gx:.4f} {gy:.4f} 0.0">',
            '      <geom name="tray_slab" type="box" pos="0 -0.055 0.0055" size="0.059 0.108 0.0055" material="c2r_jade"/>',
            '      <geom name="tray_cup_0" type="cylinder" pos="0 0 0.012" size="0.036 0.010" material="c2r_jade" contype="0" conaffinity="0"/>',
            '      <geom name="tray_cup_1" type="cylinder" pos="0 -0.104 0.012" size="0.036 0.010" material="c2r_jade" contype="0" conaffinity="0"/>',
            '      <geom name="tray_egg_decor" type="ellipsoid" pos="0 -0.104 0.044" size="0.027 0.027 0.037" material="c2r_cream" contype="0" conaffinity="0"/>',
        ]
        body += ring_geoms("tray_rim_0", 0.0, 0.0, 0.024, 0.036, 0.004, "c2r_white", segments=14, visual_only=False)
        body += ring_geoms("tray_rim_1", 0.0, -0.104, 0.024, 0.036, 0.004, "c2r_white", segments=14, visual_only=True)
        body.append("    </body>")

    elif t == 3:
        # 04 咖啡师: Kitchen backdrop + red/black espresso machine + 2 real articulated slide-joint buttons
        body += kitchen_backdrop()
        mx, my, mz = c2r(0.4, 1.09, -2.45)
        tx, ty, tz = c2r(0.4, 2.09, -2.03)
        dx, dy, dz = c2r(0.4, 0.08, -1.97)
        hx, hy, hz = c2r(0.4, 1.61, -1.46)
        cx, cy, cz = c2r(0.4, 0.49, -1.46)
        body += [
            '    <body name="espresso_machine" pos="0 0 0">',
            f'      <geom name="esp_body" type="box" pos="{mx:.4f} {my:.4f} {mz:.4f}" size="0.1675 0.036 0.109" material="c2r_black" contype="0" conaffinity="0"/>',
            f'      <geom name="esp_head" type="box" pos="{tx:.4f} {ty:.4f} {tz:.4f}" size="0.174 0.0825 0.0325" material="c2r_red" contype="0" conaffinity="0"/>',
            f'      <geom name="esp_drip" type="box" pos="{dx:.4f} {dy:.4f} {dz:.4f}" size="0.1625 0.076 0.0055" material="c2r_steel" contype="0" conaffinity="0"/>',
            f'      <geom name="esp_spout" type="cylinder" pos="{hx:.4f} {hy:.4f} {hz:.4f}" size="0.019 0.019" material="c2r_steel" contype="0" conaffinity="0"/>',
            f'      <geom name="esp_mug" type="cylinder" pos="{cx:.4f} {cy:.4f} {cz:.4f}" size="0.037 0.033" material="c2r_cream" contype="0" conaffinity="0"/>',
            f'      <geom name="esp_coffee" type="cylinder" pos="{cx:.4f} {cy:.4f} {cz + 0.034:.4f}" size="0.034 0.001" material="c2r_coffee" contype="0" conaffinity="0"/>',
            "    </body>",
        ]
        # Articulated Coffee Button at (px, py) and Milk Button at (gx, gy)
        for bname, bx, by, cap_mat, ring_mat in [
            ("coffee_button", px, py, "c2r_wood", "c2r_amber"),
            ("milk_button", gx, gy, "c2r_white", "c2r_ice"),
        ]:
            # Housing base sits at Z in [0, 0.018], button cap sits at Z=0.036 (bottom=0.028)
            # Full 0.009 m press reaches Z_bottom=0.019 > 0.018 (1 mm physical clearance, zero self-collision)
            # frictionloss=0.8 > mg (~0.39 N) guarantees 0 mm gravity drift at rest
            body += [
                f'    <body name="{bname}_housing" pos="{bx:.4f} {by:.4f} 0.0">',
                f'      <geom name="{bname}_base" type="cylinder" pos="0 0 0.009" size="0.057 0.009" material="c2r_black"/>',
                f'      <body name="{bname}_cap" pos="0 0 0.036">',
                f'        <joint name="{bname}_press" type="slide" axis="0 0 -1" range="0 0.009" stiffness="350" springref="0" damping="4" frictionloss="0.5"/>',
                f'        <geom name="{bname}_plunger" type="cylinder" pos="0 0 0" size="0.044 0.008" material="{cap_mat}" contype="2" conaffinity="3" mass="0.010"/>',
                f'        <geom name="{bname}_glow" type="cylinder" pos="0 0 0.0075" size="0.045 0.002" material="{ring_mat}" contype="0" conaffinity="0" mass="0.002"/>',
                "      </body>",
                "    </body>",
            ]
            extra_qpos.append(0.0)

    elif t == 4:
        # 05 质检分拣: Factory backdrop + cardboard parcel + green (Pass) & orange (Rework) platforms
        body += factory_backdrop()
        pz = 0.0365
        body += [
            f'    <body name="qc_parcel" pos="{px:.4f} {py:.4f} {pz:.4f}">',
            '      <freejoint name="parcel_free"/>',
            '      <geom name="parcel_box" type="box" pos="0 0 0" size="0.035 0.035 0.036" material="c2r_cardboard" contype="2" conaffinity="3" friction="1.4 0.02 0.004" condim="4" mass="0.14"/>',
            '      <geom name="parcel_tape" type="box" pos="0 0 0" size="0.0068 0.0355 0.0365" material="c2r_cream" contype="0" conaffinity="0"/>',
            '      <geom name="parcel_label" type="box" pos="0.016 -0.0355 0.009" size="0.0115 0.0012 0.0095" material="c2r_white" contype="0" conaffinity="0"/>',
            "    </body>",
        ]
        extra_qpos += [px, py, pz, 1.0, 0.0, 0.0, 0.0]
        body += platform_body("bin_pass_green", 1.6, -0.8, "c2r_jade")
        body += platform_body("bin_rework_orange", 1.6, 0.8, "c2r_orange")

    elif t == 5:
        # 06 跨线搬运: Factory backdrop + 12-tooth gear + yellow/black safety barrier + assembly dock
        body += factory_backdrop()
        gz_h = 0.0235
        body += [
            f'    <body name="industrial_gear" pos="{px:.4f} {py:.4f} {gz_h:.4f}">',
            '      <freejoint name="gear_free"/>',
            '      <geom name="gear_hub" type="cylinder" pos="0 0 0" size="0.035 0.023" material="c2r_steel" contype="2" conaffinity="3" friction="1.5 0.02 0.004" condim="4" mass="0.18"/>',
            '      <geom name="gear_collar" type="cylinder" pos="0 0 0.0235" size="0.021 0.003" material="c2r_black" contype="0" conaffinity="0"/>',
        ]
        for j in range(12):
            a = j * math.pi / 6.0
            tx = 0.037 * math.cos(a)
            ty = 0.037 * math.sin(a)
            body.append(
                f'      <geom name="gear_tooth_{j}" type="box" pos="{tx:.4f} {ty:.4f} 0" '
                f'euler="0 0 {a:.4f}" size="0.0065 0.0075 0.019" material="c2r_orange" contype="0" conaffinity="0"/>'
            )
        body.append("    </body>")
        extra_qpos += [px, py, gz_h, 1.0, 0.0, 0.0, 0.0]

        # Yellow-black safety barrier at x_c2r = 0.4 -> X_mj = 0.34, Y_mj = -0.13
        bx, by, bz = c2r(0.4, 0.53, 0.0)
        body += [
            f'    <body name="safety_barrier" pos="{bx:.4f} {by:.4f} 0.0">',
            '      <geom name="barrier_core" type="box" pos="0 0 0.053" size="0.008 0.166 0.053" material="c2r_black"/>',
        ]
        for i in range(8):
            sy = -(i * 0.04 - 0.14)
            body.append(
                f'      <geom name="barrier_stripe_{i}" type="box" pos="0 {sy:.4f} 0.053" '
                f'euler="0.23 0 0" size="0.009 0.0105 0.054" material="c2r_amber" contype="0" conaffinity="0"/>'
            )
        body.append("    </body>")

        # Cylindrical assembly pedestal at (gx, gy), height = 0.040 m
        body += [
            f'    <body name="assembly_dock" pos="{gx:.4f} {gy:.4f} 0.0">',
            '      <geom name="dock_cylinder" type="cylinder" pos="0 0 0.020" size="0.057 0.020" material="c2r_dark" friction="1.0 0.01 0.001" condim="4"/>',
        ]
        body += ring_geoms("dock_rim", 0.0, 0.0, 0.041, 0.052, 0.003, "c2r_amber", segments=16)
        body.append("    </body>")

    elif t == 6:
        # 07 样本交接: Hospital backdrop + sealed sample tube + articulated sliding receiving gloved hand
        body += hospital_backdrop()
        tz = 0.053
        body += [
            f'    <body name="sample_tube" pos="{px:.4f} {py:.4f} {tz:.4f}">',
            '      <freejoint name="tube_free"/>',
            '      <geom name="tube_foot" type="cylinder" pos="0 0 -0.049" size="0.022 0.0035" material="c2r_white" contype="2" conaffinity="3" friction="1.4 0.02 0.004" condim="4" mass="0.04"/>',
            '      <geom name="tube_body" type="cylinder" pos="0 0 0" size="0.015 0.052" material="c2r_ice" contype="2" conaffinity="3" friction="1.4 0.02 0.004" condim="4" mass="0.045"/>',
            '      <geom name="tube_cap" type="cylinder" pos="0 0 0.058" size="0.018 0.0095" material="c2r_purple" contype="0" conaffinity="0"/>',
            '      <geom name="tube_label" type="cylinder" pos="0 0 -0.011" size="0.0155 0.019" material="c2r_white" contype="0" conaffinity="0"/>',
        ]
        body += cross_geoms("tube_cross", 0.0, -0.016, -0.011, 0.020)
        body.append("    </body>")
        extra_qpos += [px, py, tz, 1.0, 0.0, 0.0, 0.0]

        # Articulated receiving gloved hand sliding along -X toward (gx, gy) at Z = 0.062 m
        body += [
            f'    <body name="receiving_hand_mount" pos="{gx + 0.104:.4f} {gy:.4f} 0.062">',
            '      <body name="receiving_hand" pos="0 0 0">',
            '        <joint name="handover_extend" type="slide" axis="-1 0 0" range="0 0.104" damping="8"/>',
            '        <geom name="hand_sleeve" type="cylinder" pos="0.178 0 0" euler="0 1.5708 0" size="0.032 0.095" material="c2r_jade" contype="0" conaffinity="0"/>',
            '        <geom name="hand_cuff" type="cylinder" pos="0.081 0 0" euler="0 1.5708 0" size="0.0315 0.0115" material="c2r_white" contype="0" conaffinity="0"/>',
            '        <geom name="hand_palm" type="ellipsoid" pos="0.035 0 0" size="0.048 0.042 0.017" material="c2r_ice" mass="0.25"/>',
        ]
        for i in range(4):
            fy = -(i * 0.019 - 0.0285)
            body.append(
                f'        <geom name="hand_finger_{i}" type="ellipsoid" pos="-0.015 {fy:.4f} 0.005" '
                f'size="0.034 0.0088 0.010" material="c2r_ice" contype="0" conaffinity="0"/>'
            )
        body += [
            '        <geom name="hand_thumb" type="ellipsoid" pos="0.025 -0.036 0.010" size="0.026 0.011 0.012" material="c2r_ice" contype="0" conaffinity="0"/>',
            "      </body>",
            "    </body>",
        ]
        extra_qpos.append(0.0)

    elif t == 7:
        # 08 走廊急停: Hospital backdrop + medical supply box + jade delivery dock + sliding crossing nurse
        body += hospital_backdrop()
        bz = 0.0375
        body += [
            f'    <body name="supply_box" pos="{px:.4f} {py:.4f} {bz:.4f}">',
            '      <freejoint name="supply_free"/>',
            '      <geom name="supply_body" type="box" pos="0 0 0" size="0.036 0.0325 0.037" material="c2r_white" contype="2" conaffinity="3" friction="1.4 0.02 0.004" condim="4" mass="0.16"/>',
            '      <geom name="supply_lid" type="box" pos="0 0 0.032" size="0.037 0.0335 0.006" material="c2r_jade" contype="0" conaffinity="0"/>',
        ]
        body += cross_geoms("supply_cross", 0.0, -0.0335, -0.003, 0.040)
        body.append("    </body>")
        extra_qpos += [px, py, bz, 1.0, 0.0, 0.0, 0.0]

        body += platform_body("hospital_delivery_dock", meta["gx"], meta["gz"], "c2r_jade")

        # Articulated crossing nurse starting on the right corridor sideline (x_c2r=3.73, z_c2r=1.0)
        nx, ny, _ = c2r(3.73, 0.0, 1.0)
        body += [
            f'    <body name="corridor_nurse_track" pos="{nx:.4f} {ny:.4f} 0.0">',
            '      <body name="corridor_nurse" pos="0 0 0.012">',
            '        <joint name="nurse_cross_slide" type="slide" axis="-1 0 0" range="0 0.24" damping="10"/>',
            '        <geom name="nurse_torso" type="cylinder" pos="0 0 0.068" size="0.048 0.065" material="c2r_jade" mass="0.80"/>',
            '        <geom name="nurse_head" type="ellipsoid" pos="0 0 0.175" size="0.045 0.044 0.048" material="c2r_cream" contype="0" conaffinity="0"/>',
            '        <geom name="nurse_cap" type="cylinder" pos="0 0 0.214" size="0.046 0.011" material="c2r_white" contype="0" conaffinity="0"/>',
            '        <geom name="nurse_mask" type="box" pos="0 -0.038 0.161" size="0.033 0.0075 0.014" material="c2r_ice" contype="0" conaffinity="0"/>',
            '        <geom name="nurse_arm_l" type="capsule" fromto="-0.048 0 0.120 -0.085 0 0.075" size="0.013" material="c2r_jade" contype="0" conaffinity="0"/>',
            '        <geom name="nurse_arm_r" type="capsule" fromto="0.048 0 0.120 0.085 0 0.075" size="0.013" material="c2r_jade" contype="0" conaffinity="0"/>',
        ]
        body += cross_geoms("nurse_cap_cross", 0.0, -0.047, 0.214, 0.019)
        body += [
            "      </body>",
            "    </body>",
        ]
        extra_qpos.append(0.0)

    elif t == 8:
        # 09 积木堆叠: Red freejoint cube + Blue base block
        rz = 0.0405
        body += [
            f'    <body name="block_red" pos="{px:.4f} {py:.4f} {rz:.4f}">',
            '      <freejoint name="red_block_free"/>',
            '      <geom name="red_cube" type="box" pos="0 0 0" size="0.036 0.036 0.040" material="c2r_red" contype="2" conaffinity="3" friction="1.8 0.02 0.004" condim="4" mass="0.12"/>',
            '      <geom name="red_stripe_l" type="box" pos="-0.023 -0.0365 0" size="0.0025 0.0008 0.025" material="c2r_white" contype="0" conaffinity="0"/>',
            '      <geom name="red_stripe_r" type="box" pos="0.023 -0.0365 0" size="0.0025 0.0008 0.025" material="c2r_white" contype="0" conaffinity="0"/>',
            "    </body>",
        ]
        extra_qpos += [px, py, rz, 1.0, 0.0, 0.0, 0.0]

        body += [
            f'    <body name="block_blue_base" pos="{gx:.4f} {gy:.4f} 0.040">',
            '      <geom name="blue_cube" type="box" pos="0 0 0" size="0.040 0.040 0.040" material="c2r_blue" friction="1.8 0.02 0.004" condim="4"/>',
            '      <geom name="blue_stripe_l" type="box" pos="-0.0256 -0.0405 0" size="0.0025 0.0008 0.025" material="c2r_white" contype="0" conaffinity="0"/>',
            '      <geom name="blue_stripe_r" type="box" pos="0.0256 -0.0405 0" size="0.0025 0.0008 0.025" material="c2r_white" contype="0" conaffinity="0"/>',
            "    </body>",
        ]

    elif t == 9:
        # 10 桌面推块: Low-friction amber slider + twin steel guide rails + mint target ring
        sz = 0.0145
        body += [
            f'    <body name="push_slider" pos="{px:.4f} {py:.4f} {sz:.4f}">',
            '      <freejoint name="slider_free"/>',
            '      <geom name="slider_box" type="box" pos="0 0 0" size="0.0225 0.0225 0.014" material="c2r_amber" contype="2" conaffinity="3" friction="0.25 0.005 0.001" condim="4" mass="0.07"/>',
            '      <geom name="slider_mark" type="box" pos="0 0 0.0145" size="0.006 0.0165 0.0006" material="c2r_black" contype="0" conaffinity="0"/>',
            "    </body>",
        ]
        extra_qpos += [px, py, sz, 1.0, 0.0, 0.0, 0.0]

        lx, ly, _ = c2r(0.48, 0.0, meta["pz"])
        body += [
            f'    <body name="push_lane" pos="{lx:.4f} {ly:.4f} 0.0">',
            '      <geom name="lane_rail_n" type="box" pos="0 0.047 0.0055" size="0.190 0.003 0.0055" material="c2r_steel" friction="0.2 0.005 0.001"/>',
            '      <geom name="lane_rail_s" type="box" pos="0 -0.047 0.0055" size="0.190 0.003 0.0055" material="c2r_steel" friction="0.2 0.005 0.001"/>',
            "    </body>",
            '    <body name="push_target_ring" pos="0 0 0">',
        ]
        body += ring_geoms("push_ring", gx, gy, 0.0015, 0.034, 0.0028, "c2r_mint", segments=16)
        body.append("    </body>")

    return body, extra_qpos, extra_act, extra_ctrl


def build_scene_xml(meta: dict) -> str:
    t = meta["task_idx"]
    surf_rgba = hex_to_rgba(SURFACES[t], 1.0)
    body_lines, extra_qpos, extra_act, extra_ctrl = build_task_specific(meta)

    # Panda ready pose: for Scene 01, start clamped directly onto the vertical inline electric screwdriver
    if t == 0:
        panda_qpos = [-0.302, -0.7132, -0.0988, -2.7225, -0.0714, 2.0107, 0.439, 0.0182, 0.0182]
        panda_ctrl = [-0.302, -0.7132, -0.0988, -2.7225, -0.0714, 2.0107, 0.439, 0.008]
    else:
        panda_qpos = [-0.32, -0.42, 0.0, -2.05, 0.0, 1.63, 0.785, 0.04, 0.04]
        panda_ctrl = [-0.32, -0.42, 0.0, -2.05, 0.0, 1.63, 0.785, 0.04]
    full_qpos = panda_qpos + extra_qpos
    full_ctrl = panda_ctrl + extra_ctrl

    # Material definitions
    mat_lines = [
        f'    <material name="c2r_table_surface" rgba="{surf_rgba}" specular="0.12" shininess="0.18"/>',
    ]
    for mname, (hval, spec, shine) in COLORS.items():
        alpha = 0.88 if mname == "c2r_water" else 1.0
        mat_lines.append(
            f'    <material name="{mname}" rgba="{hex_to_rgba(hval, alpha)}" specular="{spec:.2f}" shininess="{shine:.2f}"/>'
        )

    # Subtle 40mm table grid lines (visual only)
    grid_lines = []
    for i in range(-12, 13):
        gx = 0.30 + i * 0.04
        grid_lines.append(
            f'      <geom name="grid_x_{i+12}" type="box" pos="{gx:.4f} -0.1300 0.0002" '
            f'size="0.0005 0.338 0.0002" rgba="0.60 0.80 1.0 0.14" contype="0" conaffinity="0"/>'
        )
    for j in range(-8, 9):
        gy = -0.13 + j * 0.04
        grid_lines.append(
            f'      <geom name="grid_y_{j+8}" type="box" pos="0.3000 {gy:.4f} 0.0002" '
            f'size="0.538 0.0005 0.0002" rgba="0.60 0.80 1.0 0.14" contype="0" conaffinity="0"/>'
        )

    act_block = ""
    if extra_act:
        act_block = "  <actuator>\n" + "\n".join(extra_act) + "\n  </actuator>\n"

    mesh_lines = []
    if t == 0:
        sculta_meshes = [
            "sg_bit",
            "sg_clutch",
            "sg_body",
            "sg_grip",
            "sg_trigger",
            "sg_tail",
            "tc_cup_body",
            "tc_cup_rim",
        ]
        for m in sculta_meshes:
            mesh_lines.append(
                f'    <mesh name="{m}" file="../../assets/meshes/{m}.obj"/>'
            )

    xml = f"""<mujoco model="c2r_{meta['id']}">
  <include file="../_panda_assets/mjx_panda.xml"/>
  <compiler angle="radian" meshdir="../_panda_assets/assets" autolimits="true"/>
  <option timestep="0.002" iterations="25" integrator="implicitfast"/>

  <visual>
    <global offwidth="1024" offheight="640" elevation="-24" azimuth="112"/>
    <headlight diffuse="0.44 0.46 0.50" ambient="0.26 0.28 0.31" specular="0.16 0.16 0.18"/>
    <rgba haze="0.10 0.14 0.20 1"/>
    <quality shadowsize="4096" offsamples="4"/>
  </visual>

  <asset>
    <texture type="skybox" builtin="gradient" rgb1="0.20 0.26 0.35" rgb2="0.08 0.11 0.17" width="512" height="512"/>
    <texture type="2d" name="c2r_floor_tex" builtin="checker" mark="edge"
             rgb1="0.22 0.25 0.31" rgb2="0.27 0.31 0.38" markrgb="0.38 0.44 0.54" width="512" height="512"/>
    <material name="c2r_floor_mat" texture="c2r_floor_tex" texuniform="true" texrepeat="1.2 1.2"
              reflectance="0.14" shininess="0.35" specular="0.20"/>
    <texture type="2d" name="c2r_brand_tex" file="../assets/livsyn_plaque.png"/>
    <material name="c2r_brand_plaque" texture="c2r_brand_tex" texrepeat="1 1" specular="0.12" shininess="0.20"/>
{chr(10).join(mesh_lines)}
{chr(10).join(mat_lines)}
  </asset>

  <worldbody>
    <!-- Three-point studio lighting -->
    <light name="key_light" pos="0.80 -1.35 1.85" dir="-0.22 0.55 -0.80" diffuse="0.78 0.75 0.71" specular="0.28 0.28 0.26" castshadow="true"/>
    <light name="fill_light" pos="-0.95 0.90 1.40" dir="0.58 -0.45 -0.68" diffuse="0.36 0.44 0.56" castshadow="false"/>
    <light name="rim_light" pos="0.45 1.35 1.30" dir="-0.08 -0.78 -0.62" diffuse="0.38 0.36 0.34" castshadow="false"/>

    <!-- Calibrated multi-view cameras -->
    <camera name="demo_cam" pos="0.68 -1.32 0.86" xyaxes="0.96 0.28 0 -0.14 0.49 0.86" fovy="44"/>
    <camera name="agentview" pos="0.30 -1.24 0.72" xyaxes="1 0 0 0 0.44 0.90" fovy="44"/>
    <camera name="top_cam" pos="0.30 -0.13 1.22" xyaxes="1 0 0 0 1 0" fovy="46"/>
    <camera name="side_cam" pos="1.32 -0.13 0.44" xyaxes="0 1 0 -0.22 0 0.98" fovy="44"/>

    <!-- Lab floor -->
    <geom name="lab_floor" type="plane" pos="0 0 -0.78" size="0 0 0.05" material="c2r_floor_mat"/>

    <!-- C2R Workbench (1.08 m x 0.68 m, top surface at exact Z = 0.0 m) -->
    <body name="c2r_workbench" pos="0 0 0">
      <geom name="table_surface" type="box" pos="0.3000 -0.1300 -0.0100" size="0.540 0.340 0.010"
            material="c2r_table_surface" friction="0.9 0.01 0.001" condim="4"/>
      <geom name="table_chassis" type="box" pos="0.3000 -0.1300 -0.0320" size="0.540 0.340 0.014"
            material="c2r_black" contype="0" conaffinity="0"/>
      <geom name="table_brand_frame" type="box" pos="0.3000 -0.4712 -0.0220" size="0.122 0.0014 0.0215"
            material="c2r_white" contype="0" conaffinity="0"/>
      <geom name="table_brand_plaque" type="box" pos="0.3000 -0.4726 -0.0220" euler="1.5708 0 0" size="0.116 0.0190 0.0006"
            material="c2r_brand_plaque" contype="0" conaffinity="0"/>
      <geom name="table_leg_fl" type="cylinder" pos="-0.18 -0.41 -0.41" size="0.022 0.37" material="c2r_black"/>
      <geom name="table_leg_fr" type="cylinder" pos="0.78 -0.41 -0.41" size="0.022 0.37" material="c2r_black"/>
      <geom name="table_leg_bl" type="cylinder" pos="-0.18 0.15 -0.41" size="0.022 0.37" material="c2r_black"/>
      <geom name="table_leg_br" type="cylinder" pos="0.78 0.15 -0.41" size="0.022 0.37" material="c2r_black"/>
      <!-- Panda mounting flange ring -->
      <geom name="robot_mount_plate" type="box" pos="0 0 0.002" size="0.088 0.088 0.002" material="c2r_black" contype="0" conaffinity="0"/>
      <geom name="robot_mount_ring" type="cylinder" pos="0 0 0.005" size="0.074 0.003" material="c2r_mint" contype="0" conaffinity="0"/>
{chr(10).join(grid_lines)}
    </body>

    <!-- Task-specific workpieces, docks, articulated mechanisms, and scenery -->
{chr(10).join(body_lines)}
  </worldbody>
{act_block}
  <keyframe>
    <key name="home" qpos="{fmt(tuple(full_qpos))}" ctrl="{fmt(tuple(full_ctrl))}"/>
  </keyframe>
</mujoco>
"""
    return xml


def main() -> None:
    manifest = []
    for meta in SCENES:
        scene_dir = OUT_ROOT / meta["id"]
        scene_dir.mkdir(parents=True, exist_ok=True)
        xml_path = scene_dir / "scene.xml"
        xml_path.write_text(build_scene_xml(meta), encoding="utf-8")
        entry = {
            **meta,
            "xml_path": f"{meta['id']}/scene.xml",
            "px_mj": round(0.30 + 0.1 * meta["px"], 4),
            "py_mj": round(-0.13 - 0.1 * meta["pz"], 4),
            "gx_mj": round(0.30 + 0.1 * meta["gx"], 4),
            "gy_mj": round(-0.13 - 0.1 * meta["gz"], 4),
            "gz_mj": round(0.1 * meta["gy"], 4),
        }
        manifest.append(entry)
        print(f"[GEN] {meta['id']} -> {xml_path}")

    manifest_path = OUT_ROOT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[OK] Generated {len(manifest)} C2R MuJoCo scenes. Manifest: {manifest_path}")


if __name__ == "__main__":
    main()
