import { episodes } from './sim/episodes.js?v=6'
import { studio } from './sim/studio.js?v=6'
let ep, tools
import { connect } from './sim/dive-web.js?v=6'
let dive
import { Feedback } from './sim/feedback.js?v=6'
import { init } from './sim/engine.js?v=6'
import { View } from './sim/view.js?v=6'
const $ = (s) => document.querySelector(s)
const all = (s) => document.querySelectorAll(s)

const CAMS = ['front', 'top', 'left', 'oblique_r', 'oblique_l', 'free']
const depthState = Object.fromEntries(CAMS.map((c) => [c, false]))
const stepOptions = [10, 20, 40]
let stepIdx = 1
let sim, view, feedback
let ready = false
let expandedCam = null

function refreshCam(cam) {
  if (view) view.draw($('#cam-' + cam), cam, depthState[cam])
}
function refreshAll() {
  for (const cam of CAMS) refreshCam(cam)
}

function applyStatus(st) {
  const sel = $('#scene-select')
  if (sel && sel.options.length === 0 && Array.isArray(st.scenes)) {
    for (const sc of st.scenes) {
      const opt = document.createElement('option')
      opt.value = sc.idx
      opt.textContent = `${String(sc.idx + 1).padStart(2, '0')} · ${sc.name}`
      sel.appendChild(opt)
    }
  }
  if (sel) sel.value = String(st.task)
  const meta = st.scenes[st.task]
  all('[data-suite]').forEach((b) =>
    b.classList.toggle(
      'active',
      Number(b.dataset.suite) === (st.task < 10 ? 0 : st.task < 12 ? 10 : 12),
    ),
  )
  $('#bench').hidden = !meta.source
  if (meta.source && !ep?.live()) {
    $('#source').textContent = meta.group + ' 改编 · 原任务 ↗'
    $('#source').href = meta.source
  }
  const wrist = (feedback.finalWrist || st.wrist()).map(Math.round)
  $('#angles').replaceChildren()
  if (meta.pose) {
    const labels = ['滚转', '俯仰', '偏航']
    labels.forEach((label, i) => {
      const el = document.createElement('span')
      el.textContent =
        label + ' ' + wrist[i + 3] + '° / ' + meta.pose[i + 3] + '°'
      el.classList.toggle(
        'match',
        Math.abs(wrist[i + 3] - meta.pose[i + 3]) <= 1,
      )
      $('#angles').appendChild(el)
    })
  }
  const gLabel = st.gripperMode === 'open' ? '张开' : '闭合'
  $('#grip-state').textContent = st.held
    ? '持有' + st.scenes[st.task].item
    : gLabel
  $('#goal').textContent = st.scenes[st.task].goal
  const pose = $('#pose')
  pose.classList.toggle('blocked', st.blocked)
  pose.textContent = st.blocked
    ? '检测到碰撞，已停止移动'
    : '腕部 XYZ  ·  ' +
      Array.from(st.position(st.hand), (v) => Math.round(v * 1000)).join(
        ' / ',
      ) +
      ' mm'
  if (meta.pose && st.held && !st.blocked)
    pose.textContent = st.aligned()
      ? '位置与姿态对齐，可以松手'
      : '腕部还需移动 XYZ  ' +
        meta.pose
          .slice(0, 3)
          .map((t, i) => t - wrist[i])
          .join(' / ') +
        ' mm'
  if (meta.pose && feedback.finalWrist)
    pose.textContent = '松手时 XYZ  ' + wrist.slice(0, 3).join(' / ') + ' mm'
  $('#step-toggle').textContent =
    `平移 ${Math.round(st.stepMm)}mm · 旋转 ${Math.round(st.rotDeg)}°`
}

