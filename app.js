const $ = (s) => document.querySelector(s),
  all = (s) => document.querySelectorAll(s)
const icons = {
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  shuffle: 'M3 6h3q2 0 6 6t6 6h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3',
  cam: 'M3 6h12v12H3z M15 10l6-4v12l-6-4',
  focus: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M9 12h6m-3-3v6',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  plug: 'M14 4l-3 3m9 3-3 3M9 6l9 9m-8-8-4 4a5 5 0 0 0 7 7l4-4M6 18l-3 3',
  pad: 'M8 5h8q4 0 5 7l1 5q-1 5-6-1H8q-5 6-6 1l1-5q1-7 5-7M6 11h4m-2-2v4m7-1h.5m2-2h.5',
  open: 'M9 5H4v14h5m6 0h5V5h-5M10 12H6m2-2-2 2 2 2m6-2h4m-2-2 2 2-2 2',
  close: 'M9 5H4v14h5m6 0h5V5h-5M6 12h4m-2-2 2 2-2 2m10-2h-4m2-2-2 2 2 2',
  tool: 'M14 4l6 6-7 7-6-6zM10 14l-7 7M16 6l2-2 2 2-2 2',
  bottle: 'M10 3h4v4l3 4v9H7v-9l3-4zM7 12h10m0 5H7M10 6h4',
  step: 'M5 5l10 7-10 7zM18 5v14',
  run: 'M6 4l13 8-13 8z',
  stop: 'M5 5h14v14H5z',
}
const icon = (k) =>
  '<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  icons[k] +
  '"/></svg>'
all('[data-i]').forEach((i) => (i.innerHTML = icon(i.dataset.i)))
const names = {
  left: '左移',
  right: '右移',
  front: '向前',
  back: '向后',
  up: '上升',
  down: '下降',
  open: '松开',
  close: '夹紧',
}
const draw = makeScene($('#stage')),
  map = $('#map'),
  c = map.getContext('2d'),
  box = $('textarea')
let s,
  steps = 0,
  epoch = 0,
  running = false,
  api = false,
  bridge = '',
  records = [],
  timer
function log(text, style = '') {
  const row = document.createElement('div'),
    num = document.createElement('code'),
    desc = document.createElement('span')
  row.className = 'entry ' + style
  num.textContent = String(steps).padStart(2, '0')
  desc.textContent = text
  row.append(num, desc)
  $('#log').append(row)
  $('#log').scrollTop = $('#log').scrollHeight
  if ($('#log').childElementCount > 100) $('#log').firstChild.remove()
}
function note(msg) {
  clearTimeout(timer)
  $('#toast').textContent = msg
  timer = setTimeout(() => ($('#toast').textContent = ''), 2300)
}
function deltas() {
  const [x, z, y] = target(s)
  return [x - s.x, z - s.z, y - s.y].map((v) => Math.round(v * 100))
}
function info() {
  let [x, z, y] = deltas()

  return s.done
    ? s.passed
      ? '任务完成'
      : '任务失败'
    : [
        x < 0 ? '左' : '右',
        Math.abs(x),
        '  ',
        z < 0 ? '后' : '前',
        Math.abs(z),
        '  ',
        y < 0 ? '降' : '升',
        Math.abs(y),
      ].join('')
}
function grip() {
  return s.held ? '已夹持' + tasks[s.task].item : s.closed ? '夹爪已闭合' : '夹爪已打开'
}
function render(state = s) {
  draw(state)
  $('#readout').textContent = info()
  $('#body').value = s.body
  $('#grip').textContent =
    (s.body === 1 || s.body === 2
      ? { point: '指尖', pinch: '捏取', wrap: '包络', parallel: '对握' }[graspMode(s)] + ' · '
      : '') + grip()
  $('#count').textContent = steps + ' STEPS'
  c.clearRect(0, 0, 352, 256)
  c.lineWidth = 2
  c.strokeStyle = '#35404e'
  for (let i = 0; i < 9; i++) {
    c.beginPath()
    c.moveTo(16 + 40 * i, 8)
    c.lineTo(16 + 40 * i, 248)
    c.stroke()
  }
  for (let i = 0; i < 7; i++) {
    c.beginPath()
    c.moveTo(16, 8 + 40 * i)
    c.lineTo(336, 8 + 40 * i)
    c.stroke()
  }
  const px = (x) => 136 + 100 * x,
    pz = (z) => 128 + 100 * z
  c.lineWidth = 4
  c.strokeStyle = '#62ebcd'
  c.beginPath()
  const [mx, mz] = target(s)
  if (!s.held && ![0, 1].includes(s.task) && (s.task !== 2 || s.answer)) {
    c.fillStyle = '#67abff'
    c.fillRect(px(s.gx) - 9, pz(s.gz) - 9, 18, 18)
  }
  c.arc(px(mx), pz(mz), 24, 0, Math.PI * 2)
  c.stroke()
  c.translate(px(state.x), pz(state.z))
  c.fillStyle = '#ffa54b'
  c.beginPath()
  c.arc(0, 0, 9, 0, Math.PI * 2)
  c.fill()
  for (let k of [-1, 1]) c.fillRect(17 * k - 3, -14, 6, 28)
  c.resetTransform()
}
let midMotion = null
const sliders = ['拇指', '食指', '中指', '无名指', '小指'].map((name, i) => {
  const row = document.createElement('label'),
    input = document.createElement('input')
  input.type = 'range'
  input.min = 0
  input.max = 100
  input.step = 1
  row.textContent = name
  row.append(input)
  $('#sliders').append(row)
  input.oninput = () => {
    if (s.done && !s.held) return
    const value = input.valueAsNumber / 100
    if (running && midMotion && s.held && i < 2 && value < 0.65) s = midMotion
    stop()
    const digits = s.digits?.slice() || Array(5).fill(+s.closed)
    digits[i] = value
    const pressure = Math.min(digits[0], digits[1])
    if (s.closed && pressure < 0.65) {
      start(true, 'open')
      return
    }
    if (!s.closed && pressure >= 0.85) {
      start(true, 'close')
      return
    }
    s.digits = digits
    render()
    controls()
  }
  return input
})

