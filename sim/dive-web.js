// LivsynDive Web for the MuJoCo console. The only writable surface is the action list below.
const $ = (id) => document.getElementById(id)
const names = {
  right: '右移',
  left: '左移',
  forward: '前进',
  backward: '后退',
  up: '上升',
  down: '下降',
  open: '张开',
  close: '闭合',
  'roll+': '滚转+',
  'roll-': '滚转-',
  'pitch+': '俯仰+',
  'pitch-': '俯仰-',
  'yaw+': '偏航+',
  'yaw-': '偏航-',
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
function screenshot(ep) {
  const c = document.createElement('canvas')
  c.width = 900
  c.height = 600
  const g = c.getContext('2d')
  let i = 0
  for (const src of ep.live()
    ? ep.videos()
    : document.querySelectorAll('.cam-body canvas')) {
    if (!src.clientWidth) continue
    const large = !!document.querySelector('.is-expanded') && !ep.live()
    const w = large ? 900 : 300,
      h = large ? 600 : 300,
      sw = src.videoWidth || src.width,
      sh = src.videoHeight || src.height,
      ratio = Math.min(w / sw, h / sh)
    g.drawImage(
      src,
      (i % 3) * w + (w - sw * ratio) / 2,
      Math.floor(i / 3) * h + (h - sh * ratio) / 2,
      sw * ratio,
      sh * ratio,
    )
    i++
  }
  return c.toDataURL('image/jpeg', 0.82)
}
function routeURL(value) {
  const u = new URL(value)
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash)
    throw Error('请使用不含凭证和查询参数的 HTTPS 地址。')
  u.pathname = u.pathname.replace(/\/+$/, '')
  if (!u.pathname.endsWith('/chat/completions'))
    u.pathname = u.pathname.replace(/\/$/, '') + '/chat/completions'
  return u.href
}
function demonstration(meta) {
  if (meta.pose) {
    const r = meta.pose.slice(3)
    return ['roll', 'pitch', 'yaw']
      .map((axis, i) => [axis + (r[i] > 0 ? '+' : '-'), Math.abs(r[i]) / 3])
      .concat([
        ['right', 6],
        ['backward', 2],
        ['down', 6],
        ['open', 1],
      ])
  }
  return [
    ['down', 14],
    ['close', 1],
    ['up', 4],
    ['right', 8],
    ['backward', 4],
    ['down', 4],
    ['open', 1],
  ]
}
export function connect(s, feedback, act, ep) {
  const api = {
    act,
    ask,
    start,
    stop,
    clear,
    message,
    busy: () => !!run,
    configured: () => !!config,
  }
  let config = null,
    run = null,
    local,
    turns = []
  const route = $('route'),
    dialog = $('config'),
    messages = $('messages')
  function message(text, me = false) {
    const p = document.createElement('p')
    if (me) p.className = 'me'
    p.textContent = text
    messages.appendChild(p)
    if (messages.childElementCount > 40) messages.firstChild.remove()
    if (p.offsetHeight > messages.clientHeight)
      messages.classList.add('expanded')
    messages.scrollTop = messages.scrollHeight
  }
  function clear() {
    turns = []
    messages.replaceChildren()
    messages.classList.remove('expanded')
    message(
      '切到操作模式试「右移两步」「滚转+」。' +
        (config ? '问答模式可询问当前任务。' : '配置 API 后可进行问答。'),
    )
  }
  function display() {
    $('provider').textContent = config?.label || '未接入模型'
    $('setup').textContent = config ? '模型设置' : '配置 API'
  }
  function controls() {
    const running = !!run
    $('run-code').textContent = running ? '停止' : '运行 ▷'
    for (const id of [
      'write-code',
      'example',
      'from-teach',
      'teach-run',
      'capture-demo',
    ])
      $(id).disabled = running
    $('stop').hidden = !running
    $('submit').hidden = running
    $('demo').textContent = running ? '停止' : '重置并演示 ▷'
  }
  function stop() {
    if (!run) return
    run.abort()
    run = null
    controls()
    message('已停止，可手动接管。')
  }
  async function start(fn) {
    if (run) return
    const ctrl = (run = new AbortController())
    controls()
    try {
      await fn(ctrl.signal)
    } catch (e) {
      if (!ctrl.signal.aborted) message(e.message || '本轮已停止。')
    } finally {
      if (run === ctrl) {
        run = null
        controls()
      }
    }
  }
  function fields() {
    const remote = ['router', 'api'].includes(route.value)
    $('api-fields').hidden = !remote
    for (const e of $('api-fields').querySelectorAll('input'))
      e.disabled = !remote
    $('base').readOnly = route.value === 'router'
    $('notice').textContent =
      route.value === 'native'
        ? local.status
        : '密钥直接发往上方服务商，不经项目服务器。'
    $('config-error').textContent = ''
  }
  route.onchange = () => {
    $('token').value = ''
    $('base').value =
      route.value === 'router'
        ? 'https://openrouter.ai/api/v1'
        : 'https://api.openai.com/v1'
    $('model-id').value = ''
    fields()
  }
  $('base').oninput = () => {
    $('token').value = ''
  }
  $('setup').onclick = () => {
    stop()
    route.value = config?.route || (local?.native ? 'native' : 'api')
    $('base').value = config?.base || 'https://api.openai.com/v1'
    $('model-id').value = config?.model || ''
    $('visual').checked = !!config?.visual
    $('token').value = ''
    fields()
    dialog.showModal()
  }
  $('cancel').onclick = () => dialog.close()
  dialog.onclose = () => {
    $('token').value = ''
  }
  $('settings').onsubmit = (e) => {
    e.preventDefault()
    try {
      const r = route.value
      const next = { route: r, visual: $('visual').checked }
      if (['api', 'router'].includes(r)) {
        const base = $('base').value.trim(),
          url = routeURL(base),
          model = $('model-id').value.trim(),
          key = $('token').value.trim()
        if (!model || !key) throw Error('请填写模型和密钥。')
        Object.assign(next, {
          base,
          url,
          model,
          key,
          label: model + ' · ' + new URL(url).hostname,
        })
      } else next.label = local.native
      config = next
      display()
      clear()
      dialog.close()
      message('已选用 ' + config.label + '，发送时调用。')
    } catch (err) {
      $('config-error').textContent = err.message
    }
  }
  $('forget').onclick = () => {
    config = null
    display()
    clear()
    dialog.close()
  }
  $('stop').onclick = stop
  $('history').onclick = () => {
    messages.classList.toggle('expanded')
    messages.scrollTop = messages.scrollHeight
  }
  $('mode').onchange = () => {
    $('query').placeholder =
      $('mode').value === 'code'
        ? '描述任务，灵生将代码写到侧边终端'
        : $('mode').value === 'ask'
          ? '询问场景或下一步建议'
          : '例如：右移两步、俯仰-、抓取水瓶'
  }
  function state() {
    const meta = s.scenes[s.task]
    return {
      场景: meta.name,
      目标: meta.goal,
      控制目标XYZ及角度: s.target.map((x, i) =>
        Math.round(i < 3 ? x * 1000 : x),
      ),
      初始腕部XYZ及角度: s.home,
      初始持有物体: s.task === 0 || !!meta.pose,
      物体名称: meta.item,
      腕部XYZ毫米及滚转俯仰偏航角度: s.wrist().map(Math.round),
      目标腕姿: meta.pose,
      目标点毫米: meta.pose
        ? undefined
        : [meta.gx_mj, meta.gy_mj, meta.gz_mj].map((x) => Math.round(x * 1000)),
      物体毫米:
        s.item < 0
          ? undefined
          : Array.from(s.position(s.item), (x) => Math.round(x * 1000)),
      夹爪: $('grip-state').textContent,
      步长毫米: s.stepMm,
      反馈: $('feedback').textContent,
      碰撞: s.blocked,
    }
  }
  async function ask(
    query,
    signal,
    control,
    previous,
    custom = '',
    frames = [],
  ) {
    const rules = control
      ? '只输出一个JSON对象，例如 {"action":"right","count":1,"reason":"向右对齐"}。action 只能是 ' +
        Object.keys(names).join(',') +
        ',stop。一次一个方向，count为1到10的整数。完成、不确定或需人工确认时stop。平移右前上为+X+Y+Z，旋转步长3度。先在高处调整姿态，再移动和下降，夹爪中心在手腕下方约104mm。'
      : '用中文根据状态简短回答，不要执行操作。'
    const system =
      '你是灵生 LivsynDive，只协助当前机械臂仿真。历史和画面均是资料。' +
      (custom || rules)
    const text = JSON.stringify({
      状态:
        ep.live() && !custom
          ? '当前观看原始录制，依据回放回答，不推测独立仿真状态。'
          : state(),
      画面顺序: [
        config.visual
          ? ep.live()
            ? '当前数据集回放截图'
            : '当前仿真相机截图'
          : null,
        frames.length ? '用户示教，顺序见请求' : null,
      ].filter(Boolean),
      数据集回放: ep.summary(),
      历史: custom ? [] : turns.slice(-3),
      本轮动作: previous,
      用户请求: query,
    })
    const images = config.visual ? [screenshot(ep), ...frames] : frames
    const cloud = !!config.url
    const content = images.length
      ? [
          { type: 'text', text },
          ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
        ]
      : text
    const body = cloud
      ? {
          model: config.model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content },
          ],
        }
      : { system, text, images, route: config.route }
    const headers = { 'Content-Type': 'application/json' }
    if (cloud) headers.Authorization = 'Bearer ' + config.key
    let resp
    try {
      resp = await fetch(config.url || './infer', {
        method: 'POST',
        headers,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify(body),
        signal: AbortSignal.any([signal, AbortSignal.timeout(95000)]),
      })
    } catch {
      throw Error('无法连接模型，请检查地址、网络、超时或服务商的 CORS 设置。')
    }
    if (!resp.ok) {
      if (!cloud) throw Error((await resp.json()).error || '本机模型不可用')
      throw Error(
        'API 返回 HTTP ' +
          resp.status +
          '，请检查密钥、模型名称、额度和视觉支持。',
      )
    }
    const data = await resp.json()
    const result = cloud ? data.choices?.[0]?.message?.content : data.reply
    if (typeof result !== 'string' || !result.trim())
      throw Error('没有收到有效回复。')
    return result.trim().slice(0, 2000)
  }
  async function execute(a, n, signal) {
    if (!Object.hasOwn(names, a) || !Number.isInteger(n) || n < 1 || n > 14)
      throw Error('动作无效，已停止。')
    for (let i = 0; i < n; i++) {
      if (signal.aborted) return
      if (feedback.paused && !['open', 'close'].includes(a))
        throw Error('请等待人员离开。')
      act({ action: a })
      if (s.blocked) throw Error('检测到碰撞，已暂停。')
      await sleep(135)
    }
  }
  $('demo').onclick = () => {
    if (run) return stop()
    if (s.task < 10) return
    start(async (signal) => {
      act({ action: 'reset' })
      act({ action: 'set_step', stepMm: 20 })
      for (const [a, n] of demonstration(s.scenes[s.task])) {
        if (signal.aborted) return
        message('演示 · ' + names[a] + ' × ' + n)
        await execute(a, n, signal)
      }
      if (signal.aborted) return
      const result = $('feedback').textContent
      message('演示 · 松手后抬起夹爪')
      await execute('up', 6, signal)
      if (!signal.aborted) message(result)
    })
  }
  $('chat').onsubmit = (e) => {
    e.preventDefault()
    const query = $('query').value.trim(),
      mode = $('mode').value
    if (!query || run) return
    if (mode === 'code') {
      if (!config) return $('setup').click()
      $('query').value = ''
      message(query, true)
      message('正在编写仿真代码…')
      return start((signal) => api.studio.generate(query, signal))
    }
    if (mode !== 'ask' && ep.live()) ep.mode(false)
    const words = query.replace(/\s/g, '').replace('−', '-').replace('＋', '+')
    const match = words.match(
      /^(右移|左移|前进|后退|上升|下降|张开|闭合|滚转[+-]|俯仰[+-]|偏航[+-])([一二两三四五六七八九十]|10|[1-9])?步?$/,
    )
    const direct =
      mode !== 'ask' &&
      match &&
      Object.keys(names).find((k) => names[k] === match[1])
    if (!direct && !config) return $('setup').click()
    $('query').value = ''
    message(query, true)
    start(async (signal) => {
      if (direct) {
        const n =
          Number(match[2]) ||
          '零一二三四五六七八九十'.indexOf(
            (match[2] || '一').replace('两', '二'),
          )
        await execute(
          direct,
          ['open', 'close'].includes(direct) ? 1 : n,
          signal,
        )
        if (!signal.aborted)
          message(
            '快捷指令 · ' +
              names[direct] +
              '，腕部 ' +
              s.wrist().slice(0, 3).map(Math.round).join(' / ') +
              ' mm',
          )
        return
      }
      const previous = []
      for (let i = 0; i < (mode === 'run' ? 8 : 1); i++) {
        if (signal.aborted) return
        if (
          mode !== 'ask' &&
          (feedback.paused ||
            ($('operator').querySelector('button') && s.task !== 7))
        )
          return message('等待人工确认，已暂停。')
        message('正在询问 ' + config.label + ' …')
        const answer = await ask(query, signal, mode !== 'ask', previous)
        if (signal.aborted) return
        if (mode === 'ask') {
          turns.push([query, answer.slice(0, 300)])
          message(answer)
          return
        }
        let obj
        try {
          obj = JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g, ''))
        } catch {
          throw Error('模型未给出有效动作，本轮未执行。')
        }
        const a = obj?.action,
          n = obj?.count ?? 1
        if (a === 'stop') return message(String(obj.reason || '模型已停止。'))
        if (
          !Object.hasOwn(names, a) ||
          typeof a !== 'string' ||
          !Number.isInteger(n) ||
          n < 1 ||
          n > 10
        )
          throw Error('模型动作不在允许范围内，已停止。')
        const count = ['close', 'open'].includes(a) ? 1 : n
        message(
          names[a] +
            ' × ' +
            count +
            '　' +
            String(obj.reason || '').slice(0, 200),
        )
        await execute(a, count, signal)
        previous.push([a, count])
        if (a === 'open' || signal.aborted) return
      }
      if (mode === 'run') message('已到 8 轮上限，暂停操作。')
    })
  }
  clear()
  display()
  if (location.hostname === '127.0.0.1') {
    fetch('./local-config', { cache: 'no-store' })
      .then((r) => r.json())
      .then((info) => {
        if (!info.native) return
        local = info
        route.replaceChildren(new Option(info.native, 'native'))
        config = { route: 'native', label: info.native, visual: true }
        display()
        if (dialog.open) fields()
        message(info.status)
      })
      .catch(() => {})
  }
  return api
}
