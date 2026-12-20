// Dual-arm practice. Distances are metres, angles are degrees.
// The original RoboDojo meshes use the centre of the bow and the lock base.
// The key tip lies 52.85 mm below the bow and the slot top is at 55 mm.
const seatedHeight = .055 + .05285 - .025
const lock = [-0.12, -0.1]
const home = (side) => [side * 0.3, side === 1 ? -0.16 : -0.13, 0.105, 0, 0, 0]
const idle = (side) => ({ pose: home(side), tilt: 78, gap: 0.046 })
const rad = (x) => (x * Math.PI) / 180
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const axes = [
  'left',
  'right',
  'backward',
  'forward',
  'down',
  'up',
  'roll-',
  'roll+',
  'pitch-',
  'pitch+',
  'yaw-',
  'yaw+',
]
export const keyScene = {
  name: '双臂插入并转动钥匙',
  goal: '右臂夹起桌上钥匙，抬高 5 cm 后双臂交接。左臂对准左侧锁孔，插到底，顺时针转 60° 并保持。',
  pose: null,
  px_mj: 0.16,
  py_mj: -0.1,
  gx_mj: lock[0],
  gy_mj: lock[1],
  gz_mj: 0,
}
export const keyXML = `<mujoco model="dual_key">
 <compiler meshdir="../_panda_assets/assets"/>
 <option timestep=".002"/>
 <asset>
  <mesh name="key" file="key.msh"/>
  <mesh name="slot" file="key_slot.msh"/>
 </asset>
 <worldbody>
  <geom name="table_surface" type="box" size=".56 .57 .022" pos="0 0 -.022"/>
  <geom type="box" size="1 1 .04" pos="0 0 -.10" rgba=".21 .20 .19 1"/>
  <geom type="box" size="1 .03 .5" pos="0 .91 .3" rgba=".72 .70 .67 1"/>
  <geom type="box" size=".13 .06 .004" pos="0 -.384 .004" rgba=".06 .06 .07 1"/>
  <geom type="box" size=".116 .022 .0006" pos="0 -.359 .009" rgba="1 1 1 1"/>
  <geom type="box" size=".028 .84 .34" pos="-.75 0 .26" rgba=".82 .79 .72 1"/>
  <geom type="box" size=".028 .84 .34" pos=".75 0 .26" rgba=".82 .79 .72 1"/>
  <body name="payload" pos=".16 -.10 .005" euler="90 0 0">
   <freejoint/>
   <geom name="scan_key" mesh="key" type="mesh" rgba=".96 .95 .92 1" mass="0" contype="0" conaffinity="0"/>
   <geom type="cylinder" size=".010 .005" euler="90 0 0" group="3"/>
   <geom type="box" size=".004 .002 .023" pos="0 0 -.030" group="3"/>
  </body>
  <body name="lock" pos="${lock.join(' ')} 0">
   <geom type="box" pos=".003 0 .0545" size=".009 .0035 .0003" rgba=".07 .04 .03 1" contype="0" conaffinity="0"/>
   <joint type="hinge" axis="0 0 1" damping="1"/>
   <geom name="scan_key_slot" type="mesh" mesh="slot" rgba=".48 .25 .14 1" contype="0" conaffinity="0"/>
   <geom type="box" pos=".036 0 .0552" size=".009 .0015 .0002" rgba=".92 .75 .45 1" contype="0" conaffinity="0"/>
   <geom type="box" pos="0 0 .005" size=".034 .034 .005" group="3"/>
   ${[1, -1]
     .map(
       (
         s,
       ) => `<geom type="box" size=".035 .015 .0275" pos="0 ${s * 0.021} .0275" group="3"/>
    <geom type="box" size=".012 .006 .0275" pos="${s * 0.026} 0 .0275" group="3"/>`,
     )
     .join('')}
  </body>
  <body name="left_hand" mocap="true"/>
  <body name="hand" mocap="true"/>
 </worldbody>
</mujoco>`
function rotation([, , , roll, pitch, yaw], tilt = 0) {
  return new THREE.Quaternion().setFromEuler(
    new THREE.Euler(rad(roll + tilt), rad(pitch), rad(yaw), 'ZYX'),
  )
}
function write(q, buf, i) {
  buf.set([q.w, q.x, q.y, q.z], i)
}
export class DualKey {
  constructor(sim) {
    this.s = sim
    const { m, d, mj } = sim
    mj.mj_resetData(m, d)
    this.arms = [idle(-1), idle(1)]
    this.active = 1
    this.owner = -1
    this.seated = this.failed = this.done = this.transferred = false
    this.message = ''
    this.turn = 0
    this.sync()
  }
  sync() {
    const s = this.s,
      d = s.d
    this.arms.forEach(({ pose, tilt }, i) => {
      const point = new THREE.Vector3(...pose.slice(0, 3))
      // The right jaw grips the shaft, leaving the bow clear for the left jaw.
      if (i === 1)
        point.add(
          new THREE.Vector3(0, 0.031, 0).applyQuaternion(rotation(pose)),
        )
      d.mocap_pos.set(point.toArray(), i * 3)
      write(rotation(pose, tilt), d.mocap_quat, i * 4)
    })
    if (this.owner !== -1) {
      const p = this.arms[this.owner].pose
      d.qpos.set(p.slice(0, 3))
      const q = rotation(p, this.owner ? 90 : 0)
      if (this.arms[0].twist && !this.owner)
        q.multiply(
          new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 0, 1),
            rad(this.arms[0].twist),
          ),
        )
      write(q, d.qpos, 3)
    }
    d.qpos[7] = rad(this.turn)
    s.mj.mj_forward(s.m, d)
    s.held = this.owner !== -1
    s.gripperMode = this.arms[this.active].gap < 0.02 ? 'close' : 'open'
    s.blocked = false
  }
  // An explicit assisted transfer. The two grippers approach different ends.
  // Both the UI and the teaching recorder consume the same transition frames.
  *handover() {
    const [l, r] = this.arms
    const slide = function* (arm, end, tilt, frames) {
      const start = arm.pose.slice(),
        a = arm.tilt
      for (let k = 1; k <= frames; k++) {
        const t = (1 - Math.cos((Math.PI * k) / frames)) / 2
        arm.pose = start.map((x, i) => x + (end[i] - x) * t)
        arm.tilt = a + (tilt - a) * t
        yield
      }
    }
    const z = 0.165
    l.gap = 0.024
    yield* slide(r, [0.06, -0.1, z, 0, 0, -90], 0, 10)
    yield* slide(l, [0.06, -0.1, z, 0, -90, 0], 0, 12)
    l.twist = -90
    l.gap = 0.011
    this.owner = this.active = 0
    r.gap = 0.045
    yield* slide(r, [0.09, -0.1, z + 0.085, 0, 0, -90], 0, 5)
    yield* slide(r, home(1), 78, 10)
    for (const frame of slide(l, [0.06, -0.1, z, 0, 0, 0], 0, 9)) {
      l.twist = l.pose[4]
      yield frame
    }
    this.transferred = true
    this.message = '交接完成 · 左臂持钥匙，竖直插入后再转动'
  }
  action(action) {
    if (this.failed || (this.done && action !== 'open')) return
    if (this.motion) {
      if (action !== 'open') return
      this.motion = null
    }
    const s = this.s,
      a = this.arms[this.active],
      p = a.pose
    const holding = this.owner === this.active
    if (action === 'handover') {
      if (this.owner !== 1 || this.arms[1].pose[2] < 0.055 - 1e-6)
        this.message = '先用右臂夹住钥匙并抬高至少 5 cm'
      else {
        this.active = 1
        this.message = '正在交接'
        this.motion = this.handover()
        this.advance()
      }
      return
    }
    if (action === 'left_arm' || action === 'right_arm') {
      this.active = Number(action === 'right_arm')
    } else if (action === 'open') {
      a.gap = 0.046
      if (holding) {
        this.owner = -1
        if (!this.seated) {
          for (let i = 0; i < 300; i++) s.mj.mj_step(s.m, s.d)
        }
        if (!this.done) {
          this.failed = true
          this.message = '未完成 · 转锁前松手，请重置'
        }
      }
    } else if (action === 'close' && !holding) {
      a.tilt = 0
      const [x, y] = s.position(s.item)
      if (
        this.active === 1 &&
        this.owner === -1 &&
        Math.hypot(p[0] - x, p[1] - y) < 0.019 &&
        p[2] < 0.024
      ) {
        this.owner = 1
        a.gap = 0.005
        this.message = '右臂已夹住 · 抬高后交接'
      } else {
        a.gap = 0.002
        this.message =
          this.owner === -1 ? '未夹住 · 右臂对准钥匙杆再下降' : '请用双臂交接'
      }
    } else {
      const k = axes.indexOf(action)
      if (k < 0) return
      const j = k >> 1
      const delta = (k % 2 ? 1 : -1) * (j < 3 ? s.stepMm / 1000 : 3)
      const range = [
        [-0.37, 0.37],
        [-0.27, 0.18],
        [0.005, 0.32],
        [-45, 45],
        [-45, 45],
        [-90, 90],
      ][j]
      if (holding && this.seated && j !== 5 && j !== 2) {
        this.message = '钥匙在锁内，请先上提或转锁'
        return
      }
      const previous = p[j]
      p[j] = clamp(p[j] + delta, ...range)
      if (
        j < 2 &&
        p[2] < (holding && this.transferred ? 0.109 : 0.06) &&
        Math.hypot(p[0] - lock[0], p[1] - lock[1]) < 0.055
      ) {
        p[j] = previous
        this.message = '锁体阻挡，请上提后平移'
        return
      }
      if (j === 2 && !holding)
        a.tilt = clamp((78 * (p[2] - 0.005)) / 0.1, 0, 78)
      if (
        !(holding && this.transferred) &&
        Math.hypot(p[0] - lock[0], p[1] - lock[1]) < 0.06
      )
        p[2] = Math.max(p[2], 0.065)
      if (holding && this.transferred) {
        const distance = Math.hypot(p[0] - lock[0], p[1] - lock[1])
        const aligned =
          distance <= 0.007 &&
          Math.hypot(p[3], p[4]) <= 7 &&
          Math.abs(p[5] - this.turn) <= 6
        if (this.seated && j === 5) this.turn = p[5] = clamp(p[5], -60, 0)
        if (!this.seated && aligned && action === 'down' && p[2] <= seatedHeight) {
          this.seated = true
          p[5] = this.turn
        }
        if (this.seated && p[2] > seatedHeight) {
          this.seated = false
          this.turn = 0
        }
        p[2] = Math.max(
          p[2],
          this.seated ? 0.065 : distance < 0.055 && !aligned ? 0.109 : 0.055,
        )
        this.done = this.seated && this.turn === -60
        this.message = this.done
          ? '已完成 · 钥匙已插入并顺时针转动 60°'
          : this.seated
            ? '已插入 · 顺时针转动钥匙并保持'
            : distance < 0.055 && !aligned && p[2] <= 0.109
              ? '未对准锁孔，请抬高后调整'
              : '左臂持钥匙 · 对准锁孔再下降'
      }
    }
    this.sync()
  }
  advance() {
    if (!this.motion) return
    if (this.motion.next().done) this.motion = null
    this.sync()
  }
}
