import { controls } from './guide.js?v=11'

// Task-specific guidance is shown on the page. The model sees it only in RGB.
const demonstrations = [
  'ARX X5 双臂示教 · 拾起钥匙，换手，插到底后再转动钥匙。从上方看，顺时针转约 60°，保持插入。',
  'ARX X5 示教 · 从支架上取下硬币，投入存钱罐。',
  'LIBERO 示教 · 把黑碗放到盘子上。',
  'LIBERO 示教 · 把奶酪放入黑碗。',
]
const $ = (id) => document.getElementById(id)
const titles = ['插入并转动钥匙', '存钱罐投币', '黑碗放盘', '奶酪入碗']
export function episodes(sim, redraw) {
  let lesson = false
  let recording,
    track = [],
    generation = 0,
    master,
    raf
  const panel = $('episode'),
    cameras = $('cam-grid'),
    slider = $('scrub')
  $('ep-switch').onclick = () => mode(false)
  const live = () => !panel.hidden
  function render() {
    const frame = Math.min(
      recording.frames - 1,
      Math.floor(master.currentTime * recording.fps + 0.001),
    )
    slider.value = frame
    $('frame').textContent =
      String(frame + 1).padStart(3, '0') + ' / ' + recording.frames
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
  function mode(show) {
    show = !!show && sim.task >= 10
    $('workspace-panel').classList.toggle('watching', show)
    $('btn-reset').textContent = show ? '回到首帧' : '重置'
    panel.hidden = !show
    cameras.hidden = show
    $('practice').textContent = show ? '切换到仿真' : '查看原始示教'
    $('practice').classList.toggle('active', show)
    $('practice').hidden = sim.task < 10
    $('key-lesson').hidden = show || !sim.key
    if (sim.key && !show) $('practice').textContent = 'ARX 原片'
    const scene = sim.scenes[sim.task]
    const reference = lesson
      ? 'C2R 双臂仿真示教 · ' + scene.goal
      : demonstrations[sim.task - 10]
    $('episode-label').hidden = !show
    $('episode-label').textContent = show
      ? reference + (lesson ? ' 录像仅供观察。' : ' 原始回放仅供观察。')
      : ''
    $('control-guide').textContent = [
      show ? reference : '当前练习 · ' + scene.name,
      ...(show ? ['回放只供观察。运行代码将切换到对应的仿真练习。'] : []),
      ...(sim.key
        ? [
            '右臂 right_arm()，左臂 left_arm()。默认右臂，下降时夹爪自动朝下。对准钥匙，夹住后抬高，，handover() 辅助换手并将钥匙立起，自动切到左臂。插到底再用负偏航顺时针转锁。',
          ]
        : []),
      ...(show && lesson ? [] : [scene.goal]),
      '',
      controls,
    ].join('\n')
    $('sim-info').hidden = show
    $('source').textContent = show && !lesson ? '数据集 ↗' : '任务定义 ↗'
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
  async function select(practiceDemo = false, original = false) {
    lesson = practiceDemo && sim.task === 10
    pause()
    const token = ++generation
    const i = sim.task
    for (const v of track) {
      v.removeAttribute('src')
      v.load()
    }
    track = []
    recording = null
    master = null
    $('views').replaceChildren()
    $('views').className = ''
    const show = i > 10 || (i === 10 && (lesson || original))
    mode(show)
    if (!show) return
    panel.classList.add('loading')
    $('ep-title').textContent = '载入示教…'
    slider.value = 0
    $('episode-label').title = ''
    $('preview-data').inert = true
    $('ep-id').textContent = ''
    try {
      const file = lesson ? 'key-practice' : i
      const res = await fetch('./data/' + file + '-rgb.json')
      if (!res.ok) throw Error()
      const data = await res.json()
      if (token !== generation) return
      recording = data
      $('episode-label').title = data.instruction
      if (live()) $('source').href = data.source || sim.scenes[i].source
      $('ep-title').textContent =
        (lesson
          ? 'C2R  /  双臂仿真示教'
          : i < 12
            ? 'RoboDojo  /  ARX X5'
            : 'LIBERO Goal  /  Panda') +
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
        v.src = './data/' + file + '-' + k + '.mp4'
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
      slider.max = data.frames - 1
      master.onended = () => {
        if (token === generation) {
          pause()
          render()
        }
      }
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
  return {
    live,
    select,
    mode,
    pause,
    rewind: () => {
      if (master && master.readyState >= 2) seek(0)
    },
  }
}