$('#body').onchange = () => {
  stop()
  s.digits = null
  $('#joints').open = false
  s.body = +$('#body').value
  render()
  controls()
  log('已切换到' + bodies[s.body])
}
const cleared = new Set()
const digits = (n) => String(n + 1).padStart(2, '0')
const options = {
  qc: [
    ['pass', '合格 · 绿区'],
    ['reject', '返工 · 橙区'],
  ],
  hand: [['ready', '我已接稳']],
}
function controls() {
  const t = tasks[s.task]
  $('#joints').hidden = ![1, 2].includes(s.body)
  sliders.forEach((slider, i) => {
    slider.value = 100 * (s.digits?.[i] ?? Number(s.closed))
    slider.disabled = s.done && !s.held
  })
  $('#run').innerHTML = running
    ? icon('stop') + '停止'
    : s.done
      ? icon('reset') + '再来一次'
      : s.gate
        ? '等待确认'
        : icon('run') + (api ? '运行模型' : '运行演示')
  $('#run').disabled = !!s.gate
  $('#step').disabled = running || s.done || !!s.gate
  box.disabled = false
  all('[data-act]').forEach((b) => (b.disabled = s.done && !(s.held && b.dataset.act === 'open')))
  $('#hint').textContent = api ? '将发送仿真画面 · 每轮最多 36 步' : 'Enter 发送 · 可在运行中发指令接管'
  $('#badge').textContent = api ? '视觉模型' : '本地规则'
  $('#mode').textContent = api ? '模型已接入' : '接入模型'
  $('#category').textContent = digits(s.task) + ' / 5　·　' + t.group
  $('#title').textContent = t.name + '  ⌄'
  $('#guide').className = s.gate || (s.done && !s.passed) ? 'attention' : ''
  $('#guide').textContent =
    (s.done ? (s.passed ? '✓ 完成 · ' : '失败 · ') : s.gate ? '人工确认 · ' : '→ ') + hint(s)
  $('#human').replaceChildren()
  for (let [id, text] of options[s.gate] || []) {
    let btn = document.createElement('button')
    btn.textContent = text
    btn.dataset.response = id
    btn.onclick = () => {
      if (!respond(s, id)) return
      log('人工 · ' + text, 'success')
      records.push(text)
      render()
      controls()
      if (resume) start(false, null, resume)
    }
    $('#human').append(btn)
  }
  $('#score').textContent = cleared.size + '/5'
}
function library() {
  stop()
  $('#summary').textContent = '本次完成 ' + cleared.size + ' / 5'
  $('#cards').replaceChildren()
  for (let t of tasks) {
    const b = document.createElement('button')
    b.dataset.task = t.id
    b.className = t.id === s.task ? 'selected' : ''
    b.innerHTML =
      '<img alt="" src="' +
      previews[t.id] +
      '"><span><small>' +
      digits(t.id) +
      '　' +
      t.group +
      '</small><b>' +
      t.name +
      (cleared.has(t.id) ? ' ✓' : '') +
      '</b><small>' +
      bodies[defaults[t.id]] +
      '</small></span>'
    b.onclick = () => {
      $('#gallery').close()
      reset(t.id)
    }
    $('#cards').append(b)
  }
  $('#gallery').showModal()
}
$('#title').onclick = $('#library').onclick = library
$('#hide').onclick = () => $('#gallery').close()
$('#prev').onclick = () => reset((s.task + tasks.length - 1) % tasks.length)
$('#next').onclick = () => reset((s.task + 1) % tasks.length)
let resume = false,
  promptGoal = '',
  cloudAgent = null
