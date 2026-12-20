// Injected only into the bundled C2R page. Keep all input on its RGB-only path.
(() => {
  if (location.href !== 'https://c2r.livsyn.invalid/index.html' || window !== top) return
  const host = window.chrome.webview
  const send = message => host.postMessage(message)
  window.webkit = { messageHandlers: { workspace: { postMessage: event => send({event}) } } }
  host.addEventListener('message', async ({data: {id, op, action}}) => {
    try {
      let result = ''
      switch (op) {
        case 'begin': window.simBegin(); break
        case 'act': result = await window.simAct(action); break
        case 'cancel': window.simCancel(); break
        case 'finish': window.simFinish(); break
        default: throw Error('无效操作')
      }
      send({id, result})
    } catch (e) {
      send({id, error: String(e.message)})
    }
  })
})()
