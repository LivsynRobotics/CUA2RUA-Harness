import { parse } from './program.js?v=12'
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

function teaching() {
  const pane = document.querySelector('.teaching'),
    images = [...pane.querySelectorAll('figure img')],
    video = $('preview-video'),
    film = $('film'),
    status = $('teach-status'),
    zoom = $('zoom-frame')
  let revision = 0
  const dispose = (el) => {
    if (el.src.startsWith('blob:')) URL.revokeObjectURL(el.src)
    el.removeAttribute('src')
    el.hidden = true
  }
  function clear() {
    revision++
    zoom.hidden = true
    zoom.querySelector('img').removeAttribute('src')
    $('teach-text').value = ''
    for (const img of images) dispose(img)
    dispose(video)
    video.load()
    film.replaceChildren()
    film.hidden = true
    status.textContent = ''
  }
  $('clear-teach').onclick = clear
  zoom.onclick = () => (zoom.hidden = true)
  pane.onclick = (e) => {
    if (e.target.tagName !== 'IMG') return
    zoom.querySelector('img').src = e.target.src
    zoom.hidden = false
  }
  async function drop(files, slot) {
    if (!files.length || files.length > 4) throw Error('请拖入最多四个文件。')
    const photos = files.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type))
    const clips = files.filter((f) =>
      /^video\/(mp4|webm|quicktime)$/.test(f.type),
    )
    const texts = files.filter(
      (f) => f.type === 'text/plain' || /\.txt$/i.test(f.name),
    )
    if (
      photos.length > 2 ||
      clips.length > 1 ||
      texts.length > 1 ||
      photos.length + clips.length + texts.length !== files.length ||
      files.some((f) => f.size > 250 * 1024 ** 2) ||
      texts.some((f) => f.size > 65536)
    )
      throw Error(
        '支持一份 TXT、两张图片、一个视频。单文件限 250 MB，文字限 64 KB。',
      )
    if (files.length === 4) clear()
    const rev = revision
    if (texts.length) {
      const text = await texts[0].text()
      if (rev !== revision) return
      $('teach-text').value = text.slice(0, 3000)
    }
    photos.sort(
      (a, b) =>
        Number(/终态|end|last|final/i.test(a.name)) -
        Number(/终态|end|last|final/i.test(b.name)),
    )
    for (const [i, f] of photos.entries()) {
      const index =
        photos.length === 2
          ? i
          : slot !== undefined
            ? Number(slot)
            : /终态|end|last|final/i.test(f.name)
              ? 1
              : /初态|first|start/i.test(f.name)
                ? 0
                : Number(!images[0].hidden)
      const img = images[index]
      dispose(img)
      img.src = URL.createObjectURL(f)
      img.hidden = false
    }
    if (clips.length) {
      dispose(video)
      const src = (video.src = URL.createObjectURL(clips[0]))
      video.hidden = false
      film.hidden = true
      film.replaceChildren()
      status.textContent = '正在本地提取预览…'
      const check = () => {
        if (rev !== revision || video.src !== src) throw Error('已取消')
      }
      const frames = await readFrames(
        src,
        Array.from({ length: 6 }, (_, i) => (i + 0.5) / 6),
        check,
      )
      check()
      for (const [i, src] of frames.entries()) {
        const img = new Image()
        img.alt = '视频帧 ' + (i + 1)
        img.src = src
        film.append(img)
      }
      film.hidden = false
    }
    status.textContent = '已在本地预览 · 未上传原文件'
  }
  function accept(files, el) {
    drop(Array.from(files), el.closest('[data-slot]')?.dataset.slot).catch(
      (e) => {
        if (e.message !== '已取消') status.textContent = e.message
      },
    )
  }
  pane.ondragover = (e) => {
    e.preventDefault()
    pane.classList.add('drag')
  }
  pane.ondragleave = () => pane.classList.remove('drag')
  pane.ondrop = (e) => {
    e.preventDefault()
    pane.classList.remove('drag')
    accept(e.dataTransfer.files, e.target)
  }
  pane.onpaste = (e) => {
    if (e.clipboardData.files.length) {
      e.preventDefault()
      accept(e.clipboardData.files, e.target)
    }
  }
  window.addEventListener('dragover', (e) => e.preventDefault())
  window.addEventListener('drop', (e) => e.preventDefault())
  return clear
}

export function studio(s, feedback, act, ep) {
  const editor = $('editor'),
    term = $('term-log'),
    clearTeaching = teaching()
  let controller
  function stop() {
    controller?.abort()
  }
  function log(text) {
    term.textContent = (term.textContent + '\n' + text).slice(-3500)
    term.scrollTop = term.scrollHeight
  }
  function pick(tab) {
    for (const b of document.querySelectorAll('[data-tab]'))
      b.classList.toggle('active', b.dataset.tab === tab)
    for (const el of document.querySelectorAll('[data-pane]'))
      el.hidden = el.dataset.pane !== tab
    $('workspace-panel').dataset.active = tab
    if (tab !== 'teach') $('preview-video').pause()
  }
  for (const b of document.querySelectorAll('[data-tab]'))
    b.onclick = () => pick(b.dataset.tab)
  pick('rua')
  $('erase').onclick = () => {
    editor.value = ''
    editor.focus()
  }
  function reset() {
    stop()
    editor.value = ''
    term.textContent = '> 就绪'
    clearTeaching()
  }
  async function run() {
    if (controller) return stop()
    controller = new AbortController()
    $('run-code').textContent = '停止'
    $('erase').disabled = true
    try {
      await execute(parse(editor.value), controller.signal)
    } catch (e) {
      log('! ' + e.message)
    } finally {
      controller = null
      $('run-code').textContent = '运行 ▷'
      $('erase').disabled = false
    }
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
        if (action === 'reset' || action === 'set_step') {
          act({ action, stepMm })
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
          if (['left_arm', 'right_arm', 'handover'].includes(action) && !s.key)
            throw Error('该指令只用于双臂练习')
          await act({ action })
          if (action === 'handover' && !s.key?.transferred)
            throw Error($('feedback').textContent)
          if (s.blocked) throw Error('移动受阻，已停止')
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
  return { reset, stop }
}
