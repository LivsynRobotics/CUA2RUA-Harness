// Bounded simulator language. No user or model text is evaluated as browser JS.
export function parse(source) {
  const plan = []
  let count = 0
  if (source.length > 8000) throw Error('代码过长')
  for (const [index, line] of source.split('\n').entries()) {
    const text = line.split('#')[0].trim()
    if (!text) continue
    const fail = () => {
      throw Error(
        '第 ' + (index + 1) + ' 行不符合仿真语法：' + text.slice(0, 44),
      )
    }
    const match = text.match(/^([a-z_]+)\(\s*([+-]?\d{1,3})?\s*\)$/)
    if (!match) fail()
    let [, action, arg] = match,
      n = Number(arg ?? 1),
      stepMm
    if (['reset', 'open', 'close', 'pose', 'assert_held'].includes(action)) {
      if (arg !== undefined) fail()
    } else if (action === 'step') {
      if (![10, 20, 40].includes(n)) fail()
      stepMm = n
      n = 1
      action = 'set_step'
    } else if (['roll', 'pitch', 'yaw'].includes(action)) {
      if (!n || n % 3 || Math.abs(n) > (action === 'yaw' ? 90 : 45)) fail()
      action += n > 0 ? '+' : '-'
      n = Math.abs(n / 3)
    } else if (
      !['right', 'left', 'forward', 'backward', 'up', 'down'].includes(
        action,
      ) ||
      n < 1 ||
      n > 60
    )
      fail()
    count += n
    if (count > 180) throw Error('每次最多执行 180 步')
    plan.push({ action, n, stepMm, text, line: index + 1 })
  }
  if (!plan.length) throw Error('请先编写控制代码。')
  return plan
}
export function sample(s) {
  const p = s.scenes[s.task].pose
  const steps = [
    'right(8) backward(4) down(6) open() up(5)',
    'right(1) forward(4) down(20) close() assert_held() up(6) pose()',
    'left(7) backward(2) down(22) close() assert_held() up(1) pose()',
    'close() left(7) down(21) pose()',
    'left(7) down(20) close() assert_held() up(3) pose()',
    'left(9) forward(2) down(22) close() assert_held() up(6) pose()',
    'left(7) forward(2) down(20) close() assert_held() up(3) pose()',
    'left(7) backward(2) down(21) close() assert_held() up(4) pose()',
    'left(7) forward(2) down(22) close() assert_held() up(6) right(8) backward(4) down(3) open() up(4)',
    'close() left(8) backward(2) down(24) right(8) pose()',
  ]
  const body = p
    ? 'roll(' +
      p[3] +
      ') pitch(' +
      p[4] +
      ') yaw(' +
      p[5] +
      ') right(6) backward(2) down(6) open() up(6)'
    : steps[s.task] ||
      'down(14) close() assert_held() up(4) right(8) backward(4) down(4) open() up(6)'
  return (
    '# ' +
    s.scenes[s.task].name +
    ' · ' +
    (s.task >= 2 && s.task < 10 ? '起始操作' : '演示') +
    '\nreset()\nstep(20)\n' +
    body.split(' ').join('\n')
  )
}