function error(e) {
  console.error(e)
  ready = false
  $('.workspace').inert = true
  $('#boot').hidden = false
  $('#activity').textContent =
    '仿真加载失败，请检查网络或使用支持 WebGL 2 的新版浏览器。'
  $('#boot a').hidden = false
}
function sendAction(payload, auto = false) {
  if (!auto) dive?.stop()
  if (payload.action === 'set_step')
    stepIdx = stepOptions.indexOf(payload.stepMm)
  if (payload.action === 'load_task' || (payload.action === 'reset' && !auto))
    dive?.clear()
  if (!ready) return
  try {
    const old = sim.task
    if (payload.action !== 'load_task' && ep.live()) ep.mode(false)
    feedback.apply(payload)
    if (['load_task', 'reset'].includes(payload.action)) {
      view.freeHome =
        sim.task < 10
          ? null
          : sim.task < 12
            ? [0.39, -0.16, 0.22, 0.56, 68, -24]
            : [0.38, -0.16, 0.09, 0.55, 74, -37]
      view.move({ home: true })
    }
    if (old !== sim.task) view.setModel(sim.m, sim)
    if (payload.action === 'load_task') {
      $('#scene-select').value = String(sim.task)
      tools.reset()
      ep.select()
    }
    applyStatus(sim)
    if (payload.action !== 'set_step') {
      view.sync(sim.d)
      refreshAll()
    }
  } catch (e) {
    error(e)
  }
}
let frame
function queueFreeCamera(delta) {
  view.move(delta)
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0
      refreshCam('free')
    })
}
const freeStage = $('#free-stage')
if (freeStage) {
  let drag = null
  freeStage.addEventListener('contextmenu', (e) => e.preventDefault())
  freeStage.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }
    freeStage.setPointerCapture(e.pointerId)
  })
  freeStage.addEventListener('pointerup', () => (drag = null))
  freeStage.addEventListener('lostpointercapture', () => (drag = null))
  freeStage.addEventListener('pointermove', (e) => {
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    drag.x = e.clientX
    drag.y = e.clientY
    if (drag.pan) {
      queueFreeCamera({ dPanX: -dx * 0.0018, dPanY: dy * 0.0018 })
    } else {
      queueFreeCamera({ dAzimuth: -dx * 0.55, dElevation: -dy * 0.42 })
    }
  })
  freeStage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      queueFreeCamera({ dDistance: e.deltaY * 0.0012 })
    },
    { passive: false },
  )
  freeStage.addEventListener('dblclick', () => queueFreeCamera({ home: true }))
}

all('[data-act]').forEach((btn) => {
  btn.addEventListener('click', () => sendAction({ action: btn.dataset.act }))
})

all('[data-depth]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cam = btn.dataset.depth
    depthState[cam] = !depthState[cam]
    btn.classList.toggle('active', depthState[cam])
    refreshCam(cam)
  })
})

all('[data-expand]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cam = btn.dataset.expand
    const grid = $('#cam-grid')
    if (expandedCam === cam) {
      expandedCam = null
      grid.classList.remove('expanded')
      all('.cam-card').forEach((c) => c.classList.remove('is-expanded'))
    } else {
      expandedCam = cam
      grid.classList.add('expanded')
      all('.cam-card').forEach((c) =>
        c.classList.toggle('is-expanded', c.dataset.camCard === cam),
      )
    }
    refreshAll()
  })
})

all('[data-suite]').forEach(
  (b) =>
    (b.onclick = () =>
      sendAction({ action: 'load_task', task: Number(b.dataset.suite) })),
)
$('#scene-select').addEventListener('change', (e) => {
  sendAction({ action: 'load_task', task: Number(e.target.value) })
  e.target.blur()
})
$('#btn-reset').addEventListener('click', () =>
  ep.live() ? ep.rewind() : sendAction({ action: 'reset' }),
)
$('#step-toggle').addEventListener('click', () => {
  stepIdx = (stepIdx + 1) % stepOptions.length
  sendAction({ action: 'set_step', stepMm: stepOptions[stepIdx] })
})

const keyMap = {
  q: 'open',
  w: 'close',
  arrowup: 'forward',
  arrowdown: 'backward',
  arrowleft: 'left',
  arrowright: 'right',
  ' ': 'up',
  shift: 'down',
}
window.addEventListener('keydown', (e) => {
  if (!ready || e.metaKey || e.altKey || e.ctrlKey) return
  if ($('#config').open || e.isComposing) return
  if (e.key === 'Escape') dive.stop()
  if (e.key === 'Escape' && expandedCam)
    $('[data-expand="' + expandedCam + '"]').click()
  if (
    ['INPUT', 'TEXTAREA', 'SELECT', 'VIDEO'].includes(
      document.activeElement?.tagName,
    )
  )
    return
  const act = keyMap[e.key.toLowerCase()]
  if (!act) return
  e.preventDefault()
  sendAction({ action: act })
})

try {
  sim = await init()
  $('#activity').textContent = '正在初始化 Panda 机械臂和六路相机…'
  await new Promise((resolve) => setTimeout(resolve, 20))
  sim.load(0)
  feedback = new Feedback(sim, $('#feedback'), $('#operator'))
  view = new View()
  await view.badge()
  view.setModel(sim.m, sim)
  view.sync(sim.d)
  applyStatus(sim)
  refreshAll()
  ep = episodes(sim, refreshAll)
  dive = connect(sim, feedback, (p) => sendAction(p, true), ep)
  tools = studio(sim, feedback, dive, ep)
  dive.studio = tools
  $('#practice').onclick = () => {
    dive.stop()
    ep.mode(!ep.live())
  }
  ep.select()
  ready = true
  $('.workspace').inert = false
  $('#boot').hidden = true
  new ResizeObserver(refreshAll).observe($('#cam-grid'))
} catch (e) {
  error(e)
}
