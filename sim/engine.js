import load from './mujoco.js'

async function unpack(name) {
  const res = await fetch(new URL(name + '.bin', import.meta.url))
  if (!res.ok) throw Error(name + ' HTTP ' + res.status)
  return new Uint8Array(
    await new Response(
      res.body.pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer(),
  )
}

export async function init() {
  const [mj, raw] = await Promise.all([
    unpack('engine').then((wasmBinary) => load({ wasmBinary })),
    unpack('models-v5'),
  ])
  let start = 4 + new DataView(raw.buffer).getUint32(0, true)
  const { manifest, files } = JSON.parse(
    new TextDecoder().decode(raw.subarray(4, start)),
  )
  // Only the opening exercise gets the wider cup. Keep the source archive intact.
  const first = manifest[0]
  first.goal = '将刀尖移到筒口上方，直接张开夹爪。落入筒内即成功，无需下降。'
  for (const [name, len] of files) {
    const path = '/assets/' + name
    mj.FS.mkdirTree(path.slice(0, path.lastIndexOf('/')))
    let bytes = raw.subarray(start, start + len)
    if (name === first.xml_path) bytes = practiceCup(bytes)
    mj.FS.writeFile(path, bytes, { canOwn: true })
    start += len
  }
  return new Teleop(mj, manifest)
}

// Scale the cup meshes and every collision proxy in the horizontal plane
// before MuJoCo compiles the scene. The rim and floor keep their original Z.
function practiceCup(bytes) {
  const scale = 2
  const xy = (_, attr, x, y, z) =>
    `${attr}="${Number(x) * scale} ${Number(y) * scale} ${z}"`
  const xml = new TextDecoder().decode(bytes)
    .replace(/<mesh name="tc_cup_(?:body|rim)"/g, tag =>
      tag + ` scale="${scale} ${scale} 1"`)
    .replace(/<geom name="cup_col_base"[^>]+>/, tag =>
      tag.replace(/size="([\d.]+) /, (_, r) => `size="${Number(r) * scale} `))
    .replace(/<geom name="cup_col_wall_\d+"[^>]+>/g, tag =>
      tag.replace(/(pos|size)="([^ ]+) ([^ ]+) ([^"]+)"/g, xy))
  return new TextEncoder().encode(xml)
}

const items = [
  'screwdriver',
  'water_bottle',
  'breakfast_egg',
  null,
  'qc_parcel',
  'industrial_gear',
  'sample_tube',
  'supply_box',
  'block_red',
  'push_slider',
]
const limits = [
  [0.12, 0.62],
  [-0.42, 0.14],
  [0.12, 0.62],
  [-45, 45],
  [-45, 45],
  [-90, 90],
]
const commands = [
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
const clip = (x, a, b) => Math.min(b, Math.max(a, x))
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)

// Solve (J J^T + lambda^2 I) x = e. Damping keeps all pivots positive.
function damped(J, e) {
  const A = J.map((a, i) => [
    ...J.map((b, j) => dot(a, b) + (i === j ? 0.07 ** 2 : 0)),
    e[i],
  ])
  for (let k = 0; k < 6; k++) {
    const p = A[k][k]
    for (let j = k; j <= 6; j++) A[k][j] /= p
    for (let i = 0; i < 6; i++)
      if (i !== k) {
        const f = A[i][k]
        for (let j = k; j <= 6; j++) A[i][j] -= f * A[k][j]
      }
  }
  return A.map((row) => row[6])
}

export class Teleop {
  constructor(mj, manifest) {
    this.mj = mj
    this.scenes = manifest.map((s, idx) => ({ ...s, idx }))
    this.stepMm = 20
    this.rotDeg = 3
  }
  load(task) {
    const { mj } = this
    if (task !== this.task) {
      const m = mj.MjModel.from_xml_path(
        '/assets/' + this.scenes[task].xml_path,
      )
      const d = new mj.MjData(m)
      for (const obj of [this.jp, this.jr, this.d, this.m]) obj?.delete()
      Object.assign(this, {
        m,
        d,
        task,
        jp: new mj.DoubleBuffer(3 * m.nv),
        jr: new mj.DoubleBuffer(3 * m.nv),
      })
      const body = (name) => mj.mj_name2id(m, 1, name)
      if (task === 0) {
        const wall = mj.mj_name2id(m, 5, 'cup_col_wall_0') * 3
        const floor = mj.mj_name2id(m, 5, 'cup_col_base') * 3
        this.cup = {
          body: body('tool_cup'),
          radius: m.geom_pos[wall] - m.geom_size[wall + 1],
          rim: m.geom_pos[wall + 2] + m.geom_size[wall + 2],
          floor: m.geom_pos[floor + 2] + m.geom_size[floor + 1],
        }
      }
      this.hand = body('hand')
      this.item =
        task >= 10 ? body('payload') : items[task] ? body(items[task]) : -1
      this.pressable = new Set(
        task === 3
          ? [body('coffee_button_cap'), body('milk_button_cap')]
          : task === 9
            ? [this.item]
            : [],
      )
      this.fingers = new Set([
        this.hand,
        body('left_finger'),
        body('right_finger'),
      ])
      this.arm = new Set([
        ...this.fingers,
        ...Array.from({ length: 7 }, (_, i) => body('link' + (i + 1))),
      ])
      for (let g = 0; g < m.ngeom; g++)
        if (m.geom_group[g] === 3 && this.arm.has(m.geom_bodyid[g])) {
          m.geom_contype[g] ||= 1
          m.geom_conaffinity[g] ||= 3
        }
    }
    const { m, d } = this
    mj.mj_resetDataKeyframe(m, d, 0)
    mj.mj_forward(m, d)
    this.target = [...this.position(this.hand), 0, 0, 0]
    this.held = task === 0 || !!this.scenes[task].pose
    this.gripperMode = this.held ? 'close' : 'open'
    this.blocked = false
  }
  wrist() {
    const r = this.d.xmat.subarray(this.hand * 9)
    const a = new THREE.Euler().setFromRotationMatrix(
      new THREE.Matrix4().set(
        r[0],
        -r[1],
        -r[2],
        0,
        r[3],
        -r[4],
        -r[5],
        0,
        r[6],
        -r[7],
        -r[8],
        0,
        0,
        0,
        0,
        1,
      ),
      'ZYX',
    )
    return [
      ...this.position(this.hand).map((v) => v * 1000),
      ...[a.x, a.y, a.z].map(THREE.MathUtils.radToDeg),
    ]
  }
  aligned() {
    const actual = this.wrist()
    return this.scenes[this.task].pose?.every(
      (goal, i) => Math.abs(goal - actual[i]) < (i < 3 ? 6 : 1.8),
    )
  }
  position(id) {
    return this.d.xpos.slice(id * 3, id * 3 + 3)
  }
  tip(offset = 0.10365) {
    return this.position(this.hand).map(
      (x, i) => x + offset * this.d.xmat[this.hand * 9 + i * 3 + 2],
    )
  }
  solve(target) {
    const { mj, m, d, jp, jr, hand } = this
    const r = target.slice(3).map((a) => (a * Math.PI) / 180)
    const desired = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(...r, 'ZYX'))
      .scale(new THREE.Vector3(1, -1, -1)).elements
    for (let n = 0; n < 16; n++) {
      mj.mj_kinematics(m, d)
      mj.mj_comPos(m, d)
      const pos = this.position(hand).map((x, i) => target[i] - x)
      const R = d.xmat
      const err = (i, j) =>
        desired[i] * R[hand * 9 + j * 3] +
        desired[i + 4] * R[hand * 9 + j * 3 + 1] +
        desired[i + 8] * R[hand * 9 + j * 3 + 2]
      const rot = [
        err(2, 1) - err(1, 2),
        err(0, 2) - err(2, 0),
        err(1, 0) - err(0, 1),
      ].map((x) => x * 0.5)
      if (Math.hypot(...pos) < 0.0008 && Math.hypot(...rot) < 0.015) break
      mj.mj_jacBody(m, d, jp, jr, hand)
      const J = [jp, jr].flatMap((buf, k) =>
        [0, 1, 2].map((i) =>
          buf
            .GetView()
            .slice(i * m.nv, i * m.nv + 7)
            .map((x) => x * (k ? 0.45 : 1)),
        ),
      )
      const x = damped(J, [...pos, ...rot.map((v) => v * 0.45)])
      for (let i = 0; i < 7; i++) {
        const dq = x.reduce((s, v, j) => s + v * J[j][i], 0)
        d.qpos[i] = clip(
          d.qpos[i] + 0.65 * dq,
          m.jnt_range[2 * i],
          m.jnt_range[2 * i + 1],
        )
      }
    }
    d.ctrl.set(d.qpos.subarray(0, 7))
  }
  sync() {
    const { m, d, item, task, hand } = this
    if (!this.held || item < 0 || !m.body_jntnum[item]) return
    const j = m.body_jntadr[item]
    if (m.jnt_type[j] !== 0) return
    const a = m.jnt_qposadr[j]
    d.qpos.set(this.tip(task === 0 ? 0.26965 : 0.10365), a)
    if (task === 0 || this.scenes[task].pose) {
      const r = d.xmat.subarray(hand * 9)
      const mat = new THREE.Matrix4().set(
        r[0],
        -r[1],
        -r[2],
        0,
        r[3],
        -r[4],
        -r[5],
        0,
        r[6],
        -r[7],
        -r[8],
        0,
        0,
        0,
        0,
        1,
      )
      const q = new THREE.Quaternion().setFromRotationMatrix(mat)
      d.qpos.set([q.w, q.x, q.y, q.z], a + 3)
    } else d.qpos.set([1, 0, 0, 0], a + 3)
  }
  collision() {
    const { m, d, arm, fingers } = this
    if (this.tip(0.112)[2] < 0.004) return true
    const held = this.held ? this.item : -1
    const contacts = d.contact
    try {
      for (let i = 0; i < d.ncon; i++) {
        const c = contacts.get(i)
        const { geom1, geom2, dist } = c
        c.delete()
        if (dist >= -0.0002) continue
        const a = m.geom_bodyid[geom1],
          b = m.geom_bodyid[geom2]
        if (a === b || m.body_parentid[a] === b || m.body_parentid[b] === a)
          continue
        if (fingers.has(a) && fingers.has(b)) continue
        if ((a === held && fingers.has(b)) || (b === held && fingers.has(a)))
          continue
        // Allow intentional fingertip contacts on the spring-loaded buttons and push block.
        if (
          this.gripperMode === 'close' &&
          ((fingers.has(a) && this.pressable.has(b)) ||
            (fingers.has(b) && this.pressable.has(a)))
        )
          continue
        if (a === held || b === held || arm.has(a) || arm.has(b)) return true
      }
      return false
    } finally {
      contacts.delete()
    }
  }
  action({ action, task, stepMm }) {
    if (action === 'load_task' || action === 'reset')
      return this.load(task ?? this.task)
    if (action === 'set_step') {
      this.stepMm = clip(stepMm, 5, 60)
      return
    }
    const { mj, m, d } = this
    this.blocked = false
    if (action === 'open' || action === 'close') {
      this.gripperMode = action
      d.ctrl[7] = d.qpos[7] = d.qpos[8] = action === 'open' ? 0.04 : 0
      if (action === 'open') {
        this.held = false
        // Allow a high drop and any rim bounce to settle before scoring.
        const steps = this.task === 0 ? 500 : 150
        for (let i = 0; i < steps; i++) mj.mj_step(m, d)
      } else if (
        this.task !== 9 &&
        this.item >= 0 &&
        Math.hypot(
          ...this.position(this.item).map((v, i) => v - this.tip()[i]),
        ) < (this.task >= 10 ? 0.042 : 0.18)
      )
        this.held = true
      mj.mj_forward(m, d)
      return
    }
    const key = commands.indexOf(action)
    if (key < 0) return
    const axis = key >> 1,
      start = this.target,
      goal = start.slice()
    goal[axis] +=
      (key % 2 ? 1 : -1) * (axis < 3 ? this.stepMm / 1000 : this.rotDeg)
    for (let i = 0; i < 6; i++) goal[i] = clip(goal[i], ...limits[i])
    for (let k = 1; k <= 16; k++) {
      const q = d.qpos.slice(),
        u = d.ctrl.slice()
      const candidate = start.map((x, i) => x + ((goal[i] - x) * k) / 16)
      this.solve(candidate)
      mj.mj_forward(m, d)
      this.sync()
      mj.mj_forward(m, d)
      if (this.collision()) {
        d.qpos.set(q)
        d.ctrl.set(u)
        mj.mj_forward(m, d)
        this.blocked = true
        break
      }
      if (this.pressable.size && this.gripperMode === 'close') {
        for (let j = 0; j < 3; j++) mj.mj_step(m, d)
      }
      this.target = candidate
    }
    if (!this.held) for (let i = 0; i < 15; i++) mj.mj_step(m, d)
  }
}
