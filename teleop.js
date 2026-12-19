import { Feedback } from './sim/feedback.js'
import { init } from './sim/engine.js'
import { View } from './sim/view.js'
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
function sendAction(payload) {
  if (!ready) return
  try {
    const old = sim.task
    feedback.apply(payload)
    if (['load_task', 'reset'].includes(payload.action))
      view.move({ home: true })
    if (old !== sim.task) view.setModel(sim.m)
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

$('#scene-select').addEventListener('change', (e) => {
  sendAction({ action: 'load_task', task: Number(e.target.value) })
  e.target.blur()
})
$('#btn-reset').addEventListener('click', () => sendAction({ action: 'reset' }))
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
  if (e.key === 'Escape' && expandedCam)
    $('[data-expand="' + expandedCam + '"]').click()
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName))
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
  view.setModel(sim.m)
  view.sync(sim.d)
  applyStatus(sim)
  refreshAll()
  ready = true
  $('.workspace').inert = false
  $('#boot').hidden = true
  new ResizeObserver(refreshAll).observe($('#cam-grid'))
} catch (e) {
  error(e)
}
