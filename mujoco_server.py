#!/usr/bin/env python3
"""
C2R Playground · Live Interactive MuJoCo 3-Camera Teleop Web Server.

Features:
- 3 live camera feeds (Right Wrist / Side / Global) with real MuJoCo RGB + Depth rendering toggle
- 3D Pose Tri-View (Perspective / Top / Front)
- Full 6-DOF Franka Emika Panda Jacobian IK (X/Y/Z translation + Roll/Pitch/Yaw rotation)
- Parallel gripper / grasp presets (Open / Close / Pre-pinch / Pinch)
- All 10 SimReady-verified C2R MuJoCo scenes (defaulting to Scene 01 with Sculta vertical inline electric screwdriver)

Usage:
    python3 mujoco_server.py --port 8765
    Open http://127.0.0.1:8765/         (3-Camera Teleop Console)
    Open http://127.0.0.1:8765/classic  (Original C2R Playground with MuJoCo toggle)
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

if sys.platform != "darwin":
    os.environ.setdefault("MUJOCO_GL", "egl")

import mujoco
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent
SCENES_ROOT = ROOT / "mujoco_scenes"
MANIFEST_PATH = SCENES_ROOT / "manifest.json"

STATIC_FILES = {
    "/": ("teleop.html", "text/html; charset=utf-8"),
    "/teleop.html": ("teleop.html", "text/html; charset=utf-8"),
    "/teleop.css": ("teleop.css", "text/css; charset=utf-8"),
    "/teleop.js": ("teleop.js", "text/javascript; charset=utf-8"),
    "/livsyn-logo.png": ("livsyn-logo.png", "image/png"),
    "/classic": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/scene.js": ("scene.js", "text/javascript; charset=utf-8"),
    "/tasks.js": ("tasks.js", "text/javascript; charset=utf-8"),
    "/previews.js": ("previews.js", "text/javascript; charset=utf-8"),
    "/three.min.js": ("three.min.js", "text/javascript; charset=utf-8"),
    "/C2R-local.zip": ("C2R-local.zip", "application/zip"),
}

TASK_ITEM_BODY = {
    0: "screwdriver",
    1: "water_bottle",
    2: "breakfast_egg",
    4: "qc_parcel",
    5: "industrial_gear",
    6: "sample_tube",
    7: "supply_box",
    8: "block_red",
    9: "push_slider",
}

TASK_ITEM_BASE_Z = {
    0: 0.0005,
    1: 0.0620,
    2: 0.0440,
    4: 0.0365,
    5: 0.0235,
    6: 0.0530,
    7: 0.0375,
    8: 0.0405,
    9: 0.0145,
}

TASK_EE_Z_OFFSET = {
    0: 0.2696,
    1: 0.145,
    2: 0.105,
    3: 0.095,
    4: 0.115,
    5: 0.105,
    6: 0.130,
    7: 0.115,
    8: 0.115,
    9: 0.090,
}


def c2r_to_mj(x_dm: float, y_dm: float, z_dm: float) -> np.ndarray:
    return np.array([0.30 + 0.1 * x_dm, -0.13 - 0.1 * z_dm, 0.1 * y_dm], dtype=np.float64)


def euler_xyz_mat(rx: float, ry: float, rz: float) -> np.ndarray:
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=np.float64)
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=np.float64)
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=np.float64)
    return Rz @ Ry @ Rx


def encode_jpeg(rgb: np.ndarray, quality: int = 84) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb).save(buf, format="JPEG", quality=quality)
    return buf.getvalue()


def colorize_depth(depth: np.ndarray, near: float = 0.15, far: float = 2.2) -> np.ndarray:
    """Map metric MuJoCo depth (metres) to a high-contrast industrial cyan/blue-to-white depth map."""
    d = np.clip((depth - near) / max(far - near, 1e-3), 0.0, 1.0)
    inv = 1.0 - d  # closer = brighter
    r = np.clip(inv * 1.4 - 0.35, 0.0, 1.0)
    g = np.clip(inv * 1.25 - 0.10, 0.0, 1.0)
    b = np.clip(0.18 + inv * 0.82, 0.0, 1.0)
    rgb = np.stack([r, g, b], axis=-1)
    return (rgb * 255.0).astype(np.uint8)


class C2RMuJoCoEngine:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        self.task_idx: int = -1
        self.model: mujoco.MjModel | None = None
        self.data: mujoco.MjData | None = None
        self.feed_renderer: mujoco.Renderer | None = None
        self.tri_renderer: mujoco.Renderer | None = None

        self.feed_w = 512
        self.feed_h = 340
        self.tri_w = 420
        self.tri_h = 260

        self.cam = mujoco.MjvCamera()
        self.persp_cam = mujoco.MjvCamera()
        self.tmp_cam = mujoco.MjvCamera()
        self.view_preset = 0
        self.hand_body_id = -1

        # 6-DOF Teleop state
        self.ee_target = np.array([0.30, -0.13, 0.4296], dtype=np.float64)
        self.rpy_deg = np.array([0.0, 0.0, 0.0], dtype=np.float64)  # roll, pitch, yaw offset from downward
        self.gripper_mode = "pinch"  # open | close | pre_pinch | pinch
        self.gripper_pct = 45  # 0..100 open percentage
        self.step_mm = 20.0
        self.rot_deg = 3.0
        self.held = True
        self.load_task(0)

    def _apply_preset(self, preset: int) -> None:
        self.view_preset = preset % 4
        mujoco.mjv_defaultCamera(self.cam)
        self.cam.type = mujoco.mjtCamera.mjCAMERA_FREE
        if self.view_preset == 1:
            self.cam.lookat[:] = [0.30, -0.13, 0.05]
            self.cam.distance = 1.25
            self.cam.azimuth = 90.0
            self.cam.elevation = -88.0
        elif self.view_preset == 2:
            self.cam.lookat[:] = [0.32, -0.13, 0.16]
            self.cam.distance = 1.32
            self.cam.azimuth = 90.0
            self.cam.elevation = -16.0
        elif self.view_preset == 3:
            ee = self._ee_pos()
            self.cam.lookat[:] = [ee[0], ee[1], max(0.06, ee[2] - 0.05)]
            self.cam.distance = 0.52
            self.cam.azimuth = 112.0
            self.cam.elevation = -22.0
        else:
            self.cam.lookat[:] = [0.30, -0.12, 0.14]
            self.cam.distance = 1.48
            self.cam.azimuth = 108.0
            self.cam.elevation = -28.0
        self._reset_persp_cam()

    def _reset_persp_cam(self) -> None:
        mujoco.mjv_defaultCamera(self.persp_cam)
        self.persp_cam.type = mujoco.mjtCamera.mjCAMERA_FREE
        self.persp_cam.lookat[:] = [0.30, -0.12, 0.14]
        self.persp_cam.distance = 1.42
        self.persp_cam.azimuth = 116.0
        self.persp_cam.elevation = -26.0

    def _ee_pos(self) -> np.ndarray:
        if self.model is not None and self.data is not None and self.hand_body_id >= 0:
            return self.data.xpos[self.hand_body_id].copy()
        return self.ee_target.copy()

    def load_task(self, task_idx: int) -> dict[str, Any]:
        task_idx = max(0, min(len(self.manifest) - 1, int(task_idx)))
        meta = self.manifest[task_idx]
        xml_path = Path(meta["xml_path"])
        if not xml_path.is_absolute():
            xml_path = SCENES_ROOT / xml_path

        for attr in ("feed_renderer", "tri_renderer"):
            r = getattr(self, attr, None)
            if r is not None:
                try:
                    r.close()
                except Exception:
                    pass
                setattr(self, attr, None)

        self.model = mujoco.MjModel.from_xml_path(str(xml_path))
        self.data = mujoco.MjData(self.model)
        # Enable full 3D convex mesh collision on all moving Panda links (link1..link7, hand, fingers)
        self.panda_moving_bodies = {
            mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, n)
            for n in (
                "link1",
                "link2",
                "link3",
                "link4",
                "link5",
                "link6",
                "link7",
                "hand",
                "left_finger",
                "right_finger",
            )
        } - {-1}
        for gid in range(int(self.model.ngeom)):
            if int(self.model.geom_group[gid]) == 3 and int(self.model.geom_bodyid[gid]) in self.panda_moving_bodies:
                if self.model.geom_contype[gid] == 0:
                    self.model.geom_contype[gid] = 1
                if self.model.geom_conaffinity[gid] == 0:
                    self.model.geom_conaffinity[gid] = 3
        if self.model.nkey > 0:
            mujoco.mj_resetDataKeyframe(self.model, self.data, 0)
        mujoco.mj_forward(self.model, self.data)
        self.hand_body_id = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, "hand")
        self.feed_renderer = mujoco.Renderer(self.model, height=self.feed_h, width=self.feed_w)
        self.tri_renderer = mujoco.Renderer(self.model, height=self.tri_h, width=self.tri_w)
        self.task_idx = task_idx

        self.ee_target = self._ee_pos()
        self.rpy_deg[:] = [0.0, 0.0, 0.0]
        self.held = task_idx == 0
        self.gripper_mode = "close" if task_idx == 0 else "open"
        self.gripper_pct = 0 if task_idx == 0 else 100
        self._apply_preset(0)
        return self.teleop_status()

    def teleop_status(self) -> dict[str, Any]:
        meta = self.manifest[self.task_idx]
        ee = self._ee_pos()
        return {
            "ok": True,
            "mujoco": mujoco.__version__,
            "task": self.task_idx,
            "sceneId": meta["id"],
            "name": meta["name"],
            "group": meta["group"],
            "goal": meta["goal"],
            "scenes": [
                {"idx": i, "id": m["id"], "name": m["name"], "group": m["group"]}
                for i, m in enumerate(self.manifest)
            ],
            "eePosMm": [round(float(v * 1000.0), 1) for v in ee],
            "rpyDeg": [round(float(v), 1) for v in self.rpy_deg],
            "gripperMode": self.gripper_mode,
            "gripperPct": self.gripper_pct,
            "held": self.held,
            "stepMm": self.step_mm,
            "rotDeg": self.rot_deg,
            "torque": 800 if self.gripper_pct < 60 else 200,
        }

    def _solve_panda_ik(self, target_pos: np.ndarray, rpy_deg: np.ndarray | None = None, iters: int = 24) -> None:
        assert self.model is not None and self.data is not None
        if self.hand_body_id < 0 or self.model.nq < 7:
            return

        R_down = np.array([[1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, -1.0]], dtype=np.float64)
        if rpy_deg is not None and np.any(np.abs(rpy_deg) > 1e-4):
            rad = np.radians(rpy_deg)
            R_des = euler_xyz_mat(float(rad[0]), float(rad[1]), float(rad[2])) @ R_down
        else:
            R_des = R_down

        jacp = np.zeros((3, self.model.nv), dtype=np.float64)
        jacr = np.zeros((3, self.model.nv), dtype=np.float64)
        q_lo = self.model.jnt_range[:7, 0]
        q_hi = self.model.jnt_range[:7, 1]
        damping = 0.07

        for _ in range(iters):
            mujoco.mj_kinematics(self.model, self.data)
            mujoco.mj_comPos(self.model, self.data)
            cur_pos = self.data.xpos[self.hand_body_id]
            cur_mat = self.data.xmat[self.hand_body_id].reshape(3, 3)

            err_pos = target_pos - cur_pos
            R_err = R_des @ cur_mat.T
            err_rot = 0.5 * np.array(
                [R_err[2, 1] - R_err[1, 2], R_err[0, 2] - R_err[2, 0], R_err[1, 0] - R_err[0, 1]],
                dtype=np.float64,
            )
            if np.linalg.norm(err_pos) < 8e-4 and np.linalg.norm(err_rot) < 1.5e-2:
                break

            mujoco.mj_jacBody(self.model, self.data, jacp, jacr, self.hand_body_id)
            J = np.vstack([jacp[:, :7], 0.45 * jacr[:, :7]])
            e = np.concatenate([err_pos, 0.45 * err_rot])
            JJt = J @ J.T + (damping**2) * np.eye(6)
            dq = J.T @ np.linalg.solve(JJt, e)
            self.data.qpos[:7] = np.clip(self.data.qpos[:7] + 0.65 * dq, q_lo, q_hi)

        self.data.ctrl[:7] = self.data.qpos[:7]

    def _set_joint_qpos(self, jname: str, value: float) -> None:
        assert self.model is not None and self.data is not None
        jid = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_JOINT, jname)
        if jid >= 0:
            self.data.qpos[int(self.model.jnt_qposadr[jid])] = value

    def _set_free_body_pose(self, bname: str, pos: np.ndarray, tilt_rad: float = 0.0, mat: np.ndarray | None = None) -> None:
        assert self.model is not None and self.data is not None
        bid = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, bname)
        if bid < 0 or int(self.model.body_jntnum[bid]) <= 0:
            return
        jid = int(self.model.body_jntadr[bid])
        if self.model.jnt_type[jid] != mujoco.mjtJoint.mjJNT_FREE:
            return
        adr = int(self.model.jnt_qposadr[jid])
        self.data.qpos[adr : adr + 3] = pos
        if mat is not None:
            q = np.zeros(4, dtype=np.float64)
            mujoco.mju_mat2Quat(q, mat.reshape(9))
            self.data.qpos[adr + 3 : adr + 7] = q
        elif abs(tilt_rad) > 1e-4:
            half = 0.5 * tilt_rad
            self.data.qpos[adr + 3 : adr + 7] = [math.cos(half), 0.0, math.sin(half), 0.0]
        else:
            self.data.qpos[adr + 3 : adr + 7] = [1.0, 0.0, 0.0, 0.0]

    def _sync_held_item_to_hand(self) -> None:
        """Keep grasped workpiece physically aligned between Panda fingertips during teleop moves."""
        assert self.model is not None and self.data is not None
        if not self.held:
            return
        bname = TASK_ITEM_BODY.get(self.task_idx)
        if not bname:
            return
        ee = self.data.xpos[self.hand_body_id].copy()
        R_hand = self.data.xmat[self.hand_body_id].reshape(3, 3)
        # Fingertip center is 0.10365 m along hand +Z
        tip_center = ee + R_hand @ np.array([0.0, 0.0, 0.10365])
        if self.task_idx == 0:
            # Vertical inline electric screwdriver: rubber grip is at local +0.166 Z;
            # align screwdriver +Z with hand -Z so bit points straight out of fingertips
            R_item = R_hand @ np.array([[1.0, 0.0, 0.0], [0.0, -1.0, 0.0], [0.0, 0.0, -1.0]])
            origin = tip_center - R_item @ np.array([0.0, 0.0, 0.166])
            self._set_free_body_pose(bname, origin, mat=R_item)
        else:
            self._set_free_body_pose(bname, tip_center)

    def _has_blocking_collision(self, pen_thresh: float = -0.0002) -> tuple[bool, str]:
        """
        Check MuJoCo volumetric contacts (`data.contact`) and Panda hand/finger clearance
        against table, cup walls, barriers, and scene obstacles.
        Ignores only the intentional grasp contact between Panda fingertips and the held workpiece.
        """
        assert self.model is not None and self.data is not None
        held_body_name = TASK_ITEM_BODY.get(self.task_idx) if self.held else None
        held_bid = (
            mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, held_body_name)
            if held_body_name
            else -1
        )
        panda_finger_bodies = {
            mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, n)
            for n in ("left_finger", "right_finger", "hand")
        }

        # 1. Check Panda hand / fingertip volume clearance above table (Z >= 0.005 m)
        if self.hand_body_id >= 0:
            ee = self.data.xpos[self.hand_body_id]
            R_h = self.data.xmat[self.hand_body_id].reshape(3, 3)
            tip_z = float((ee + R_h @ np.array([0.0, 0.0, 0.112]))[2])
            if tip_z < 0.004:
                return True, "gripper<->table"

        # 2. Check all MuJoCo geometric contacts (full 3D solid volumes across all Panda links, palm, fingers, and held item)
        for i in range(int(self.data.ncon)):
            c = self.data.contact[i]
            if float(c.dist) >= pen_thresh:
                continue
            b1 = int(self.model.geom_bodyid[c.geom1])
            b2 = int(self.model.geom_bodyid[c.geom2])
            if b1 == b2:
                continue
            # Ignore adjacent parent-child joint bodies within the Panda arm
            if int(self.model.body_parentid[b1]) == b2 or int(self.model.body_parentid[b2]) == b1:
                continue
            # Ignore left_finger <-> right_finger grazing when fully closed
            if b1 in panda_finger_bodies and b2 in panda_finger_bodies:
                continue
            # Allow intentional grasp contact between Panda fingers/hand and the currently held object
            if self.held and held_bid >= 0:
                if (b1 == held_bid and b2 in panda_finger_bodies) or (
                    b2 == held_bid and b1 in panda_finger_bodies
                ):
                    continue
            # Block any contact involving the held object OR any moving Panda link (link1..link7, hand, fingers)
            if (
                (held_bid >= 0 and (b1 == held_bid or b2 == held_bid))
                or (b1 in self.panda_moving_bodies or b2 in self.panda_moving_bodies)
            ):
                g1 = self.model.geom(c.geom1).name or f"geom_{c.geom1}"
                g2 = self.model.geom(c.geom2).name or f"geom_{c.geom2}"
                return True, f"{g1}<->{g2} ({c.dist*1000:.1f}mm)"

        return False, ""

    def _move_with_collision_guard(self, target_pos: np.ndarray, target_rpy: np.ndarray, substeps: int = 16) -> bool:
        """
        Sweep Panda IK + held workpiece from current pose to target pose in micro-steps,
        stopping cleanly at the exact solid contact boundary so objects never interpenetrate.
        """
        assert self.model is not None and self.data is not None
        start_pos = self.ee_target.copy()
        start_rpy = self.rpy_deg.copy()
        last_valid_qpos = self.data.qpos.copy()
        last_valid_ctrl = self.data.ctrl.copy()
        last_valid_pos = start_pos.copy()
        last_valid_rpy = start_rpy.copy()
        blocked = False

        for k in range(1, substeps + 1):
            u = k / float(substeps)
            cand_pos = start_pos + (target_pos - start_pos) * u
            cand_rpy = start_rpy + (target_rpy - start_rpy) * u

            self._solve_panda_ik(cand_pos, cand_rpy, iters=16)
            mujoco.mj_forward(self.model, self.data)
            self._sync_held_item_to_hand()
            mujoco.mj_forward(self.model, self.data)

            hit, _ = self._has_blocking_collision()
            if hit:
                # Roll back to last collision-free micro-step
                self.data.qpos[:] = last_valid_qpos
                self.data.ctrl[:] = last_valid_ctrl
                mujoco.mj_forward(self.model, self.data)
                blocked = True
                break

            last_valid_qpos = self.data.qpos.copy()
            last_valid_ctrl = self.data.ctrl.copy()
            last_valid_pos = cand_pos.copy()
            last_valid_rpy = cand_rpy.copy()

        self.ee_target = last_valid_pos
        self.rpy_deg = last_valid_rpy
        return blocked

    def handle_teleop(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            action = str(payload.get("action", ""))
            if action == "load_task":
                return self.load_task(int(payload.get("task", 0)))
            if action == "reset":
                return self.load_task(self.task_idx)
            if action == "set_step":
                self.step_mm = float(np.clip(float(payload.get("stepMm", 20.0)), 5.0, 60.0))
                return self.teleop_status()

            assert self.model is not None and self.data is not None
            dm = self.step_mm / 1000.0
            dr = self.rot_deg

            cand_pos = self.ee_target.copy()
            cand_rpy = self.rpy_deg.copy()

            # Translation (in operator frame: forward = +Y_mj away from operator, right = +X_mj, up = +Z_mj)
            if action == "forward":
                cand_pos[1] += dm
            elif action == "backward":
                cand_pos[1] -= dm
            elif action == "left":
                cand_pos[0] -= dm
            elif action == "right":
                cand_pos[0] += dm
            elif action == "up":
                cand_pos[2] += dm
            elif action == "down":
                cand_pos[2] -= dm
            elif action == "roll-":
                cand_rpy[0] = float(np.clip(cand_rpy[0] - dr, -45.0, 45.0))
            elif action == "roll+":
                cand_rpy[0] = float(np.clip(cand_rpy[0] + dr, -45.0, 45.0))
            elif action == "pitch-":
                cand_rpy[1] = float(np.clip(cand_rpy[1] - dr, -45.0, 45.0))
            elif action == "pitch+":
                cand_rpy[1] = float(np.clip(cand_rpy[1] + dr, -45.0, 45.0))
            elif action == "yaw-":
                cand_rpy[2] = float(np.clip(cand_rpy[2] - dr, -90.0, 90.0))
            elif action == "yaw+":
                cand_rpy[2] = float(np.clip(cand_rpy[2] + dr, -90.0, 90.0))
            elif action in ("open", "close", "pre_pinch", "pinch"):
                self.gripper_mode = action
                pct_map = {"open": 100, "pre_pinch": 65, "pinch": 42, "close": 0}
                self.gripper_pct = pct_map[action]
                f_val = 0.04 * (self.gripper_pct / 100.0)
                if self.model.nq >= 9:
                    self.data.qpos[7] = f_val
                    self.data.qpos[8] = f_val
                if self.model.nu >= 8:
                    self.data.ctrl[7] = f_val * 0.7 if self.gripper_pct < 50 else f_val
                if action == "open":
                    self.held = False
                    # Let real MuJoCo physics drop & settle the released object!
                    mujoco.mj_step(self.model, self.data, 150)
                elif action in ("close", "pinch"):
                    bname = TASK_ITEM_BODY.get(self.task_idx)
                    if bname:
                        bid = mujoco.mj_name2id(self.model, mujoco.mjtObj.mjOBJ_BODY, bname)
                        if bid >= 0:
                            ee = self.data.xpos[self.hand_body_id]
                            R_h = self.data.xmat[self.hand_body_id].reshape(3, 3)
                            tip = ee + R_h @ np.array([0.0, 0.0, 0.10365])
                            dist = float(np.linalg.norm(self.data.xpos[bid] - tip))
                            if dist < 0.18:
                                self.held = True
                mujoco.mj_forward(self.model, self.data)
                return self.teleop_status()

            # Clamp workspace bounds safely above workbench
            cand_pos[0] = float(np.clip(cand_pos[0], 0.12, 0.62))
            cand_pos[1] = float(np.clip(cand_pos[1], -0.42, 0.14))
            cand_pos[2] = float(np.clip(cand_pos[2], 0.12, 0.62))

            self._move_with_collision_guard(cand_pos, cand_rpy, substeps=16)
            if not self.held:
                mujoco.mj_step(self.model, self.data, 15)
            return self.teleop_status()

    def sync_state(self, state: dict[str, Any]) -> dict[str, Any]:
        """Classic C2R Playground state sync endpoint."""
        with self.lock:
            t = int(state.get("task", 0))
            if t != self.task_idx or self.model is None or self.data is None:
                self.load_task(t)
            assert self.model is not None and self.data is not None

            x_dm = float(state.get("x", 0.0))
            y_dm = float(state.get("y", 1.6))
            z_dm = float(state.get("z", 0.0))
            px_dm = float(state.get("px", 0.0))
            py_dm = float(state.get("py", 0.0))
            pz_dm = float(state.get("pz", 0.0))
            held = bool(state.get("held", False))
            closed = bool(state.get("closed", False))
            flex = float(state.get("flex", 1.0 if closed else 0.0))
            tilt = float(state.get("tilt", 0.0))

            ee_target = c2r_to_mj(x_dm, y_dm, z_dm)
            ee_target[2] = max(0.11, ee_target[2] + TASK_EE_Z_OFFSET.get(t, 0.12))
            self.ee_target = ee_target
            self.held = held
            self._solve_panda_ik(ee_target)

            finger_open = 0.0182 if (t == 0 and held) else 0.04 * (1.0 - 0.85 * flex)
            if self.model.nq >= 9:
                self.data.qpos[7] = finger_open
                self.data.qpos[8] = finger_open
            if self.model.nu >= 8:
                self.data.ctrl[7] = 0.012 if (t == 0 and held) else finger_open

            item_body = TASK_ITEM_BODY.get(t)
            if item_body:
                base_z = TASK_ITEM_BASE_Z.get(t, 0.035)
                pos = c2r_to_mj(x_dm if held else px_dm, y_dm if held else py_dm, z_dm if held else pz_dm)
                pos[2] = max(base_z, pos[2] + base_z)
                self._set_free_body_pose(item_body, pos, tilt_rad=tilt)

            if t == 3:
                self._set_joint_qpos("coffee_button_press", 0.0085 if int(state.get("phase", 0)) >= 1 else 0.0)
                self._set_joint_qpos("milk_button_press", 0.0085 if bool(state.get("passed", False)) else 0.0)
            elif t == 6:
                ext = str(state.get("gate", "")) == "hand" or str(state.get("answer", "")) == "ready"
                self._set_joint_qpos("handover_extend", 0.104 if ext else 0.0)
            elif t == 7:
                self._set_joint_qpos("nurse_cross_slide", 0.22 if str(state.get("gate", "")) == "cross" else 0.0)

            mujoco.mj_forward(self.model, self.data)
            return {"ok": True, "task": self.task_idx, "sceneId": self.manifest[self.task_idx]["id"]}

    def update_camera(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self.lock:
            target = str(payload.get("target", "global"))
            c = self.persp_cam if target == "persp" else self.cam
            if "preset" in payload and target != "persp":
                self._apply_preset(int(payload["preset"]))
            if payload.get("home"):
                if target == "persp":
                    self._reset_persp_cam()
                else:
                    self._apply_preset(0)
            if "dAzimuth" in payload:
                c.azimuth = (float(c.azimuth) + float(payload["dAzimuth"])) % 360.0
                if target != "persp":
                    self.view_preset = 0
            if "dElevation" in payload:
                c.elevation = float(np.clip(float(c.elevation) + float(payload["dElevation"]), -89.0, -4.0))
                if target != "persp":
                    self.view_preset = 0
            if "dDistance" in payload:
                c.distance = float(np.clip(float(c.distance) + float(payload["dDistance"]), 0.35, 3.0))
            if "dPanX" in payload or "dPanY" in payload:
                az = math.radians(float(c.azimuth))
                dx = float(payload.get("dPanX", 0.0))
                dy = float(payload.get("dPanY", 0.0))
                c.lookat[0] += -math.sin(az) * dx + math.cos(az) * dy
                c.lookat[1] += math.cos(az) * dx + math.sin(az) * dy
            return {
                "ok": True,
                "target": target,
                "azimuth": round(float(c.azimuth), 1),
                "elevation": round(float(c.elevation), 1),
                "distance": round(float(c.distance), 3),
            }

    def render_camera(self, cam_name: str, depth: bool = False, small: bool = False) -> bytes:
        with self.lock:
            if self.model is None or self.data is None:
                return b""
            renderer = self.tri_renderer if small else self.feed_renderer
            if renderer is None:
                return b""

            if cam_name == "free" or cam_name == "persp":
                cam_arg: Any = self.persp_cam
            elif cam_name == "front":
                mujoco.mjv_defaultCamera(self.tmp_cam)
                self.tmp_cam.type = mujoco.mjtCamera.mjCAMERA_FREE
                self.tmp_cam.lookat[:] = [0.30, -0.13, 0.16]
                self.tmp_cam.distance = 1.34
                self.tmp_cam.azimuth = 90.0
                self.tmp_cam.elevation = -14.0
                cam_arg = self.tmp_cam
            elif cam_name == "top":
                mujoco.mjv_defaultCamera(self.tmp_cam)
                self.tmp_cam.type = mujoco.mjtCamera.mjCAMERA_FREE
                self.tmp_cam.lookat[:] = [0.30, -0.13, 0.05]
                self.tmp_cam.distance = 1.24
                self.tmp_cam.azimuth = 90.0
                self.tmp_cam.elevation = -88.0
                cam_arg = self.tmp_cam
            elif cam_name == "left":
                mujoco.mjv_defaultCamera(self.tmp_cam)
                self.tmp_cam.type = mujoco.mjtCamera.mjCAMERA_FREE
                self.tmp_cam.lookat[:] = [0.30, -0.13, 0.16]
                self.tmp_cam.distance = 1.38
                self.tmp_cam.azimuth = 180.0
                self.tmp_cam.elevation = -16.0
                cam_arg = self.tmp_cam
            elif cam_name == "oblique_r":
                mujoco.mjv_defaultCamera(self.tmp_cam)
                self.tmp_cam.type = mujoco.mjtCamera.mjCAMERA_FREE
                self.tmp_cam.lookat[:] = [0.30, -0.13, 0.15]
                self.tmp_cam.distance = 1.44
                self.tmp_cam.azimuth = 56.0
                self.tmp_cam.elevation = -28.0
                cam_arg = self.tmp_cam
            elif cam_name == "oblique_l":
                mujoco.mjv_defaultCamera(self.tmp_cam)
                self.tmp_cam.type = mujoco.mjtCamera.mjCAMERA_FREE
                self.tmp_cam.lookat[:] = [0.30, -0.13, 0.15]
                self.tmp_cam.distance = 1.44
                self.tmp_cam.azimuth = 132.0
                self.tmp_cam.elevation = -28.0
                cam_arg = self.tmp_cam
            elif cam_name == "wrist":
                ee = self._ee_pos()
                mujoco.mjv_defaultCamera(self.tmp_cam)
                self.tmp_cam.type = mujoco.mjtCamera.mjCAMERA_FREE
                self.tmp_cam.lookat[:] = [ee[0] + 0.03, ee[1] - 0.01, max(0.02, ee[2] - 0.24)]
                self.tmp_cam.distance = 0.30
                self.tmp_cam.azimuth = 115.0
                self.tmp_cam.elevation = -58.0
                cam_arg = self.tmp_cam
            elif cam_name == "side":
                cam_arg = "side_cam"
            else:
                cam_arg = self.cam

            if depth:
                renderer.enable_depth_rendering()
                renderer.update_scene(self.data, camera=cam_arg)
                d_img = renderer.render()
                renderer.disable_depth_rendering()
                rgb = colorize_depth(d_img, near=0.30, far=2.30)
            else:
                renderer.disable_depth_rendering()
                renderer.update_scene(self.data, camera=cam_arg)
                rgb = renderer.render()
            return encode_jpeg(rgb, quality=84)


ENGINE = C2RMuJoCoEngine()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send(self, code: int, body: bytes, mime: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_json(self, code: int, obj: Any) -> None:
        self._send(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/model":
            self._send_json(200, {"model": ""})
            return
        if path == "/api/mujoco/health":
            self._send_json(200, ENGINE.teleop_status())
            return
        if path == "/api/mujoco/frame":
            cam = qs.get("cam", [qs.get("view", ["global"])[0]])[0]
            if cam == "aux":
                cam = qs.get("auxMode", ["side"])[0]
            depth = qs.get("depth", ["0"])[0] in ("1", "true", "yes")
            small = qs.get("size", ["feed"])[0] == "tri"
            jpg = ENGINE.render_camera(cam, depth=depth, small=small)
            self._send(200, jpg, "image/jpeg")
            return

        if path in STATIC_FILES:
            fname, mime = STATIC_FILES[path]
            fpath = ROOT / fname
            if fpath.is_file():
                self._send(200, fpath.read_bytes(), mime)
                return

        self._send_json(404, {"error": "not found", "path": path})

    def do_POST(self) -> None:
        path = urllib.parse.urlsplit(self.path).path
        try:
            payload = self._read_json()
        except Exception:
            self._send_json(400, {"error": "invalid json"})
            return

        if path == "/api/mujoco/action":
            try:
                self._send_json(200, ENGINE.handle_teleop(payload))
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return
        if path == "/api/mujoco/sync":
            try:
                self._send_json(200, ENGINE.sync_state(payload))
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return
        if path == "/api/mujoco/camera":
            try:
                self._send_json(200, ENGINE.update_camera(payload))
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self._send_json(404, {"error": "unknown endpoint"})


def main() -> None:
    parser = argparse.ArgumentParser(description="C2R Playground Live MuJoCo 3-Camera Teleop Server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    server = HTTPServer((args.host, args.port), Handler)
    print(f"[C2R-MuJoCo] MuJoCo {mujoco.__version__} 3-Camera Teleop ready (10 scenes)", flush=True)
    print(f"[C2R-MuJoCo] Open http://{args.host}:{args.port}/         (Teleop 3-Cam Console)", flush=True)
    print(f"[C2R-MuJoCo] Open http://{args.host}:{args.port}/classic  (Classic C2R View)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
