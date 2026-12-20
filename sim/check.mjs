// From the branch root, run node sim/check.mjs with Node 22 or later.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { init } from './engine.js'
import { Feedback } from './feedback.js'
vm.runInThisContext(
  fs.readFileSync(new URL('../three.min.js', import.meta.url), 'utf8'),
)
global.fetch = async (url) => new Response(fs.readFileSync(url))
const s = await init()
assert.equal(s.scenes.length, 14)
for (let i = 0; i < 10; i++) {
  s.load(i)
  s.action({ action: 'right' })
  assert(s.wrist().every(Number.isFinite))
}
for (const task of [10, 11])
  for (const omit of ['all', 'roll', 'pitch', 'yaw', 'none']) {
    s.load(task)
    const f = new Feedback(
      s,
      { classList: { toggle() {} } },
      { replaceChildren() {} },
    )
    const target = s.scenes[task].pose
    const apply = (action) => f.apply({ action })
    for (const [i, axis] of ['roll', 'pitch', 'yaw'].entries()) {
      if (omit === 'all' || axis === omit) continue
      const deg = target[i + 3]
      for (let j = 0; j < Math.abs(deg) / 3; j++)
        apply(axis + (deg < 0 ? '-' : '+'))
    }
    for (let i = 0; i < 6; i++) apply('right')
    apply('backward')
    apply('backward')
    for (let i = 0; i < 6; i++) apply('down')
    apply('open')
    console.log(task, omit, f.output.textContent)
    assert.equal(f.output.textContent.startsWith('已达到'), omit === 'none')
    assert.equal(s.held, false)
  }

for (const task of [12, 13]) {
  s.load(task)
  const f = new Feedback(
    s,
    { classList: { toggle() {} } },
    { replaceChildren() {} },
  )
  for (const [action, count] of [
    ['down', 14],
    ['close', 1],
    ['up', 4],
    ['right', 8],
    ['backward', 4],
    ['down', 4],
    ['open', 1],
    ['up', 6],
  ]) {
    for (let k = 0; k < count; k++) f.apply({ action })
    assert(!s.blocked)
  }
  assert(f.output.textContent.startsWith('已达到'))
  const [x, y, z] = s.position(s.item)
  assert(
    Math.hypot(x - 0.46, y + 0.21) < 0.01 &&
      Math.abs(z - (task === 12 ? 0.037 : 0.024)) < 0.005,
  )
}
console.log('14 scenes passed')
import { parse, sample, lane } from './program.js'
for (const invalid of [
  'fetch("secret")',
  'up(181)',
  'roll(7)',
  'step(0)',
  'reset(1)',
  'while(true)',
  'open();close()',
])
  assert.throws(() => parse(invalid))
// Simulate only the human clicks, keeping the same checks and dynamics as the UI.
let testRework = false
global.document = { createElement: () => ({}) }
for (const i of [...Array(14).keys(), 4]) {
  const buttons = []
  s.load(i)
  const plan = parse(sample(s))
  const feedback = new Feedback(
    s,
    { classList: { toggle() {} } },
    {
      replaceChildren() {
        buttons.length = 0
      },
      appendChild(button) {
        buttons.push(button)
      },
    },
  )
  for (let { action, n, stepMm } of plan) {
    if (action === 'pose') continue
    if (action === 'assert_held') {
      assert(s.held)
      continue
    }
    if (action === 'sort_bin') {
      assert.throws(() => lane(s, feedback))
      buttons[Number(testRework)].onclick()
      ;({ action, n } = lane(s, feedback))
    }
    if (action === 'open' && i === 6) {
      assert(!feedback.releaseOK())
      buttons[0].onclick()
      assert(feedback.accepted)
    }
    if (i === 7 && action === 'right') {
      buttons[0].onclick()
      assert(feedback.paused)
      buttons[0].onclick()
      assert(!feedback.paused)
    }
    for (let j = 0; j < n; j++) {
      feedback.apply({ action, stepMm })
      assert(!s.blocked, 'collision ' + i + ' ' + action)
    }
  }
  assert.match(
    feedback.output.textContent,
    /^已(达到|完成)/,
    'task ' + i + ' ' + feedback.output.textContent,
  )
  if (i === 4) testRework = true
}
console.log(
  'All 14 reference scripts passed, including both inspection outcomes',
)
