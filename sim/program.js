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
    if (
      ['reset', 'open', 'close', 'left_arm', 'right_arm', 'handover'].includes(
        action,
      )
    ) {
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
