// No simulator import. Only a verified, live capture of this tab is accepted.
const handle = crypto.randomUUID()
const devices = navigator.mediaDevices
devices?.setCaptureHandleConfig?.({
  handle,
  permittedOrigins: [location.origin],
})
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const $ = (id) => document.getElementById(id)
export async function share(signal, stop) {
  if (!devices?.setCaptureHandleConfig || !devices.getDisplayMedia)
    throw Error('请在桌面版 Chrome 中打开此页，仅共享当前标签页。')
  const stream = await devices.getDisplayMedia({
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
    video: { frameRate: 10 },
    audio: false,
  })
  const track = stream.getVideoTracks()[0],
    video = document.createElement('video')
  const close = () => {
    track.stop()
    video.srcObject = null
    $('pointer').hidden = true
  }
  function check() {
    signal.throwIfAborted()
    if (
      track.readyState !== 'live' ||
      track.getSettings().displaySurface !== 'browser' ||
      track.getCaptureHandle?.()?.handle !== handle
    )
      throw Error('无法确认共享的是当前仿真标签页。已停止，未发送此画面。')
    if (document.hidden || $('config').open || $('audit').open)
      throw Error('页面已离开或正在设置，已停止。')
  }
  try {
    check()
    signal.addEventListener('abort', close, { once: true })
    track.onended = stop
    track.oncapturehandlechange = () => {
      if (track.getCaptureHandle()?.handle !== handle) stop()
    }
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    await video.play()
    check()
  } catch (e) {
    close()
    throw e
  }
  async function frame() {
    $('pointer').hidden = true
    await wait(390)
    check()
    const w = innerWidth,
      h = innerHeight
    if (
      !video.videoWidth ||
      Math.abs(video.videoWidth / video.videoHeight - w / h) > 0.018
    )
      throw Error('共享画面尺寸变化，请重新开始。')
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / w, 1200 / h)
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    const ctx = canvas.getContext('2d')
    ctx.scale(canvas.width / w, canvas.height / h)
    ctx.drawImage(video, 0, 0, w, h)
    // The agent's own dock and conversation are excluded from the observation.
    const r = document.querySelector('.dock').getBoundingClientRect()
    ctx.fillStyle = '#070b11'
    ctx.fillRect(r.left - 2, r.top - 2, r.width + 4, r.height + 4)
    return canvas.toDataURL('image/jpeg', 0.9)
  }
  return { frame, check, close }
}

// Coordinates are chosen by the model, never looked up by label or selector.
const allowed =
  '[data-act],[data-tab],[data-expand],#step-toggle,#btn-reset,#practice,#ep-switch,#editor,#run-code,#erase,.terminal summary,#play,#next,#prev,.stream,#film img,#bookends img,#zoom-frame'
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
      const box = target?.closest('.terminal,.teaching,.right-col,#episode')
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
