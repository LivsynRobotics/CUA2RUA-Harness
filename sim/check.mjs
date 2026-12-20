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

// Exercise the actual drop physics and the same feedback path as the UI.
function drop(right, backward, down, expected) {
  s.load(0)
  const f = new Feedback(
    s,
    { classList: { toggle() {} } },
    { replaceChildren() {} },
  )
  for (const [action, count] of [
    ['right', right],
    ['backward', backward],
    [down < 0 ? 'up' : 'down', Math.abs(down)],
    ['open', 1],
  ])
    for (let i = 0; i < count; i++) f.apply({ action })
  assert.equal(s.held, false)
  assert.equal(f.output.textContent.startsWith('已完成'), expected,
    [right, backward, down, f.output.textContent].join(' '))
}
for (let r = 6; r <= 10; r++)
  for (let b = 2; b <= 6; b++) drop(r, b, 0, true)
for (const down of [-6, 4, 6]) drop(8, 4, down, true)
drop(0, 0, 0, false)
drop(2, 4, 0, false)
console.log('Scene 01 passed 25 overhead drops, 3 other heights and 2 misses')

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
import { parse } from './program.js'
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
for (const oracle of ['pose()', 'assert_held()', 'sort_bin()'])
  assert.throws(() => parse(oracle))
console.log('RGB terminal rejects privileged state queries')
