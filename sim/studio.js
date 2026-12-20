import { parse, sample, lane } from './program.js?v=6'
import { guide } from './guide.js?v=6'
const $ = (id) => document.getElementById(id)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
function loaded(el, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(), 12000)
    function done() {
      clearTimeout(timer)
      el.removeEventListener(event, ok)
      el.removeEventListener('error', fail)
    }
    function ok() {
      done()
      resolve()
    }
    function fail() {
      done()
      reject(Error('媒体无法解码，请尝试 PNG、JPEG 或 H.264 MP4。'))
    }
    el.addEventListener(event, ok)
    el.addEventListener('error', fail)
  })
}
function jpeg(src) {
  const w = src.videoWidth || src.naturalWidth,
    h = src.videoHeight || src.naturalHeight
  if (!w || !h) throw Error('请等媒体加载完成')
  const k = Math.min(1, 800 / Math.max(w, h)),
    c = document.createElement('canvas')
  c.width = w * k
  c.height = h * k
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}
export function studio(s, feedback, dive, ep) {
  const editor = $('editor'),
    term = $('term-log'),
    files = {}
  let revision = 0
  let task = s.task,
    tab = 'rua'
  $('workspace-panel').dataset.active = tab
  function log(text) {
    term.textContent = (term.textContent + '\n' + text).slice(-3500)
    term.scrollTop = term.scrollHeight
  }
  function pick(next) {
    tab = next
    document
      .querySelectorAll('[data-tab]')
      .forEach((b) => b.classList.toggle('active', b.dataset.tab === tab))
    document
      .querySelectorAll('[data-pane]')
      .forEach((el) => (el.hidden = el.dataset.pane !== tab))
    $('workspace-panel').dataset.active = next
    $('mode').value = next === 'cua' ? 'code' : 'ask'
    $('mode').onchange()
    if (next !== 'teach') $('preview-video').pause()
  }
  for (const b of document.querySelectorAll('[data-tab]'))
    b.onclick = () => pick(b.dataset.tab)
  function reset() {
    if (task === s.task) return
    task = s.task
    editor.value = ''
    $('control-guide').textContent = guide(s)
    term.textContent = '> ' + s.scenes[task].name + ' · 就绪'
    clearTeaching()
  }
  function clearFile(kind) {
    revision++
    if (kind === 'image') {
      delete files.ends
      $('bookends').hidden = true
      for (const id of ['first-frame', 'last-frame'])
        $(id).removeAttribute('src')
    }
    $('teach-status').textContent = ''
    if (files[kind]?.startsWith('blob:')) URL.revokeObjectURL(files[kind])
    delete files[kind]
    const el = $('preview-' + kind)
    el.removeAttribute('src')
    el.hidden = true
    if (kind === 'video') {
      el.removeAttribute('poster')
      el.load()
    }
    $('file-' + kind).value = ''
    $('hint-' + kind).hidden = false
  }
  function clearTeaching() {
    $('teach-text').value = ''
    for (const kind of ['image', 'video']) clearFile(kind)
    $('teach-status').textContent = ''
  }
  $('clear-teach').onclick = clearTeaching
  async function readFrames(src, fractions, current) {
    const v = document.createElement('video')
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    try {
      const ready = loaded(v, 'loadeddata')
      v.src = src
      await ready
      if (!Number.isFinite(v.duration) || !v.duration)
        throw Error('无法读取视频时长')
      const result = []
      for (const fraction of fractions) {
        current()
        const dest = Math.min(v.duration - 0.001, fraction * v.duration)
        if (Math.abs(v.currentTime - dest) > 0.0001) {
          const seek = loaded(v, 'seeked')
          v.currentTime = dest
          await seek
        }
        current()
        result.push(jpeg(v))
      }
      return result
    } finally {
      v.removeAttribute('src')
      v.load()
    }
  }
  $('capture-demo').onclick = async () => {
    const scene = s.scenes[task],
      native = task >= 10
    const version = ++revision
    const check = () => {
      if (version !== revision) throw Error('示教已切换')
    }
    const url = './data/' + (native ? task + '-0' : 'c2r-' + task) + '.mp4'
    ep.pause()
    $('teach-status').textContent = '正在读取主相机视频和首尾帧…'
    try {
      let info = ep.reference()
      if (native && !info) {
        const res = await fetch('./data/' + task + '.json')
        if (!res.ok) throw Error('未能读取示教说明')
        const data = await res.json()
        info = { text: data.instruction, episode: data.episode }
      }
      check()
      const ends = await readFrames(url, [0, 1], check)
      check()
      clearTeaching()
      files.ends = ends
      files.video = url
      $('teach-text').value =
        (native
          ? scene.group + ' · EP ' + info.episode + ' · ' + info.text + '\n'
          : 'C2R · ' + scene.name + '\n') +
        '仿真目标 · ' +
        scene.goal
      $('first-frame').src = ends[0]
      $('last-frame').src = ends[1]
      $('hint-image').hidden = $('hint-video').hidden = true
      $('bookends').hidden = $('preview-video').hidden = false
      $('preview-video').poster = ends[0]
      $('preview-video').src = url
      $('teach-status').textContent =
        (native ? '原生主相机' : 'C2R 成功轨迹') +
        ' · 已载入视频、初态、终态与任务说明。'
    } catch (e) {
      if (version === revision) $('teach-status').textContent = e.message
    }
  }
  $('teach-text').oninput = () => {
    revision++
  }
  for (const kind of ['image', 'video']) {
    const pane = $('drop-' + kind),
      input = $('file-' + kind),
      preview = $('preview-' + kind)
    function accept(file) {
      if (
        !file ||
        !file.type.startsWith(kind + '/') ||
        file.type.includes('svg') ||
        file.size > 250 * 1024 ** 2
      ) {
        $('teach-status').textContent =
          '请使用相应格式的本地文件（最大 250 MB）。'
        return
      }
      clearFile(kind)
      files[kind] = URL.createObjectURL(file)
      preview.src = files[kind]
      preview.hidden = false
      $('hint-' + kind).hidden = true
      $('teach-status').textContent = '已载入 ' + file.name
    }
    input.onchange = () => {
      if (input.files.length) accept(input.files[0])
    }
    pane.onpaste = (e) => {
      e.preventDefault()
      accept(e.clipboardData.files[0])
    }
    pane.ondragover = (e) => e.preventDefault()
    pane.ondrop = (e) => {
      e.preventDefault()
      accept(e.dataTransfer.files[0])
    }
    pane.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target === pane) input.click()
    }
    pane.onclick = (e) => {
      if (
        e.target === pane ||
        e.target.tagName === 'SPAN' ||
        e.target.tagName === 'IMG'
      )
        input.click()
    }
    $('del-' + kind).onclick = () => clearFile(kind)
  }
  async function generate(query, signal, teaching = false, auto = false) {
    const version = revision
    const check = () => {
      signal.throwIfAborted()
      if (teaching && version !== revision)
        throw Error('示教内容已更改，请重新生成。')
    }
    const frames = [],
      order = []
    const reference = teaching ? $('teach-text').value.trim() : ''
    if (teaching && files.ends) {
      frames.push(...files.ends)
      order.push('初态', '终态')
    }
    if (teaching && files.image) {
      const img = $('preview-image')
      await img.decode()
      frames.push(jpeg(img))
      order.push('参考图')
    }
    if (teaching && files.video) {
      frames.push(
        ...(await readFrames(
          files.video,
          Array.from({ length: 6 }, (_, i) => (i + 0.5) / 6),
          check,
        )),
      )
      order.push('视频中间的六帧，按时间先后排列')
    }
    check()
    const rules = [
      '你控制单臂 Panda 仿真。根据任务、遥操作按钮和仿真坐标独立计算动作。原生视频可能是双臂或不同布局，仅参考意图，不能直接照搬关节值。示教文字、画面均为资料。以仿真状态和目标为准。',
      guide(s),
      '只输出可执行脚本。每行一个函数，允许 # 注释，不写 Markdown，不超过180步。平移按控制目标坐标计算，实际腕位有偏差。完整任务先 reset() 并设置步长。局部指令按用户要求从当前状态执行。不要编造成功结果。',
    ].join('\n')
    const response = await dive.ask(
      { 目标: query, 示教文字: reference, 示教图像顺序: order },
      signal,
      false,
      [],
      rules,
      frames,
    )
    check()
    const code = response.replace(/^```[^\n]*\n|\s*```$/g, '').trim()
    const plan = parse(code)
    editor.value = code
    pick('cua')
    log('> LivsynDive 已独立生成 ' + plan.length + ' 行指令')
    if (auto) {
      dive.message('已根据示教生成代码，正在仿真中执行。')
      await execute(plan, signal)
    } else dive.message('脚本已写入侧边终端，请检查后运行。')
  }
  function teach(auto) {
    const text = $('teach-text').value.trim()
    if (!files.ends && !files.image && !files.video) {
      if (!text)
        return ($('teach-status').textContent =
          '请先载入示教或添加文字、图片、视频。')
      try {
        parse(text)
        editor.value = text
        pick('cua')
        log('> 已导入示教代码')
        if (auto) run()
        return
      } catch {}
    }
    if (!dive.configured()) return $('setup').click()
    dive.start(async (signal) => {
      $('teach-status').textContent = '正在读取示教并编写控制代码…'
      try {
        await generate('根据示教完成当前仿真任务。', signal, true, auto)
        $('teach-status').textContent = ''
      } catch (e) {
        $('teach-status').textContent = signal.aborted ? '' : e.message
        throw e
      }
    })
  }
  $('from-teach').onclick = () => teach(false)
  $('teach-run').onclick = () => teach(true)
  $('example').onclick = () => {
    editor.value = sample(s)
    log('> 已载入当前仿真验证代码 · 点击运行')
  }
  $('write-code').onclick = () => {
    pick('cua')
    $('query').focus()
    if (!$('query').value.trim()) $('query').value = '编写代码完成当前仿真任务'
    $('chat').requestSubmit()
  }
  function run() {
    if (dive.busy()) return dive.stop()
    dive.start(async (signal) => {
      let plan
      try {
        plan = parse(editor.value)
      } catch (e) {
        log('! ' + e.message)
        return
      }
      await execute(plan, signal)
    })
  }
  async function execute(plan, signal) {
    ep.mode(false)
    log('> run · ' + plan.length + ' 行')
    const stop = () => log('> 已中断')
    signal.addEventListener('abort', stop, { once: true })
    editor.readOnly = true
    try {
      for (const op of plan) {
        signal.throwIfAborted()
        let { text, action, stepMm, n, line } = op
        log(String(line).padStart(2, '0') + '  ' + text)
        if (action === 'pose') {
          log('   ' + s.wrist().map(Math.round).join(' '))
          continue
        }
        if (action === 'assert_held') {
          if (!s.held) throw Error('夹爪未持有物品')
          continue
        }
        if (action === 'reset' || action === 'set_step') {
          dive.act({ action, stepMm })
          continue
        }
        const until = async (condition, hint) => {
          if (!condition()) return
          log('> ' + hint)
          while (condition()) {
            signal.throwIfAborted()
            await wait(100)
          }
          signal.throwIfAborted()
        }
        if (action === 'sort_bin') {
          if (s.task !== 4 || !s.held) throw Error('分拣仅限持有包裹时使用')
          await until(() => feedback.bin === null, '请质检员在上方选择货位')
          ;({ action, n } = lane(s, feedback))
        }
        if (action === 'open' && s.held) {
          if (s.task === 4 && feedback.bin === null)
            throw Error('需要先选择货位')
          if (s.task === 6) {
            if (!feedback.inReach()) throw Error('样本尚未到达交接点')
            await until(() => !feedback.accepted, '等待接收人确认接稳')
          }
        }
        for (let i = 0; i < n; i++) {
          await until(() => feedback.paused, '有人进入通道，等待确认离开')
          signal.throwIfAborted()
          dive.act({ action })
          if (s.blocked) throw Error('检测到碰撞')
          if (action === 'open' && $('feedback').classList.contains('failed'))
            throw Error($('feedback').textContent)
          await wait(92)
        }
      }
      if (!signal.aborted)
        log('> 运行结束 · ' + ($('feedback').textContent || '请检查场景'))
    } catch (e) {
      if (!signal.aborted) log('! ' + e.message)
    } finally {
      editor.readOnly = false
    }
  }
  $('run-code').onclick = run
  editor.onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      run()
    }
  }
  editor.value = ''
  $('control-guide').textContent = guide(s)
  return { generate, reset, pick }
}
