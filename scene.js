// World units are decimetres. Y is up, +Z faces the operator.
function makeScene(host) {
  const T = THREE,
    scene = new T.Scene(),
    cam = new T.OrthographicCamera(-5, 5, 4, -4, 0.1, 80)
  const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  host.append(r.domElement)
  r.setPixelRatio(Math.min(devicePixelRatio, 2))
  r.shadowMap.enabled = true
  r.shadowMap.type = T.PCFSoftShadowMap
  scene.add(new T.HemisphereLight(0xf3f9ff, 0x8592ab, 1.36))
  function light(x, y, z, color, k) {
    let l = new T.DirectionalLight(color, k)
    l.position.set(x, y, z)
    scene.add(l)
    return l
  }
  let sun = light(4, 10, 5, 0xfff7ec, 1.99)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 26 })
  sun.shadow.normalBias = 0.012
  light(-6, 5, -6, 0x8ac9ff, 2.6)
  light(-2, 4, 7, 0xe3fbff, 0.45)
  function group(p, x = 0, y = 0, z = 0) {
    let g = new T.Group()
    p.add(g)
    g.position.set(x, y, z)
    return g
  }
  const mat = (color, metalness = 0.23, roughness = 0.42) =>
    new T.MeshStandardMaterial({ color, metalness, roughness })
  const white = mat(0xdde4ec),
    black = mat(0x18232e),
    steel = mat(0x8796ac, 0.62),
    dark = mat(0x354354),
    rubber = mat(0x111620),
    orange = mat(0xff740a, 0.07),
    blue = mat(0x2288ff, 0.12),
    mint = new T.MeshBasicMaterial({ color: 0x57efcf })
  function mesh(p, geo, m, x, y, z) {
    let a = new T.Mesh(geo, m)
    a.position.set(x, y, z)
    a.castShadow = a.receiveShadow = true
    p.add(a)
    return a
  }
  function cyl(p, m, r, h, x, y, z, top = r) {
    return mesh(p, new T.CylinderGeometry(top, r, h, 48), m, x, y, z)
  }
  function box(p, m, w, h, d, x, y, z) {
    return mesh(p, new T.BoxGeometry(w, h, d), m, x, y, z)
  }
  function ring(p, m, r, t, x, y, z) {
    let a = mesh(p, new T.TorusGeometry(r, t, 12, 64), m, x, y, z)
    a.rotation.x = Math.PI / 2
    return a
  }
  const table = group(scene, 0, 0, 0)
  box(table, black, 10.8, 0.34, 6.8, 0, -0.2, 0)
  box(table, mat(0x344152, 0.25), 10.8, 0.06, 6.8, 0, -0.032, 0)
  let pts = []
  for (let x = -5.2; x <= 5.21; x += 0.4) pts.push(x, 0, -3.4, x, 0, 3.4)
  for (let z = -3.2; z <= 3.21; z += 0.4) pts.push(-5.4, 0, z, 5.4, 0, z)
  const lines = new T.BufferGeometry()
  lines.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  table.add(
    new T.LineSegments(
      lines,
      new T.LineBasicMaterial({ color: 0x98ccff, transparent: true, opacity: 0.16 }),
    ),
  )
  for (let x of [-5.22, 5.22]) for (let z of [-3.23, 3.23]) cyl(table, black, 0.074, 0.01, x, 0, z)
  for (let x = -5; x <= 5; x += 0.1)
    box(table, steel, 0.015, 0.008, Math.abs(x - Math.round(x)) < 0.01 ? 0.17 : 0.065, x, 0, 3.24)
  const base = group(scene, -3, 0, -1.3)
  box(base, black, 1.78, 0.09, 1.78, 0, 0.05, 0)
  for (let x of [-0.74, 0.74]) for (let z of [-0.74, 0.74]) cyl(base, steel, 0.075, 0.07, x, 0.12, z)
  cyl(base, steel, 0.75, 0.15, 0, 0.17, 0)
  cyl(base, white, 0.71, 0.46, 0, 0.46, 0, 0.54)
  cyl(base, black, 0.55, 0.27, 0, 0.795, 0)
  cyl(base, mint, 0.555, 0.04, 0, 0.75, 0)
  const robot = group(base, 0, 1, 0)
  function bearing(rad) {
    let j = group(robot)
    for (const [m, s, d] of [
      [white, 1, 1.56],
      [black, 0.8, 1.68],
      [steel, 0.65, 1.72],
      [black, 0.58, 1.8],
      [dark, 0.4, 1.86],
    ]) {
      cyl(j, m, rad * s, d * rad, 0, 0, 0).rotation.x = Math.PI / 2
    }
    for (let side of [-1, 1]) {
      let rr = ring(j, mint, rad * 0.47, 0.014, 0, 0, side * rad * 0.91)
      rr.rotation.x = 0
      for (let i = 0; i < 6; i++)
        cyl(
          j,
          steel,
          rad * 0.052,
          rad * 0.045,
          rad * 0.696 * Math.cos((i * Math.PI) / 3),
          rad * 0.696 * Math.sin((i * Math.PI) / 3),
          side * rad * 0.85,
        ).rotation.x = Math.PI / 2
    }
    return j
  }
  function link(rad) {
    let a = group(robot),
      L = 3.5
    cyl(a, white, rad, L - 0.36, 0, L / 2, 0, rad * 0.8)
    for (let [y, m, h, s] of [
      [0.48, black, 0.21, 1.04],
      [0.62, steel, 0.065, 1],
      [L - 0.49, black, 0.16, 0.89],
      [L - 0.61, steel, 0.06, 0.88],
    ]) {
      cyl(a, m, rad * s, h, 0, y, 0)
    }
    box(a, dark, rad * 0.48, L - 1.65, 0.042, 0, L / 2, rad * 0.897).rotation.x = (-rad * 0.2) / L
    for (let i = 0; i < 3; i++) box(a, mint, rad * 0.29, 0.046, 0.03, 0, 1.17 + 0.09 * i, rad * 0.98)
    return a
  }
  bearing(0.55)
  const elbow = bearing(0.47),
    wrist = bearing(0.36),
    upper = link(0.38),
    fore = link(0.31)
  const brand = new T.TextureLoader().load(
    'data:image/png;base64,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',
    () => paint(),
  )
  brand.colorSpace = T.SRGBColorSpace
  brand.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy())
  function plaque(parent, w, x, y, z, angle) {
    const p = group(parent, x, y, z)
    p.rotation.z = angle
    box(p, white, w + 0.18, w / 8.62 + 0.09, 0.045, 0, 0, 0)
    const label = mesh(
      p,
      new T.PlaneGeometry(w, w / 8.62),
      new T.MeshBasicMaterial({ map: brand, transparent: true }),
      0,
      0,
      0.024,
    )
    label.castShadow = false
  }
  plaque(fore, 1.56, 0, 1.75, 0.337, Math.PI / 2)
  plaque(table, 2.03, 0, -0.19, 3.416, 0)
  const hand = group(scene)
  cyl(hand, white, 0.305, 0.4, 0, -0.24, 0)
  cyl(hand, black, 0.32, 0.16, 0, -0.47, 0)
  cyl(hand, mint, 0.324, 0.034, 0, -0.46, 0)
  box(hand, dark, 1.04, 0.21, 0.48, 0, -0.63, 0)
  box(hand, steel, 0.98, 0.06, 0.49, 0, -0.755, 0)
  const fingers = [-1, 1].map((sign) => {
    let g = group(hand)
    box(g, black, 0.16, 0.55, 0.28, 0, -1, 0)
    box(g, steel, 0.185, 0.14, 0.35, 0, -0.86, 0)
    box(g, rubber, 0.07, 0.25, 0.26, -sign * 0.09, -1.17, 0)
    return g
  })
  // Blender meshes, indexed and quantized for a buildless offline bundle.
  function asset(name, parent) {
    const obj = group(parent)
    const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer
    for (const [color, metal, rough, verts, indices] of meshes[name]) {
      const data = new Int16Array(bytes(verts)),
        xyz = [],
        norm = []
      for (let i = 0; i < data.length; i += 6)
        for (let j = 0; j < 3; j++) {
          xyz.push(data[i + j] / 11000)
          norm.push(data[i + j + 3] / 11000)
        }
      const shape = new T.BufferGeometry()
      shape.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
      shape.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
      shape.setIndex(new T.BufferAttribute(new Uint16Array(bytes(indices)), 1))
      const finish = mat(color, metal, rough)
      if (color === 0x20d7ae) {
        finish.emissive.setHex(0x13aa88)
        finish.emissiveIntensity = 0.62
      }
      if (color === 0x9ee5fc) {
        finish.transparent = true
        finish.opacity = 0.72
        finish.side = T.DoubleSide
      }
      if (name === 'head' && color === 0x16202c) {
        finish.roughness = 0.16
        finish.metalness = 0.38
      }
      mesh(obj, shape, finish, 0, 0, 0)
    }
    return obj
  }
  // Softbox reflections for coated shells, steel and PET.
  const studio = document.createElement('canvas')
  studio.width = 512
  studio.height = 256
  const lightbox = studio.getContext('2d')
  lightbox.fillStyle = '#202736'
  lightbox.fillRect(0, 0, 512, 256)
  for (let [x, y, w, h, color] of [
    [0, 0, 512, 50, '#adbbcf'],
    [32, 49, 49, 83, '#f4ffff'],
    [197, 52, 90, 19, '#ffffff'],
    [385, 38, 12, 99, '#cff0ff'],
    [406, 38, 11, 99, '#cff0ff'],
    [0, 171, 512, 85, '#4c5b6b'],
  ]) {
    lightbox.fillStyle = color
    lightbox.fillRect(x, y, w, h)
  }
  scene.environment = new T.CanvasTexture(studio)
  scene.environment.mapping = T.EquirectangularReflectionMapping
  scene.environment.colorSpace = T.SRGBColorSpace
  const mark = group(scene)
  for (let i = 0; i < 24; i++) {
    let a = (i * Math.PI) / 12
    box(mark, mint, 0.095, 0.01, 0.022, 0.65 * Math.sin(a), 0.012, 0.65 * Math.cos(a)).rotation.y = a
  }
  // Each environment has independent workpieces, landmarks and scenery.
  const red = mat(0xf1494b),
    amber = mat(0xffb128),
    cream = mat(0xffebbd),
    wood = mat(0x955436),
    jade = mat(0x12aa91),
    purple = mat(0x9676ff),
    ice = mat(0xadf0ff),
    labelBlue = mat(0x0e5286)
  const env = tasks.map(() => group(scene))
  const items = ['driver', 'bottle', 'parcel', 'vial', 'red'].map((name, i) => asset(name, env[i]))
  const docks = env.map((p) => group(p))
  asset('holder', docks[0])
  asset('blue', docks[4])
  // Label with an ice ridge, droplets and printed volume.
  const label = document.createElement('canvas')
  label.width = 1024
  label.height = 256
  const ctx = label.getContext('2d')
  ctx.fillStyle = '#edf6ff'
  ctx.fillRect(0, 0, 1024, 256)
  for (let i = 0; i < 2; i++) {
    ctx.fillStyle = i ? '#1264af' : '#6ac5e9'
    ctx.beginPath()
    ctx.moveTo(0, 256)
    for (let x = 0; x < 1025; x += 16) ctx.lineTo(x, 168 + 24 * i + Math.sin(x * 0.022 + i) * 14)
    ctx.lineTo(1024, 256)
    ctx.fill()
  }
  ctx.textAlign = 'center'
  ctx.font = 'bold 61px Arial'
  ctx.fillStyle = '#06366a'
  ctx.fillText('LIVSYN', 512, 107)
  ctx.font = 'bold 21px Arial'
  ctx.fillText('M I N E R A L   W A T E R', 512, 139)
  ctx.fillStyle = 'white'
  ctx.fillText('350 mL', 512, 228)
  const labelTex = new T.CanvasTexture(label)
  labelTex.colorSpace = T.SRGBColorSpace
  mesh(
    items[1],
    new T.CylinderGeometry(0.319, 0.319, 0.458, 72, 1, true),
    new T.MeshStandardMaterial({ map: labelTex }),
    0,
    0.693,
    0,
  ).rotation.y = Math.PI + 0.26
  const bottleFill = mat(0x4ba5d1, 0.05, 0.18)
  cyl(items[1], bottleFill, 0.291, 1.12, 0, 0.627, 0)
  ring(items[1], ice, 0.288, 0.007, 0, 1.19, 0)
  cyl(items[3], mat(0xc05369), 0.138, 0.53, 0, 0.295, 0)
  for (let p of [items[4], docks[4]]) {
    const badge = group(p, 0, 0.4, p === items[4] ? 0.362 : 0.402)
    const mark = ring(badge, white, 0.144, 0.013, 0, 0, 0)
    mark.rotation.x = 0
    box(badge, white, 0.12, 0.022, 0.012, 0, 0, 0.005)
    if (p === items[4]) box(badge, white, 0.022, 0.12, 0.012, 0, 0, 0.005)
  }
  function orb(p, m, x, y, z, w, h = w, d = w) {
    let a = mesh(p, new T.SphereGeometry(1, 24, 16), m, x, y, z)
    a.scale.set(w, h, d)
    return a
  }
  function cross(p, size, x, y, z) {
    box(p, red, size, size * 0.31, 0.035, x, y, z)
    box(p, red, size * 0.31, size, 0.035, x, y, z)
  }
  function platform(p, m) {
    box(p, m, 1.12, 0.008, 1.12, 0, -0.001, 0)
    for (const k of [-1, 1]) box(p, white, 1.12, 0.013, 0.05, 0, 0.007, k * 0.515)
  }
  for (let i of [2]) {
    let p = env[i]
    for (let n = 0; n < 11; n++)
      cyl(p, steel, 0.18, 1.15, n * 0.43 - 2.1, 0.18, -2.54).rotation.x = Math.PI / 2
    for (let z of [-3.14, -1.94]) box(p, amber, 4.98, 0.32, 0.12, 0.25, 0.19, z)
    for (let n = 0; n < 3; n++) box(p, wood, 0.83, 0.75, 0.8, n * 1.05 - 0.77, 0.74, -2.54)
    cyl(p, steel, 0.055, 1.86, 3.05, 0.94, -1.35)
    ;[jade, amber, red].forEach((m, j) => cyl(p, m, 0.15, 0.21, 3.05, 1.54 + j * 0.24, -1.35))
  }
  platform(group(env[2], 1.6, 0, -0.8), jade)
  platform(group(env[2], 1.6, 0, 0.8), orange)
  // Put storage clear of the elbow sweep, with separate slots for each vial.
  const cabinet = group(env[3], 4.5, 0, -2.56); cabinet.scale.x=.8
  box(cabinet, white, 1.72, 1.12, 0.9, 0, 0.56, 0)
  for (const y of [0.29, 0.82]) {
    box(cabinet, ice, 1.64, 0.46, 0.055, 0, y, 0.469)
    box(cabinet, steel, 0.52, 0.069, 0.08, 0, y, 0.533)
  }
  box(cabinet, white, 0.81, 0.75, 0.52, 0.37, 1.498, 0)
  cross(cabinet, 0.44, 0.37, 1.5, 0.27)
  for (let i = 0; i < 2; i++) {
    const x = -0.641 + i * 0.345
    cyl(cabinet, ice, 0.142, 0.45, x, 1.35, 0)
    cyl(cabinet, i ? purple : jade, 0.15, 0.096, x, 1.612, 0)
  }
  // A tapered scrub sleeve with a stitched seam, elastic gather and knit cuff.
  const glove = group(env[3])
  const folds = [
    [0.284, 0.76],
    [0.293, 0.85],
    [0.329, 0.88],
    [0.317, 0.93],
    [0.354, 0.985],
    [0.32, 1.04],
    [0.35, 1.09],
    [0.339, 1.15],
    [0.37, 1.24],
    [0.345, 1.36],
    [0.39, 1.52],
    [0.376, 1.75],
    [0.41, 2.2],
    [0.44, 2.6],
    [0.43, 2.77],
    [0.45, 3.1],
    [0.48, 3.85],
    [0.49, 4.9],
    [0.52, 6.5],
  ]
  const sleeve = mesh(
    glove,
    new T.LatheGeometry(
      folds.map((pair) => new T.Vector2(...pair)),
      48,
    ),
    mat(0x157a77, 0.02, 0.71),
    0,
    0.605,
    0,
  )
  sleeve.rotation.z = -Math.PI / 2
  cyl(glove, white, 0.286, 0.19, 0.73, 0.604, 0).rotation.z = Math.PI / 2
  for (let i = 0; i < 7; i++)
    cyl(glove, ice, 0.29, 0.009, 0.655 + i * 0.025, 0.604, 0).rotation.z = Math.PI / 2
  const nitrile = mat(0x72badb, 0.015, 0.53)
  orb(glove, nitrile, 0.329, 0.6, 0, 0.489, 0.199, 0.377)
  for (let i = 0; i < 4; i++) {
    const finger = group(glove, 0.09, 0.656, i * 0.178 - 0.27)
    finger.rotation.y = (i - 1.5) * 0.058
    const length = [0.56, 0.68, 0.75, 0.654][i]
    orb(finger, nitrile, -0.13, 0.038, 0, 0.229, 0.103, 0.096)
    orb(finger, nitrile, -length * 0.57, 0.061, 0, length * 0.329, 0.091, 0.084).rotation.z = -0.069
    orb(finger, nitrile, -length * 0.863, 0.099, 0, length * 0.178, 0.079, 0.078).rotation.z = -0.24
  }
  orb(glove, nitrile, 0.35, 0.698, 0.291, 0.274, 0.146, 0.151).rotation.y = 0.81
  orb(glove, nitrile, 0.168, 0.815, 0.443, 0.21, 0.107, 0.102).rotation.y = 0.4
  const surfaces = [0x2a3641, 0x37495a, 0x353b41, 0x415862, 0x353953]
  // Joint-to-joint links. Endpoints are specified in the parent frame.
  const V = (x, y, z) => new T.Vector3(x, y, z)
  const up = V(0, 1, 0)
  function span(obj, a, b) {
    const dir = b.clone().sub(a)
    obj.position.lerpVectors(a, b, 0.5)
    obj.scale.y = dir.length()
    obj.quaternion.setFromUnitVectors(up, dir.normalize())
  }
  function bone(p, m, r1, r2 = r1) {
    const obj = cyl(p, m, r1, 1, 0, 0, 0, r2)
    return (a, b) => span(obj, a, b)
  }
  function dexterous(parent, mirror = false) {
    const palm = group(parent)
    if (mirror) palm.scale.x = -1
    cyl(palm, black, 0.26, 0.23, 0, -0.055, 0)
    cyl(palm, mint, 0.272, 0.036, 0, -0.123, 0)
    cyl(palm, steel, 0.275, 0.14, 0, -0.216, 0)
    orb(palm, black, 0, -0.425, 0, 0.435, 0.263, 0.46)
    orb(palm, white, 0.012, -0.39, 0, 0.429, 0.215, 0.47)
    for (let i = -1; i <= 1; i++) box(palm, dark, 0.19, 0.028, 0.03, 0.012, -0.4 + i * 0.058, 0.457)
    const digits = Array.from({ length: 5 }, (_, j) => {
      const r = j === 0 ? 0.103 : 0.079
      const pieces = Array.from({ length: 3 }, (_, k) => {
        let m = bone(palm, white, r, r * 0.93),
          joint = orb(palm, black, 0, 0, 0, r * 1.14),
          pin = cyl(palm, steel, r * 0.59, r * 2.36, 0, 0, 0)
        pin.rotation.x = Math.PI / 2
        return (a, b) => {
          m(a, b)
          joint.position.copy(a)
          pin.position.copy(a)
        }
      })
      const pad = orb(palm, rubber, 0, 0, 0, r * 1.04, r * 1.26, r)
      return (flex, size, mode) => {
        const thumb = j === 0,
          sign = thumb ? -1 : 1
        const offset = thumb ? 0.02 : (j - 2.5) * 0.202
        const roundGrip = mode === 'wrap' && !thumb ? Math.min(0.12, Math.abs(offset) * 0.35) : 0
        const tip = mode === 'point' ? (j === 1 ? 0.05 : 0.28) : size + 0.094 - roundGrip
        const ny = mode === 'point' && j !== 1 ? -0.87 : mode === 'pinch' && j > 2 ? -0.955 : -1.19
        const endY = -1.296 + (ny + 1.296) * flex
        const spread = thumb ? 0.79 : 0.65 + Math.abs(offset) * 0.3
        const ex = spread * (1 - flex) + tip * flex
        const ez = offset * (1.22 - flex * 0.2)
        const start = V(sign * (thumb ? 0.32 : 0.26), thumb ? -0.385 : -0.54, offset)
        const mid1 = V(sign * (thumb ? 0.59 : 0.46), -0.721, offset * 1.06)
        const mid2 = V(sign * (ex * 0.48 + 0.375), endY + 0.235, ez * 1.11)
        const tipPos = V(sign * ex, endY, ez)
        pieces[0](start, mid1)
        pieces[1](mid1, mid2)
        pieces[2](mid2, tipPos)
        pad.position.copy(tipPos)
      }
    })
    return {
      root: palm,
      pose(flex, size, mode) {
        digits.forEach((fn, i) => fn(Array.isArray(flex) ? flex[i] : flex, size, mode))
      },
    }
  }
  const active = dexterous(scene)
  const humanoid = group(scene),
    torso = group(humanoid, -0.52, 0, -4.34)
  cyl(torso, steel, 0.99, 0.2, 0, -0.33, 0)
  cyl(torso, black, 0.71, 1.3, 0, 0.21, 0, 0.9)
  for (let j = 0; j < 4; j++) cyl(torso, dark, 0.81 + 0.04 * j, 0.14, 0, 0.51 + j * 0.235, 0)
  cyl(torso, white, 0.89, 1.64, 0, 2.12, 0, 1.47).scale.z = 0.61
  orb(torso, white, 0, 2.85, 0, 1.52, 0.62, 0.89)
  orb(torso, black, 0, 3.29, 0, 0.91, 0.31, 0.61)
  for (let i = 0; i < 4; i++)
    box(torso, black, 0.84 + i * 0.095, 0.054, 0.08, 0, 1.6 + i * 0.13, 0.628 + i * 0.03)
  plaque(torso, 1.51, 0, 2.72, 0.897, 0)
  cyl(torso, steel, 0.37, 0.71, 0, 3.61, 0)
  cyl(torso, mint, 0.39, 0.063, 0, 3.71, 0)
  const head = group(torso, 0, 4.56, 0)
  asset('head', head)
  for (let k of [-1, 1]) {
    for (let [m, rad, len] of [
      [black, 0.37, 0.16],
      [steel, 0.317, 0.18],
      [mint, 0.25, 0.19],
      [dark, 0.22, 0.198],
    ]) {
      cyl(head, m, rad, len, k * 0.93, 0.012, 0).rotation.z = Math.PI / 2
    }
  }
  function limb(side) {
    const shoulder = V(-0.52 + side * 1.54, 2.91, -4.3)
    const joint = orb(humanoid, black, 0, 0, 0, 0.52)
    joint.position.copy(shoulder)
    const cap = orb(humanoid, white, 0, 0, 0, 0.541, 0.48, 0.527)
    cap.position.copy(shoulder).y += 0.15
    const elbow = orb(humanoid, dark, 0, 0, 0, 0.407),
      wrist = orb(humanoid, black, 0, 0, 0, 0.31)
    const segments = [
      bone(humanoid, white, 0.442, 0.335),
      bone(humanoid, steel, 0.34),
      bone(humanoid, black, 0.34),
      bone(humanoid, white, 0.415, 0.298),
      bone(humanoid, black, 0.31),
      bone(humanoid, mint, 0.32),
    ]
    return (end) => {
      // Solve for an elbow on the intersection of the shoulder and wrist spheres.
      const dir = end.clone().sub(shoulder),
        d = dir.length()
      dir.normalize()
      let axis = V(side * 1.35, -0.7, -0.35)
      axis.addScaledVector(dir, -axis.dot(dir)).normalize()
      const bend = Math.sqrt(Math.max(0.03, 3.18 ** 2 - (d / 2) ** 2))
      const e = shoulder.clone().lerp(end, 0.5).addScaledVector(axis, bend)
      elbow.position.copy(e)
      wrist.position.copy(end)
      const u = (t) => shoulder.clone().lerp(e, t),
        v = (t) => e.clone().lerp(end, t)
      segments[0](u(0.1), u(0.78))
      segments[1](u(0.77), u(0.87))
      segments[2](v(0.08), v(0.25))
      segments[3](v(0.19), v(0.82))
      segments[4](v(0.81), v(0.97))
      segments[5](v(0.86), v(0.89))
    }
  }
  const rightArm = limb(1),
    leftArm = limb(-1),
    rest = dexterous(humanoid, true)
  rest.pose(0.59, 0.22, 'wrap')
  // Cartesian crane with travelling bridge, X carriage and telescopic spindle.
  const gantry = group(scene),
    beam = group(gantry),
    trolley = group(beam)
  for (let k of [-1, 1]) {
    const x = k * 3.48
    for (let z of [-2.65, 2.48]) {
      box(gantry, dark, 0.52, 4.95, 0.48, x, 2.47, z)
      box(gantry, amber, 0.28, 4.72, 0.5, x, 2.4, z)
      box(gantry, black, 0.77, 0.23, 0.77, x, 0.12, z)
    }
    box(gantry, steel, 0.57, 0.32, 5.89, x, 5, 0)
    box(beam, black, 0.73, 0.42, 1.09, x, 5.25, 0)
  }
  box(beam, amber, 6.94, 0.52, 0.44, 0, 5.42, 0)
  box(beam, steel, 6.95, 0.12, 0.065, 0, 5.42, 0.22)
  for (let i = 0; i < 21; i++) box(beam, black, 0.025, 0.11, 0.02, i * 0.3 - 3, 5.42, 0.26)
  box(trolley, dark, 1.41, 1.03, 0.91, 0, 5.4, 0)
  box(trolley, mint, 1.33, 0.06, 0.92, 0, 5.73, 0)
  plaque(trolley, 1.13, 0, 5.39, 0.47, 0)
  const shaft = bone(gantry, steel, 0.21)
  let body = 0
  function poseRobot(s, h) {
    body = s.body ?? defaults[s.task]
    const isHuman = body === 1,
      isDex = isHuman || body === 2
    const flex = s.flex ?? (s.closed ? 1 : 0)
    base.visible = body === 0 || body === 2
    humanoid.visible = isHuman
    gantry.visible = body === 3
    hand.visible = !isDex
    active.root.visible = isDex
    if (isDex) {
      active.root.position.set(s.x, h, s.z)
      const mode = graspMode(s)
      active.pose(s.digits || flex, s.held || s.digits || s.dropping ? tasks[s.task].radius : 0.051, mode)
    }
    if (isHuman) {
      head.rotation.y = Math.atan2(s.x + 0.52, 4.34 + s.z)
      head.rotation.x = Math.atan2(4.56 - h + 1.1, 4.48 + s.z) * 0.78
      rightArm(V(s.x, h, s.z))
      const raised = s.signal ?? Number(!!s.gate)
      const standby = V(-2.61, 1.65, -0.19).lerp(V(-2.62, 3.42, -0.42), raised)
      leftArm(standby)
      rest.root.position.copy(standby)
      rest.root.rotation.z = -0.14 + 2.94 * raised
    }
    if (body === 3) {
      beam.position.z = s.z
      trolley.position.x = s.x
      shaft(V(s.x, h - 0.2, s.z), V(s.x, 5.2, s.z))
    }
  }
  let yaw = 0.32,
    pitch = 0.39,
    zoom = 1,
    view = 0,
    drag
  const auxCanvas = document.querySelector('#aux'),
    auxContext = auxCanvas.getContext('2d')
  const auxCamera = new T.OrthographicCamera(-2.75, 2.75, 2, -2, 0.05, 30)
  const wristCam = new T.PerspectiveCamera(68, 352 / 256, 0.05, 30)
  let auxMode = 'side',
    visibleState
  const auxLabels = { side: '侧视 · 前后 / 高度', front: '正视 · 左右 / 高度', wrist: '腕部 · 随动' }
  document.querySelectorAll('[data-camera]').forEach(
    (button) =>
      (button.onclick = () => {
        auxMode = button.dataset.camera
        document
          .querySelectorAll('[data-camera]')
          .forEach((b) => b.setAttribute('aria-pressed', String(b === button)))
        paint()
      }),
  )
  function drawAux(w, h) {
    const state = visibleState
    if (!state || !h) return
    const { x, y, z, task } = state
    const [tx, tz, ty] = target(state)
    let camera = auxCamera
    if (auxMode === 'wrist') {
      camera = wristCam
      camera.position.set(x + 0.16, hand.position.y + 0.04, z + 1.14)
      camera.lookAt(x, y + 0.37, z)
    } else if (auxMode === 'side') {
      camera.position.set(9, 1.79, 0)
      camera.lookAt(0, 1.79, 0)
    } else {
      camera.position.set(0.4, 1.79, 9)
      camera.lookAt(0.4, 1.79, 0)
    }
    const width = Math.min(w, 352, (h * 352) / 256),
      height = (width * 256) / 352
    r.setViewport(0, 0, width, height)
    r.shadowMap.autoUpdate = false
    r.render(scene, camera)
    r.shadowMap.autoUpdate = true
    const ctx = auxContext,
      pixel = r.getPixelRatio()
    ctx.fillStyle = '#202d3c'
    ctx.fillRect(0, 0, 352, 256)
    ctx.drawImage(
      r.domElement,
      0,
      r.domElement.height - height * pixel,
      width * pixel,
      height * pixel,
      0,
      0,
      352,
      256,
    )
    r.setViewport(0, 0, w, h)
    function point(v) {
      v.project(camera)
      return [(v.x + 1) * 176, (1 - v.y) * 128]
    }
    const pos = point(V(x, y, z)),
      goal = point(V(tx, ty, tz))
    ctx.lineWidth = 3
    if (auxMode !== 'wrist') {
      ctx.strokeStyle = '#62ebcd'
      ctx.setLineDash([7, 6])
      ctx.beginPath()
      ctx.moveTo(0, goal[1])
      ctx.lineTo(352, goal[1])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(...goal, 13, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.strokeStyle = '#ffae56'
      ctx.beginPath()
      ctx.moveTo(pos[0] - 14, pos[1])
      ctx.lineTo(pos[0] + 14, pos[1])
      ctx.moveTo(pos[0], pos[1] - 14)
      ctx.lineTo(pos[0], pos[1] + 14)
      ctx.stroke()
    } else {
      ctx.strokeStyle = '#7bffdd'
      ctx.beginPath()
      ctx.arc(176, 128, 18, 0, 2 * Math.PI)
      ctx.stroke()
    }
    document.querySelector('#axis').textContent = auxLabels[auxMode]
    const diff = Math.round((ty - y) * 100)
    document.querySelector('#height').textContent = diff
      ? (diff > 0 ? '↑' : '↓') + Math.abs(diff) + ' mm'
      : '等高'
  }
  function paint() {
    let w = host.clientWidth,
      h = host.clientHeight,
      ratio = w / h
    const size =
      view === 3
        ? Math.max(1.9, 2.65 / ratio) / zoom
        : Math.max(body === 3 ? 4.67 : body === 1 ? 4.82 : 4.2, 5.45 / ratio) / zoom
    Object.assign(cam, { left: -size * ratio, right: size * ratio, top: size, bottom: -size })
    cam.updateProjectionMatrix()
    const y = view === 1 ? 1.569 : view === 2 ? 0.07 : view === 3 ? 0.24 : pitch,
      x = view === 3 ? 0.39 : view === 0 ? yaw : 0
    const focus =
      view === 3
        ? V(hand.position.x, hand.position.y - 1.12, hand.position.z)
        : new T.Vector3(
            body === 1 || body === 3 ? 0 : -0.55,
            view === 1 ? 0 : body === 1 ? 3.04 : body === 3 ? 2.85 : 2.38,
            -0.15,
          )
    cam.position
      .set(Math.sin(x) * Math.cos(y), Math.sin(y), Math.cos(x) * Math.cos(y))
      .multiplyScalar(20)
      .add(focus)
    cam.lookAt(focus)
    drawAux(w, h)
    r.render(scene, cam)
  }
  function setView(n) {
    view = n
    document.querySelector('#cam').textContent = ['自由视角', '正上方', '正视角', '手部特写'][view]
    paint()
  }
  document.querySelector('#home').onclick = () => {
    yaw = 0.32
    pitch = 0.39
    zoom = 1
    setView(0)
  }
  document.querySelector('#camera').onclick = () => setView((view + 1) % 4)
  host.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY]
    host.setPointerCapture(e.pointerId)
  }
  host.onlostpointercapture = () => (drag = null)
  host.onpointermove = (e) => {
    if (!drag) return
    yaw -= (e.clientX - drag[0]) * 0.008
    pitch = Math.max(0.06, Math.min(1.56, pitch + (e.clientY - drag[1]) * 0.008))
    drag = [e.clientX, e.clientY]
    setView(0)
  }
  host.onwheel = (e) => {
    e.preventDefault()
    zoom = Math.min(2, Math.max(0.64, zoom * Math.exp(-e.deltaY * 0.001)))
    paint()
  }
  new ResizeObserver(() => {
    r.setSize(host.clientWidth, host.clientHeight, false)
    paint()
  }).observe(host)
  return function (s) {
    const { x, y, z, tx, tz, task, held, closed, done } = s
    const h = y + tasks[task].height
    const dx = x + 3,
      dz = z + 1.3,
      d = Math.hypot(dx, dz),
      dy = h - 1
    const a = Math.atan2(dy, d) + Math.acos(Math.min(1, Math.hypot(d, dy) / 7))
    const ex = 3.5 * Math.cos(a),
      ey = 3.5 * Math.sin(a)
    robot.rotation.y = -Math.atan2(dz, dx)
    upper.rotation.z = a - Math.PI / 2
    elbow.position.set(ex, ey, 0)
    fore.position.copy(elbow.position)
    fore.rotation.z = Math.atan2(dy - ey, d - ex) - Math.PI / 2
    wrist.position.set(d, dy, 0)
    hand.position.set(x, h, z)
    fingers.forEach(
      (g, i) =>
        (g.position.x =
          (i ? 1 : -1) *
          (0.53 +
            ((held || s.dropping ? tasks[task].radius + 0.126 : 0.14) - 0.53) *
              (s.flex ?? (closed ? 1 : 0)))),
    )
    visibleState = s
    poseRobot(s, h)
    env.forEach((p, n) => (p.visible = n === task))
    table.children[1].material.color.setHex(surfaces[task])
    const item = items[task]

    docks[task].position.set(s.gx, 0, s.gz)
    item.position.set(held ? x : s.px, held ? y : s.py, held ? z : s.pz)
    item.rotation.z = s.tilt
    const offered = s.offer ?? Number(s.gate === 'hand' || !!s.answer || s.py === 0.8)
    glove.position.set(s.gx + 1.23 * (1 - offered), -0.006 - 0.08 * (1 - offered), s.gz)
    const [mx, mz] = target(s)
    mark.visible = !s.done
    mark.position.set(mx, 0.016, mz)
    paint()
  }
}
