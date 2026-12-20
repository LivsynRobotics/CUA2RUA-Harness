// Run with Playwright and Chrome available. Exercise the actual packaged page
// with just the WebView2 message transport supplied by the test.
const assert = require('node:assert/strict')
const path = require('node:path')
const { chromium } = require('playwright')
const root = path.resolve(process.argv[2] || 'sim')
const origin = 'https://c2r.livsyn.invalid'
async function test() {
  const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']})
  try {
    const page = await browser.newPage({viewport:{width:1150,height:820}})
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) return route.abort()
      return route.fulfill({path:path.join(root, url.pathname)})
    })
    await page.addInitScript(() => {
      window.events = []
      window.chrome.webview = {
        addEventListener: (_, fn) => window.receive = fn,
        postMessage: event => window.events.push(event),
      }
    })
    await page.addInitScript({path:path.join(__dirname, '../bridge.js')})
    await page.goto(origin+'/index.html')
    await page.waitForFunction(() => events.some(x => x.event === 'ready'))
    async function send(op, action) {
      const event = await page.evaluate(async ({op, action}) => {
        await receive({data:{id:42,op,action}})
        return events.at(-1)
      }, {op,action})
      assert.equal(event.id,42)
      assert.equal(event.error,undefined)
      return event.result
    }
    async function click(selector, action = 'click') {
      const box = await page.locator(selector).boundingBox()
      const size = page.viewportSize()
      assert.equal(await send('act', {action,
        x: Math.round(1000*(box.x+box.width/2)/size.width),
        y: Math.round(1000*(box.y+box.height/2)/size.height)}), '已点击')
    }
    await send('begin')
    await click('[data-tab=cua]')
    const type = text => send('act',{action:'type',text})
    assert.match(await type('open()'), /请先点击/)
    await click('#editor')
    await type('step(10)\nright(1)')
    await click('#run-code')
    assert.match(await page.innerText('#term-log'),/运行结束/)
    await click('#editor','doubleClick')
    await type('left(1)')
    assert.equal(await page.inputValue('#editor'),'left(1)')
    await send('finish')
    await page.click('[data-suite="10"]')
    await page.click('[data-tab=cua]')
    await send('begin')
    await click('#editor','doubleClick')
    await type(['reset()','step(20)','left(7)','forward(3)','down(5)','close()','up(8)',
      'handover()','left(9)','down(5)','yaw(-60)'].join('\n'))
    await click('#run-code')
    assert.match(await page.innerText('#term-log'),/已完成/)
    await page.click('[data-tab=rua]')
    assert.ok(await page.evaluate(() => events.some(x => x.event === 'takeover')))
    await send('cancel')
    console.log('PASS RGB bridge, focus, multiline commands, replacement, dual-arm completion, takeover')
  } finally { await browser.close() }
}
test().catch(error => { console.error(error); process.exitCode = 1 })
