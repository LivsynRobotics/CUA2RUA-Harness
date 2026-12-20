import { parse } from './program.js?v=12'
const $ = (id) => document.getElementById(id)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export function studio(s, feedback, act, ep) {
  const editor = $('editor'),
    term = $('term-log')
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
