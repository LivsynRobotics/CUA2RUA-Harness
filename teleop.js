(function () {
  const $ = (s) => document.querySelector(s)
  const all = (s) => document.querySelectorAll(s)

  const CAMS = ['front', 'top', 'left', 'oblique_r', 'oblique_l', 'free']
  const depthState = Object.fromEntries(CAMS.map((c) => [c, false]))
  const stepOptions = [10, 20, 40]
  let stepIdx = 1
  let seq = 0
  let busy = false
  let expandedCam = null

  const gripLabels = { open: '张开', close: '闭合' }

  function loadImg(el, url) {
    if (!el) return
    const img = new Image()
    img.onload = () => {
      el.src = img.src
    }
    img.src = url
  }

  function refreshCam(cam) {
    const t = `${Date.now()}_${++seq}`
    loadImg($(`#cam-${cam}`), `/api/mujoco/frame?cam=${cam}&depth=${depthState[cam] ? 1 : 0}&t=${t}`)
  }

  function refreshAll() {
    for (const cam of CAMS) refreshCam(cam)
  }

  function applyStatus(st) {
    if (!st || !st.ok) return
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
    $('#grip-state').textContent = gLabel
    $('#step-toggle').textContent = `平移 ${Math.round(st.stepMm)}mm · 旋转 ${Math.round(st.rotDeg)}°`
  }

  async function sendAction(payload) {
    if (busy) return
    busy = true
    try {
      const res = await fetch('/api/mujoco/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        applyStatus(await res.json())
        refreshAll()
      }
    } finally {
      busy = false
    }
  }

  // Only the single "自由视角" (#free-stage) is rotatable/zoomable
  let camInFlight = false
  let camPending = null

  async function flushFreeCamera() {
    if (camInFlight || !camPending) return
    camInFlight = true
    const payload = { ...camPending, target: 'persp' }
    camPending = null
    try {
      const res = await fetch('/api/mujoco/camera', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) refreshCam('free')
    } catch (_) {
    } finally {
      camInFlight = false
      if (camPending) flushFreeCamera()
    }
  }

  function queueFreeCamera(delta) {
    const merged = { ...(camPending || {}) }
    for (const k of ['dAzimuth', 'dElevation', 'dDistance', 'dPanX', 'dPanY']) {
      if (delta[k] !== undefined) merged[k] = (merged[k] || 0) + delta[k]
    }
    if (delta.home) merged.home = true
    camPending = merged
    flushFreeCamera()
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
        all('.cam-card').forEach((c) => c.classList.toggle('is-expanded', c.dataset.camCard === cam))
      }
    })
  })

  $('#scene-select').addEventListener('change', (e) => {
    sendAction({ action: 'load_task', task: Number(e.target.value) })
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
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return
    const act = keyMap[e.key.toLowerCase()]
    if (!act) return
    e.preventDefault()
    sendAction({ action: act })
  })

  fetch('/api/mujoco/health')
    .then((r) => r.json())
    .then((st) => {
      applyStatus(st)
      refreshAll()
    })
})()
