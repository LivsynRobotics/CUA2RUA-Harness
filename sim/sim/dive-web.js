// This view has no desktop bridge. The native assistant takes the RGB snapshot.
import { inputs } from './screen.js?v=12'
const notify = event => window.webkit.messageHandlers.workspace.postMessage(event)
export function connect(stopTerminal) {
  let controller, input
  function cancel() {
    controller?.abort()
    controller = input = null
    document.getElementById('pointer').hidden = true
    stopTerminal()
  }
  window.simBegin = () => {
    cancel()
    controller = new AbortController()
    input = inputs()
  }
  window.simCancel = cancel
  window.simAct = async action => {
    if (!controller) throw Error('本轮已取消')
    const signal = controller.signal
    const result = await input(action, signal)
    while (document.getElementById('editor').readOnly || document.getElementById('dual-controls').getAttribute('aria-busy')==='true') {
      signal.throwIfAborted()
      await new Promise(resolve => setTimeout(resolve,100))
    }
    document.getElementById('pointer').hidden = true
    return result
  }
  function stop() {
    if(controller) {
      cancel()
      notify('takeover')
    }
  }
  window.simFinish = () => { controller = input = null }
  for(const type of ['pointerdown','keydown','drop','wheel']) {
    window.addEventListener(type,e => {
      if (e.isTrusted && !e.target.closest?.('#operator')) stop()
    },true)
  }
  notify('ready')
  return {stop, clear(){stop();notify('clear')}}
}
