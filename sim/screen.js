// Paint the existing workspace inside this page. No desktop capture or simulator access.
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const $ = (id) => document.getElementById(id)
const background = '#070b11'

export function observe(signal) {
  const root = document.querySelector('.workspace')
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx.drawElementImage || !canvas.requestPaint || !canvas.moveBefore)
    throw Error('当前浏览器无法绘制仿真界面，请用最新版桌面 Chrome 打开。')
  const w = innerWidth,
    h = innerHeight
  const narrow = matchMedia('(max-width: 760px)').matches,
    pageTop = scrollY
  const ratio = Math.min(devicePixelRatio, 2, 4096 / w, 4096 / h)
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  canvas.content = 'drawable'
  canvas.style.cssText = 'display:block;width:100vw;height:100vh'
  function check() {
    signal.throwIfAborted()
    if (document.hidden || $('config').open || $('audit').open)
      throw Error('请保持仿真页面可见。')
    if (innerWidth !== w || innerHeight !== h)
      throw Error('窗口尺寸已变更，请重新开始。')
  }
  function close() {
    $('pointer').hidden = true
    canvas.onpaint = null
    if (root.parentNode === canvas) canvas.parentNode.moveBefore(root, canvas)
    root.removeAttribute('drawable')
    root.style.removeProperty('width')
    canvas.remove()
    if (narrow) {
      const top = root.scrollTop
      root.style.removeProperty('height')
      root.style.removeProperty('overflow')
      window.scrollTo(0, top)
    }
  }
  let pending
  canvas.onpaint = () => {
    try {
      ctx.fillStyle = background
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawElementImage(root, 0, 0, canvas.width, canvas.height)
      // Accelerated nested canvases may be omitted by the browser's paint pass.
      // Composite only the visible RGB surfaces at the same display coordinates.
      for (const camera of root.querySelectorAll('.cam-body canvas')) {
        const r = camera.getBoundingClientRect()
        if (!r.width || !r.height) continue
        if (getComputedStyle(camera).objectFit === 'contain') {
          const fit = Math.min(r.width/camera.width,r.height/camera.height)
          r.x += (r.width-camera.width*fit)/2
          r.y += (r.height-camera.height*fit)/2
          r.width = camera.width*fit
          r.height = camera.height*fit
        }
        ctx.drawImage(
            camera,
            (r.x * canvas.width) / w,
            (r.y * canvas.height) / h,
            (r.width * canvas.width) / w,
            (r.height * canvas.height) / h,
          )
      }
      pending?.resolve()
    } catch (e) {
      pending?.reject(e)
    }
  }
  async function frame() {
    $('pointer').hidden = true
    await wait(180)
    check()
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error('界面绘制超时，请保持此页可见并重试。')),
        3000,
      )
      pending = {
        resolve: () => {
          clearTimeout(timer)
          resolve()
        },
        reject: (e) => {
          clearTimeout(timer)
          reject(e)
        },
      }
      canvas.requestPaint()
    }).finally(() => (pending = null))
    check()
    const output = document.createElement('canvas')
    const scale = Math.min(1, 1600 / w, 1200 / h)
    output.width = Math.round(w * scale)
    output.height = Math.round(h * scale)
    const g = output.getContext('2d')
    g.scale(output.width / w, output.height / h)
    g.drawImage(canvas, 0, 0, w, h)
    const dock = document.querySelector('.dock').getBoundingClientRect()
    g.fillStyle = background
    g.fillRect(dock.x - 2, dock.y - 2, dock.width + 4, dock.height + 4)
    const zoom = $('zoom-frame')
    if (!zoom.hidden) {
      const img = zoom.querySelector('img'),
        r = img.getBoundingClientRect()
      await img.decode()
      check()
      const k = Math.min(
        r.width / img.naturalWidth,
        r.height / img.naturalHeight,
      )
      const iw = k * img.naturalWidth,
        ih = k * img.naturalHeight
      g.fillRect(0, 0, w, h)
      g.drawImage(
        img,
        r.x + (r.width - iw) / 2,
        r.y + (r.height - ih) / 2,
        iw,
        ih,
      )
    }
    return output.toDataURL('image/jpeg', 0.9)
  }
  check()
  try {
    root.before(canvas)
    root.setAttribute('drawable', '')
    root.style.width = '100vw'
    if (narrow) {
      root.style.height = h + 'px'
      root.style.overflow = 'auto'
    }
    canvas.moveBefore(root, null)
    if (narrow) root.scrollTop = pageTop
    canvas.requestPaint()
  } catch (e) {
    close()
    throw e
  }
  return { frame, check, close }
}