function reset(task, random = false) {
  $('#joints').open = false
  midMotion = null
  controller?.abort()
  epoch++
  running = false
  resume = false
  steps = 0
  records = []
  const prev = s
  do {
    s = initial(task, random)
  } while (random && s.px === prev.px && s.pz === prev.pz && s.gx === prev.gx && s.gz === prev.gz)
  if (prev?.task === task) s.body = prev.body
  $('#log').replaceChildren()
  $('#toast').textContent = ''
  $('#goal').textContent = tasks[task].goal
  box.value = ''
  promptGoal = ''
  log('现在可以操作' + tasks[task].item + '。橙点表示手部位置，绿圈表示目标。', 'intro')
  render()
  controls()
}
function result() {
  if (s.passed) cleared.add(s.task)
  log((s.passed ? '成功 · ' : '失败 · ') + s.reason, s.passed ? 'success' : 'warn')
  note(s.passed ? '✓ ' + s.reason : '失败 · ' + s.reason)
  controls()
}
function move(a) {
  return moveState(s, a)
}
function next() {
  return choose(s)
}
async function perform(a, id, source) {
  let before = { ...s },
    err = moveState(s, a)
  steps++
  if (['open', 'close'].includes(a)) s.digits = null
  const falling = a === 'open' && before.held
  const duration = s.gate ? 610 : falling ? 510 : 215
  let msg =
    source +
    ' · ' +
    names[a] +
    '　' +
    (err || (field[a] ? '40 mm' : '') + (a === 'close' && !s.held ? '未夹到物品' : ''))
  log(msg, err ? 'warn' : '')
  records.push(msg)
  if (err) note(err)
  let start = performance.now()
  await new Promise((resolve) => {
    function tick(t) {
      if (epoch !== id) return resolve()
      let u = Math.min(1, (t - start) / duration),
        frame = { ...s }
      for (let k of ['x', 'y', 'z']) frame[k] = before[k] + (s[k] - before[k]) * u * u * (3 - 2 * u)
      if (s.gate && !before.gate) {
        frame.signal = u * u * (3 - 2 * u)
        if (s.gate === 'hand') frame.offer = frame.signal
      }
      if (falling) {
        const u2 = Math.min(1, u * 1.37)
        frame.py = before.y + (s.py - before.y) * u2 * u2
        frame.tilt = s.tilt * Math.pow(Math.max(0, (u - 0.42) / 0.58), 2)
      }
      frame.dropping = falling
      if (before.digits && ['open', 'close'].includes(a))
        frame.digits = before.digits.map((v) => v + (Number(s.closed) - v) * u)
      frame.flex = Number(before.closed) + (Number(s.closed) - Number(before.closed)) * u
      midMotion =
        field[a] && before.held && u < 1 ? { ...before, x: frame.x, y: frame.y, z: frame.z } : null

      render(frame)
      if (u < 1) requestAnimationFrame(tick)
      else resolve()
    }
    requestAnimationFrame(tick)
  })
  if (id !== epoch) return
  if (s.done && !before.done) result()
  else if (s.gate) {
    log(hint(s), 'warn')
    note(hint(s))
  }
  controls()
  return !err
}
let controller
function stop() {
  resume = false
  if (!running) return
  midMotion = null
  epoch++
  controller?.abort()
  running = false
  render()
  controls()
  if (s.done) {
    result()
    return
  }
  log('已停止，可手动接管。')
}
function screenshot() {
  const frame = document.createElement('canvas')
  frame.width = 1024
  frame.height = 800
  const g = frame.getContext('2d'),
    canvas = $('#stage canvas')
  g.fillStyle = '#151b23'
  g.fillRect(0, 0, 1024, 800)
  const f = Math.min(1024 / canvas.width, 600 / canvas.height)
  g.drawImage(canvas, (1024 - canvas.width * f) / 2, 0, canvas.width * f, canvas.height * f)
  g.drawImage(map, 750, 600, 260, 190)
  g.drawImage($('#aux'), 780, 10, 230, 167)
  g.fillStyle = '#10161d'
  g.fillRect(780, 177, 230, 30)
  g.fillStyle = 'white'
  g.font = '16px sans-serif'
  g.fillText($('#axis').textContent + ' ' + $('#height').textContent, 787, 199)
  g.fillStyle = 'white'
  g.font = '24px sans-serif'
  ;[
    '目标偏移 mm    ' + info(),
    grip() + '  ·  ' + hint(s),
    'left 左移    right 右移    front 向前    back 向后',
    'up 上升    down 下降    open 松开    close 夹紧',
  ].forEach((line, i) => g.fillText(line, 25, 640 + i * 44))
  return frame.toDataURL('image/jpeg', 0.87)
}
async function modelAction() {
  controller = new AbortController()
  if (cloudAgent) {
    const answer = await cloudAgent.ask(promptGoal || tasks[s.task].goal, controller.signal, true)
    if (answer.reason) log(answer.reason, 'intro')
    return answer.action
  }
  const response = await fetch('/step', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: controller.signal,
    body: JSON.stringify({
      image: screenshot(),
      goal: tasks[s.task].goal,
      instruction: promptGoal || tasks[s.task].goal,
      history: records.slice(-6),
    }),
  })
  if (!response.ok) throw Error('模型请求失败，请检查本地服务和模型配置 (' + response.status + ')')
  const { action } = await response.json()
  if (action === 'stop') return null
  if (!Object.hasOwn(names, action)) throw Error('模型未返回有效操作')
  return action
}
async function start(single = false, manual = null, budget = 36) {
  if (running && manual === 'open' && midMotion) s = midMotion
  if (running) stop()
  if (s.done && !(manual === 'open' && s.held)) return
  if (s.gate && !manual) {
    note(hint(s))
    return
  }
  const id = ++epoch,
    direct = manual
  resume = 0
  running = true
  controls()
  const n = single || direct ? 1 : budget
  try {
    for (let i = 0; i < n && (!s.done || manual); i++) {
      let a = direct || (api ? await modelAction() : next())
      if (id !== epoch) return
      if (!a) {
        log('模型选择停止')
        break
      }
      resume = n - i - 1
      const ok = await perform(a, id, manual ? '手动' : api ? '模型' : '规则')
      if (!ok || id !== epoch || s.gate) break
      if (n > 1 && !resume && !s.done) log('已到 36 步上限。', 'warn')
      if (!s.done && n > 1) await new Promise((r) => setTimeout(r, 125))
      if (epoch !== id) return
    }
  } catch (e) {
    if (id === epoch) log(e.message, 'warn')
  } finally {
    if (id === epoch) {
      running = false
      controls()
    }
  }
}
$('#shuffle').onclick = () => reset(s.task, true)
$('#reset').onclick = () => reset(s.task)
$('#run').onclick = () => {
  promptGoal = ''
  running ? stop() : s.done ? reset(s.task) : start()
}
$('#step').onclick = () => {
  promptGoal = ''
  start(true)
}
all('[data-act]').forEach((b) => (b.onclick = () => start(true, b.dataset.act)))

