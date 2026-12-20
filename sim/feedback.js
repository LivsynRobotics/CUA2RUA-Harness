// UI-only checkpoints. Always let MuJoCo execute the action, including an early release.
export class Feedback {
  constructor(sim, output, actions) {
    this.sim = sim
    this.output = output
    this.actions = actions
    this.reset()
  }
  reset() {
    this.finalWrist = null
    this.pressed = 0
    this.peak = 0
    this.bin = null
    this.accepted = false
    this.paused = false
    this.moved = false
    this.actions.replaceChildren()
    this.message('')
  }
  message(text, bad = false) {
    this.output.textContent = text
    this.output.classList.toggle('failed', bad)
  }
  button(text, fn) {
    const btn = document.createElement('button')
    btn.className = 'chip-btn'
    btn.textContent = text
    btn.onclick = fn
    this.actions.appendChild(btn)
  }
  // A second operator on the same device can select a bin or acknowledge a handoff.
  pickup() {
    this.reset()
    const s = this.sim
    if (s.task === 4) {
      this.message('请质检员选择货位')
      for (const [label, y] of [
        ['合格 · 绿色', -0.05],
        ['返工 · 橙色', -0.21],
      ]) {
        this.button(label, () => {
          this.bin = y
          this.message('质检结果 · ' + label)
          this.actions.replaceChildren()
        })
      }
    }
    if (s.task === 6) {
      this.button('接收人确认接稳', () => {
        if (!this.inReach()) return this.message('请先将样本送至接收点')
        this.accepted = true
        this.actions.replaceChildren()
        this.message('接收人已确认，可以松手')
      })
    }
    if (s.task === 7) {
      this.button('模拟有人进入通道', () => {
        this.paused = true
        this.message('有人通过，请停止移动', true)
        this.actions.replaceChildren()
        this.button('确认人员已离开', () => {
          this.paused = false
          this.message(
            this.moved ? '未按要求停车，请重试' : '通道已清空，可以继续',
            this.moved,
          )
          this.actions.replaceChildren()
        })
      })
    }
  }
  inReach() {
    const s = this.sim
    const [x, y, z] = s.position(s.item)
    const { gx_mj, gy_mj } = s.scenes[s.task]
    return Math.hypot(x - gx_mj, y - gy_mj) < 0.04 && z >= 0.075 && z <= 0.16
  }
  // Scene 01 has its body origin at the bit tip. Inspect the actual landing,
  // including off-centre drops. A tip resting on the rim or table is outside.
  inCup() {
    const s = this.sim
    const cup = s.cup
    const [cx, cy, cz] = s.position(cup.body)
    const [x, y, z] = s.position(s.item)
    return (
      Math.hypot(x - cx, y - cy) < cup.radius &&
      z - cz >= cup.floor - 0.004 &&
      z - cz < cup.rim
    )
  }
  // Other exercises retain their release-time checks in metres.
  releaseOK() {
    const s = this.sim
    const [x, y, z] = s.position(s.item)
    const { gx_mj, gy_mj } = s.scenes[s.task]
    const dist = Math.hypot(x - gx_mj, y - (this.bin ?? gy_mj))
    switch (s.task) {
      case 1:
        return dist <= 0.045 && z >= 0.062 + 0.12 - 0.003
      case 2:
        return dist <= 0.024 && z <= 0.07 && this.peak <= 0.082
      case 4:
        return this.bin !== null && dist <= 0.04 && z <= 0.085
      case 5:
        return dist <= 0.03 && z <= 0.09 && this.peak >= 0.12
      case 6:
        return this.accepted && this.inReach()
      case 7:
        return dist <= 0.04 && z <= 0.085 && !this.paused && !this.moved
      case 8:
        return dist <= 0.025 && Math.abs(z - 0.12) <= 0.015
      case 9:
        return dist <= 0.03 && z <= 0.03
      case 11:
        return s.aligned()
      case 12:
        return dist < 0.035 && z > 0.03 && z <= 0.06
      case 13:
        return dist < 0.014 && z > 0.018 && z <= 0.062
      default:
        return false
    }
  }
  apply(payload) {
    const s = this.sim
    if (s.key && !['reset', 'load_task'].includes(payload.action)) {
      s.action(payload)
      this.message(s.key.message, s.key.failed)
      return
    }
    const releasing = payload.action === 'open' && s.held
    let ok = releasing && s.task !== 0 && this.releaseOK()
    if (payload.action !== 'set_step')
      this.finalWrist = releasing && s.scenes[s.task].pose ? s.wrist() : null
    const held = s.held
    const start = s.position(s.hand)
    s.action(payload)
    if (['reset', 'load_task'].includes(payload.action)) return this.reset()
    if (s.task === 3 && s.gripperMode === 'close') {
      for (const [i, body] of [...s.pressable].entries()) {
        const pressed =
          s.d.qpos[s.m.jnt_qposadr[s.m.body_jntadr[body]]] >= 0.003
        if (pressed && i === this.pressed) this.pressed++
      }
      if (this.pressed)
        this.message(
          this.pressed === 2
            ? '已完成 · 咖啡和牛奶键已依次按下'
            : '咖啡键已按下，请按牛奶键',
        )
    }
    if (s.task === 9) {
      this.message(
        this.releaseOK() ? '已完成 · 滑块进入绿圈' : '将滑块推入绿圈',
      )
    }
    if (!held && s.held) this.pickup()
    if (
      this.paused &&
      Math.hypot(...s.position(s.hand).map((v, i) => v - start[i])) > 0.002
    )
      this.moved = true
    if (s.held) {
      this.peak = Math.max(this.peak, s.position(s.item)[2])
      if (s.task === 6 && this.accepted && !this.inReach()) this.pickup()
      if (s.task === 1)
        this.message(this.releaseOK() ? '已完成 · 水瓶已抬起' : '')
    }
    if (releasing && s.task >= 12) {
      const [x, y, z] = s.position(s.item)
      ok =
        ok &&
        Math.hypot(x - 0.46, y + 0.21) < (s.task === 12 ? 0.042 : 0.021) &&
        Math.abs(z - (s.task === 12 ? 0.037 : 0.024)) < 0.012
    }
    if (releasing) {
      this.actions.replaceChildren()
      if (s.task === 0) {
        const landed = this.inCup()
        this.message(
          landed
            ? '已完成 · 螺丝刀已落入筒内'
            : '未入筒 · 重置后对准筒口上方再松手',
          !landed,
        )
        return
      }
      this.message(
        ok ? '已达到松手条件' : '失败 · 未达到目标就松手，可重置重试',
        !ok,
      )
    }
  }
}
