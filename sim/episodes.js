const $ = (id) => document.getElementById(id)
const titles = ['插入并转动钥匙', '存钱罐投币', '黑碗放盘', '奶酪入碗']
export function episodes(sim, redraw) {
  let recording,
    track = [],
    generation = 0,
    master,
    raf,
    idx = -1
  const panel = $('episode'),
    cameras = $('cam-grid'),
    slider = $('scrub')
  const colors = [
    '#45ccfb',
    '#b997ff',
    '#f1b568',
    '#70efd4',
    '#ee7982',
    '#96acfa',
    '#e8f3ff',
  ]
  let channels = []
  function setupChannels() {
    $('channels').replaceChildren()
    channels = recording.actions[0].map((_, j) => {
      const label =
        idx < 12
          ? (j < 7 ? '左' : '右') +
            (j % 7 === 6 ? '夹爪' : ' J' + ((j % 7) + 1))
          : ['ΔX', 'ΔY', 'ΔZ', 'ΔRx', 'ΔRy', 'ΔRz', '夹爪'][j]
      const row = document.createElement('label')
      const input = document.createElement('input')
      const value = document.createElement('code')
      const values = recording.actions.map((r) => r[j])
      input.type = 'range'
      input.min = Math.min(...values)
      input.max = Math.max(...values)
      input.step = 'any'
      input.style.accentColor = colors[j % 7]
      input.setAttribute('aria-label', label + ' 录制帧定位')
      input.oninput = () => {
        const x = Number(input.value)
        let best = Number(slider.value)
        for (let k = 0; k < values.length; k++)
          if (Math.abs(values[k] - x) < Math.abs(values[best] - x)) best = k
        seek(best)
      }
      row.append(label, input, value)
      $('channels').appendChild(row)
      return (x) => {
        input.value = x
        value.textContent = x.toFixed(3)
      }
    })
  }
  $('ep-switch').onclick = () => mode(false)
  const live = () => !panel.hidden
  function render() {
    const frame = Math.min(
      recording.actions.length - 1,
      Math.floor(master.currentTime * recording.fps + 0.001),
    )
    recording.actions[frame].forEach((v, j) => channels[j](v))
    slider.value = frame
    $('frame').textContent =
      String(frame + 1).padStart(3, '0') + ' / ' + recording.actions.length
    $('cursor').style.left = (frame / Number(slider.max)) * 100 + '%'
    if (master.paused || master.ended) {
      $('play').textContent = '▶ 播放'
      return
    }
    for (const v of track.slice(1)) {
      if (Math.abs(v.currentTime - master.currentTime) > 0.075)
        v.currentTime = master.currentTime
    }
    raf = requestAnimationFrame(render)
  }
  function pause() {
    cancelAnimationFrame(raf)
    for (const v of track) v.pause()
    $('play').textContent = '▶ 播放'
  }
  function seek(frame) {
    pause()
    for (const v of track)
      v.currentTime =
        Math.min(Number(slider.max), Math.max(0, frame)) / recording.fps
    render()
  }
  function drawGraph() {
    const canvas = $('trace'),
      ctx = canvas.getContext('2d'),
      data = recording.actions
    const count = data[0].length,
      width = (canvas.width = 1200),
      h = (canvas.height = 108)
    for (let j = 0; j < count; j++) {
      ctx.strokeStyle = [
        '#45ccfb',
        '#b997ff',
        '#f1b568',
        '#70efd4',
        '#ee7982',
        '#96acfa',
        '#e8f3ff',
      ][j % 7]
      ctx.lineWidth = 1.6
      ctx.beginPath()
      const max = Math.max(0.1, ...data.map((v) => Math.abs(v[j])))
      data.forEach((r, i) =>
        ctx.lineTo(
          (width * i) / (data.length - 1),
          h * (0.5 - (0.43 * r[j]) / max),
        ),
      )
      ctx.stroke()
    }
  }
  function mode(show) {
    show = !!show && sim.task >= 10
    $('workspace-panel').classList.toggle('watching', show)
    $('btn-reset').textContent = show ? '回到首帧' : '重置'
    panel.hidden = !show
    cameras.hidden = show
    $('practice').textContent = show ? '切换到仿真' : '查看原始示教'
    $('practice').classList.toggle('active', show)
    $('practice').hidden = sim.task < 10
    $('episode-label').hidden = !show
    $('capture-demo').textContent =
      sim.task >= 10 ? '一键载入原生示教' : '一键载入成功示教'
    $('sim-info').hidden = show
    $('demo').hidden = show
    $('source').textContent = show ? '数据集 ↗' : '任务定义 ↗'
    $('source').href = show
      ? recording?.source || sim.scenes[sim.task].source
      : sim.scenes[sim.task].source || '#'
    const select = $('scene-select')
    select.value = String(sim.task)
    for (let i = 10; i < select.options.length; i++)
      select.options[i].textContent = String(i + 1) + ' · ' + titles[i - 10]
    select.options[sim.task].textContent =
      String(sim.task + 1).padStart(2, '0') +
      ' · ' +
      (show ? titles[sim.task - 10] : sim.scenes[sim.task].name)
    if (!show) {
      pause()
      redraw()
    }
  }
  async function select() {
    pause()
    const token = ++generation
    const i = sim.task
    idx = i
    for (const v of track) {
      v.removeAttribute('src')
      v.load()
    }
    track = []
    recording = null
    master = null
    $('views').replaceChildren()
    $('channels').replaceChildren()
    $('action-trace').open = false
    $('views').className = ''
    mode(i >= 10)
    if (i < 10) return
    panel.classList.add('loading')
    $('ep-title').textContent = '载入原始示教…'
    slider.value = 0
    $('episode-label').textContent = ''
    $('preview-data').inert = true
    $('ep-id').textContent = ''
    try {
      const res = await fetch('./data/' + i + '.json')
      if (!res.ok) throw Error()
      const data = await res.json()
      if (token !== generation) return
      recording = data
      $('episode-label').textContent = data.instruction
      if (live()) $('source').href = data.source
      $('ep-title').textContent =
        (i < 12 ? 'RoboDojo  /  ARX X5' : 'LIBERO Goal  /  Panda') +
        '   ·   ' +
        titles[i - 10]
      $('ep-id').textContent =
        'EP ' +
        String(data.episode).padStart(4, '0') +
        '  ·  ' +
        data.fps +
        ' Hz'
      const views = $('views')
      views.className = i < 12 ? 'triple' : 'pair'
      for (const [k, label] of data.views.entries()) {
        const container = document.createElement('button')
        container.className = 'stream'
        container.title = '点击放大或还原'
        const v = document.createElement('video')
        v.muted = true
        v.playsInline = true
        v.preload = 'auto'
        v.src = './data/' + i + '-' + k + '.mp4'
        const tag = document.createElement('span')
        tag.textContent = label + '　⛶'
        container.append(v, tag)
        views.append(container)
        container.onclick = () => {
          container.classList.toggle('focus')
          views.classList.toggle(
            'focused',
            container.classList.contains('focus'),
          )
        }
        track.push(v)
      }
      master = track[0]
      await Promise.all(
        track.map(
          (v) =>
            new Promise((ok, fail) => {
              v.onloadeddata = ok
              v.onerror = fail
            }),
        ),
      )
      if (token !== generation) return
      panel.classList.remove('loading')
      $('preview-data').inert = false
      $('dims').textContent = data.actions[0].length + ' 维录制动作'
      slider.max = data.actions.length - 1
      master.onended = () => {
        if (token === generation) {
          pause()
          render()
        }
      }
      setupChannels()
      drawGraph()
      seek(0)
    } catch {
      if (token === generation)
        $('ep-title').textContent = '示教加载失败，请重选场景或切换到仿真'
    }
  }
  $('play').onclick = async () => {
    if (!master || !master.paused) return pause()
    if (master.ended || Number(slider.value) === Number(slider.max)) seek(0)
    $('play').textContent = 'Ⅱ 暂停'
    try {
      await Promise.all(
        track.map((v) => {
          v.playbackRate = Number($('speed').value)
          return v.play()
        }),
      )
      render()
    } catch {
      pause()
    }
  }
  $('speed').onchange = () =>
    track.forEach((v) => (v.playbackRate = Number($('speed').value)))
  slider.oninput = () => seek(Number(slider.value))
  $('prev').onclick = () => seek(Number(slider.value) - 1)
  $('next').onclick = () => seek(Number(slider.value) + 1)
  $('trace').onclick = (e) =>
    seek(Math.round((e.offsetX / e.target.clientWidth) * Number(slider.max)))
  return {
    live,
    select,
    mode,
    pause,
    rewind: () => {
      if (master && master.readyState >= 2) seek(0)
    },
    summary: () =>
      live() && recording
        ? {
            原始任务: recording.instruction,
            帧: Number(slider.value) + 1,
            动作: recording.actions[slider.value],
            提示: '录制数据，与练习仿真独立',
          }
        : null,
    reference: () =>
      recording && idx === sim.task
        ? { text: recording.instruction, episode: recording.episode }
        : null,
    videos: () => (live() ? track.filter((v) => v.readyState >= 2) : []),
  }
}