// Coordinates are chosen by the model, never looked up by label or selector.
const allowed =
  '[data-act],[data-tab],[data-expand],#step-toggle,#btn-reset,#practice,#key-lesson,#ep-switch,#editor,#run-code,#erase,.terminal summary,#play,#next,#prev,.stream,#film img,#bookends img,#zoom-frame'
export function inputs() {
  let focused = null
  const pointer = $('pointer')
  return async (action, signal) => {
    const { action: kind, x, y, text } = action
    if (kind === 'type' || kind === 'key') {
      if (
        !focused ||
        document.activeElement !== focused ||
        !focused.getClientRects().length ||
        focused.readOnly
      )
        return '请先点击可见的终端编辑区'
      if (typeof text !== 'string' || !text.length || text.length > 4000)
        throw Error('输入长度无效')
      if (kind === 'key' && text !== 'return') return '该按键不可用'
      const input = kind === 'key' ? '\n' : text
      for (const piece of input.match(/[^\n]*\n|[^\n]+$/g) || []) {
        signal.throwIfAborted()
        if (
          document.activeElement !== focused ||
          !document.execCommand('insertText', false, piece)
        )
          throw Error('焦点已变更或输入失败')
        await wait(75)
      }
      return '已输入'
    }
    if (
      !['click', 'doubleClick', 'scrollDown', 'scrollUp'].includes(kind) ||
      ![x, y].every((v) => Number.isInteger(v) && v >= 0 && v <= 1000)
    )
      throw Error('已拒绝无效的页面操作')
    const px = Math.min(innerWidth - 1, Math.round((innerWidth * x) / 1000)),
      py = Math.min(innerHeight - 1, Math.round((innerHeight * y) / 1000))
    pointer.hidden = false
    pointer.style.left = px + 'px'
    pointer.style.top = py + 'px'
    await wait(340)
    signal.throwIfAborted()
    const target = document.elementFromPoint(px, py)
    if (kind.startsWith('scroll')) {
      let box = target?.closest('.terminal,.teaching,.right-col,#episode')
      if (
        matchMedia('(max-width: 760px)').matches &&
        (!box ||
          box.scrollHeight <= box.clientHeight ||
          box.matches('.right-col'))
      )
        box = target?.closest('.workspace')
      if (!box) return '请在仿真面板内滚动'
      box.scrollBy(0, kind === 'scrollUp' ? -240 : 240)
      return '已滚动'
    }
    focused = null
    const el = target?.closest(allowed)
    if (!el || el.disabled) return '未命中可操作区域'
    el.focus({ preventScroll: true })
    if (el.matches('#editor')) focused = el
    const opts = {
      clientX: px,
      clientY: py,
      bubbles: true,
      cancelable: true,
      view: window,
    }
    for (const type of [
      'pointerdown',
      'mousedown',
      'pointerup',
      'mouseup',
      'click',
    ]) {
      el.dispatchEvent(
        type.startsWith('pointer')
          ? new PointerEvent(type, opts)
          : new MouseEvent(type, opts),
      )
    }
    if (kind === 'doubleClick' && focused) focused.select()
    return '已点击'
  }
}