document.onkeydown = (e) => {
  if (e.key === 'Escape') {
    stop()
    return
  }
  if (
    e.target.tagName === 'INPUT' ||
    e.target === $('#body') ||
    e.target === box ||
    $('dialog[open]') ||
    e.metaKey ||
    e.altKey ||
    e.ctrlKey ||
    e.repeat
  )
    return
  let a = { w: 'back', a: 'left', s: 'front', d: 'right' }[e.key.toLowerCase()]
  if (a) start(true, a)
}
$('#connect').onclick = () => {
  stop()
  $('#status').textContent = bridge
    ? '已检测到本地模型服务 · ' + bridge
    : '当前为静态版，无需登录即可操作。请勿把 API 密钥填进指令框。'
  $('#info').hidden = !!bridge
  $('#cloud').hidden = !!bridge
  $('#authorize').textContent = cloudAgent
    ? '切换模型'
    : location.protocol === 'https:'
      ? '使用 OpenRouter 授权'
      : '请在公网 HTTPS 版本授权'
  $('#authorize').disabled = location.protocol !== 'https:'
  $('#disconnect').hidden = !cloudAgent
  if (cloudAgent) $('#status').textContent = '当前模型 · ' + cloudAgent.model

  $('#toggle').hidden = !bridge
  $('#toggle').textContent = api ? '切回本地规则' : '启用视觉模型'
  $('#model').showModal()
}
$('#dismiss').onclick = () => $('#model').close()
$('#toggle').onclick = () => {
  api = !api
  controls()
  $('#model').close()
}
if (location.protocol === 'file:') $('#download').hidden = true
if (location.hostname === '127.0.0.1')
  fetch('/model')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.model) {
        bridge = data.model
        $('#mode').textContent = '启用模型'
      }
    })
    .catch(() => {})
reset(0)
