// Coordinates in decimetres, independently of the renderer.
const defaults = [0, 2, 3, 1, 2]
const bodies = ['工业机械臂', '双臂人形机器人', '五指灵巧手', '龙门机器人']
function graspMode(s) {
  if ([0, 3].includes(s.task)) return 'pinch'
  if (s.task === 1) return 'wrap'
  return 'parallel'
}
const tasks = [
  [
    '实机同款',
    '螺丝刀入筒',
    '螺丝刀',
    '将刀尖放进筒口，降到 40 mm 再松开。',
    '螺丝刀已入筒',
    0,
    0,
    1.6,
    0.8,
    0.4,
    3.0,
    0.205,
  ],
  [
    '家庭 · 实机同款',
    '抓取水瓶',
    '水瓶',
    '在瓶身处夹紧，垂直抬高 120 mm。',
    '水瓶已抬高 120 mm',
    1.2,
    -0.8,
    1.2,
    -0.8,
    1.2,
    2.49,
    0.309,
  ],
  [
    '工厂',
    '质检分拣',
    '包裹',
    '提起包裹，等待质检员选择去向，再送往指定货位。',
    '包裹已送达指定货位',
    -0.4,
    0,
    1.6,
    -0.8,
    0,
    1.63,
    0.35,
  ],
  [
    '医院',
    '样本交接',
    '样本管',
    '把密封样本管递到接收点。等对方确认接稳后再松开。',
    '样本已交接',
    -0.4,
    -0.4,
    1.6,
    0.4,
    0.8,
    1.99,
    0.17,
  ],
  [
    '经典基准',
    '积木堆叠',
    '红色积木',
    '抓起红色积木，放到蓝色积木正上方，接触后松开。',
    '红色积木已叠稳',
    -0.4,
    -0.4,
    1.2,
    0.4,
    0.8,
    1.66,
    0.36,
  ],
].map(([group, name, item, goal, success, px, pz, gx, gz, gy, height, radius], id) => ({
  group,
  name,
  item,
  goal,
  success,
  px,
  pz,
  gx,
  gz,
  gy,
  height,
  radius,
  id,
}))
const round = (v) => Math.round(v * 10) / 10
const field = { left: 'x', right: 'x', back: 'z', front: 'z', up: 'y', down: 'y' }
function initial(task, random = false) {
  const { px, pz, gx, gz, gy } = tasks[task]
  const s = {
    task,
    body: defaults[task],
    x: 0,
    y: 1.6,
    z: 0,
    px,
    pz,
    py: 0,
    gx,
    gz,
    gy,
    held: task === 0,
    closed: task === 0,
    done: false,
    passed: false,
    reason: '',
    gate: '',
    answer: '',

    tilt: 0,
  }
  if (random) {
    const sign = Math.random() < 0.5 ? 1 : -1
    if (task === 0) {
      s.gx = round(0.8 + 0.4 * Math.floor(Math.random() * 3))
      s.gz = sign * 0.8
    } else if (task === 1) {
      s.px = s.gx = round(0.4 + 0.4 * Math.floor(Math.random() * 4))
      s.pz = s.gz = sign * 0.8
    } else {
      s.pz = sign * 0.8
      if (task === 4) s.gz = -sign * 0.8
    }
  }
  return s
}
// The current waypoint is shown to both the person and the model.
function target(s) {
  const { task: t, x, z, y, px, pz, gx, gz, gy } = s
  if (!s.held) return s.done ? [gx, gz, gy] : [px, pz, 0]
  if (t === 1) return [px, pz, 1.2]
  return [gx, gz, gy]
}
function clearance(s) {
  if (s.task === 4 || s.task === 0) return 1.2
  return 0.8
}
function hint(s) {
  if (s.done) return s.reason
  if (s.gate) return { qc: '质检员决定包裹去向', hand: '等待接收人确认' }[s.gate]
  if (!s.held) return s.closed ? '空夹，请松开后重试' : '对准并夹紧' + tasks[s.task].item
  if (s.task === 1) return '垂直抬升水瓶'
  if (s.task === 2 && !s.answer) return '抬升至 80 mm 送检'
  if (s.task === 3 && s.answer) return '对方已接稳，可以松开'
  if (s.x === s.gx && s.z === s.gz && s.y === s.gy) return '已到位，可以松开'
  if ((s.x !== s.gx || s.z !== s.gz) && s.y < clearance(s)) return '先升到 ' + clearance(s) * 100 + ' mm'
  return '对准目标后下降'
}
function finish(s, ok, reason) {
  s.done = true
  s.passed = ok
  s.gate = ''
  s.reason = ok ? tasks[s.task].success : reason
}
function respond(s, choice) {
  const allowed = { qc: ['pass', 'reject'], hand: ['ready'] }
  if (!allowed[s.gate]?.includes(choice)) return false
  if (s.gate === 'qc') s.gz = choice === 'pass' ? -0.8 : 0.8
  s.answer = choice
  s.gate = ''
  return true
}
function eventCheck(s) {
  if (s.done || !s.held || s.answer || s.gate) return
  if (s.task === 2 && s.y >= 0.8) s.gate = 'qc'

  if (s.task === 3 && s.x === s.gx && s.z === s.gz && s.y === s.gy) s.gate = 'hand'
}
function release(s) {
  s.closed = false
  if (!s.held) return
  s.held = false
  const { task: t, x, y, z, gx, gz, gy } = s
  const at = x === gx && z === gz
  const missing = { 2: '尚未完成质检', 3: '对方还没有接稳' }[t]
  let error =
    t === 1
      ? '水瓶未完成抬升就松开了'
      : missing && !s.answer
        ? missing
        : !at
          ? '松手位置偏离目标 ' + Math.round(Math.hypot(x - gx, z - gz) * 100) + ' mm'
          : y !== gy
            ? '松手高度应为 ' + gy * 100 + ' mm'
            : ''
  s.px = x
  s.pz = z
  // Land on the supporting surface, including a partial overlap.
  const overlap = Math.abs(x - gx) < 0.76 && Math.abs(z - gz) < 0.76
  s.py =
    t === 0 && at
      ? 0.12
      : t === 4 && overlap
        ? 0.8
        : t === 3 && at && s.gate === 'hand'
          ? 0.8
          : t === 3 && at && s.answer
            ? 0.8
            : 0
  if (error && ((t === 0 && !at) || (t === 3 && !s.py) || t === 1)) {
    s.tilt = ((x < gx ? 1 : -1) * Math.PI) / 2
    s.py = { 0: 0.23, 1: 0.32, 3: 0.18 }[t]
  }
  if (!s.done) finish(s, !error, error)
}
function moveState(s, a) {
  // Even after a failed transport or a successful lift, the user can let go.
  if (a === 'open') {
    release(s)
    return
  }
  if (s.done) return
  if (s.gate) {
    finish(s, false, '未等待人工确认')
    return
  }
  const { task: t, x, y, z, px, pz } = s
  if (a === 'close' && !s.held && y < clearance(s) && y !== 0) return '尚未到抓取高度'
  if (a === 'close') {
    s.closed = true
    if (!s.held && x === px && z === pz && y === 0) s.held = true
  } else {
    let k = field[a]
    const v = round(s[k] + (['left', 'back', 'down'].includes(a) ? -0.4 : 0.4))
    if (v < { x: -1.2, z: -1.2, y: 0 }[k] || v > { x: 2, z: 1.2, y: 2 }[k]) return '已到工作区边界'
    const nx = k === 'x' ? v : x,
      nz = k === 'z' ? v : z,
      ny = k === 'y' ? v : y
    const sideways = k !== 'y'
    if (sideways && y < clearance(s) && !(s.held && t === 1))
      return '先抬高到 ' + clearance(s) * 100 + ' mm 再平移'
    if (!s.held && ny < clearance(s) && (s.closed || nx !== px || nz !== pz))
      return '请张开手指并对准物体后下降'
    if (s.held && t === 0) {
      if (ny < 0.4) return '已到筒底限位'
      if (ny < 1.2 && Math.hypot(nx - s.gx, nz - s.gz) < 0.71 && (nx !== s.gx || nz !== s.gz))
        return '刀尖碰到筒沿，请先抬高'
    }
    if (s.held && t === 4 && ny < 0.8 && Math.abs(nx - s.gx) < 0.76 && Math.abs(nz - s.gz) < 0.76)
      return '蓝色积木阻挡下降'
    if (s.held && t === 3 && s.answer && ny < 0.8) return '接收人已经托住样本'
    s[k] = v
    if (s.held) {
      if (t === 1) {
        if (s.x !== px || s.z !== pz) finish(s, false, '水瓶偏离垂直提起路径')
        else if (s.y >= 1.2) finish(s, true)
      }
      if (t === 3 && s.answer && (s.x !== s.gx || s.z !== s.gz || s.y !== s.gy)) s.answer = ''
    }
  }
  eventCheck(s)
}
function choose(s) {
  if (s.gate || s.done) return null
  if (!s.held && s.closed) return 'open'
  const [tx, tz, ty] = target(s)
  if (s.task === 2 && s.held && !s.answer) return 'up'
  if ((tx !== s.x || tz !== s.z) && s.y < clearance(s)) return 'up'
  if (tx !== s.x) return tx > s.x ? 'right' : 'left'
  if (tz !== s.z) return tz > s.z ? 'front' : 'back'
  if (ty !== s.y) return ty > s.y ? 'up' : 'down'

  return s.held ? 'open' : 'close'
}
