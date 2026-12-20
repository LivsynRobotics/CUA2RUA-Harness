import { Pair } from './arms.js?v=12'
const T = THREE
const poses = {
  front: [0.3, -0.13, 0.16, 1.34, 90, -14],
  top: [0.3, -0.13, 0.05, 1.24, 90, -88],
  left: [0.3, -0.13, 0.16, 1.38, 180, -16],
  oblique_r: [0.3, -0.13, 0.15, 1.44, 56, -28],
  oblique_l: [0.3, -0.13, 0.15, 1.44, 132, -28],
  free: [0.3, -0.12, 0.14, 1.42, 116, -26],
}
const rad = T.MathUtils.degToRad
const clamp = T.MathUtils.clamp

// Faces in a compiled MJCF mesh use separate local vertex and normal indices.
function mesh(m, id) {
  const result = new T.BufferGeometry()
  const first = m.mesh_faceadr[id] * 3,
    count = m.mesh_facenum[id] * 3
  for (const [name, data, index, base] of [
    ['position', m.mesh_vert, m.mesh_face, m.mesh_vertadr[id]],
    ['normal', m.mesh_normal, m.mesh_facenormal, m.mesh_normaladr[id]],
  ]) {
    const buf = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const p = 3 * (base + index[first + i])
      buf[i * 3] = data[p]
      buf[i * 3 + 1] = data[p + 1]
      buf[i * 3 + 2] = data[p + 2]
    }
    result.setAttribute(name, new T.BufferAttribute(buf, 3))
  }
  if (m.mesh_texcoordadr[id] >= 0 && m.mesh_texcoordnum[id] > 0) {
    const uv = new Float32Array(count * 2),
      coords = m.mesh_texcoord,
      indices = m.mesh_facetexcoord
    const offset = m.mesh_texcoordadr[id]
    for (let i = 0; i < count; i++) {
      const src = (offset + indices[first + i]) * 2
      uv[2 * i] = coords[src]
      uv[2 * i + 1] = coords[src + 1]
    }
    result.setAttribute('uv', new T.BufferAttribute(uv, 2))
  }
  return result
}
function wood(light) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const g = canvas.getContext('2d')
  g.fillStyle = light ? '#d5be9f' : '#86472e'
  g.fillRect(0, 0, 1024, 512)
  for (let y = 0; y < 512; y++) {
    const shade =
      Math.sin(y * 0.055) + 0.4 * Math.sin(y * 0.32) + 0.3 * Math.sin(y * 2.35)
    g.fillStyle =
      'rgba(' +
      (shade > 0 ? '255,242,205' : '44,19,10') +
      ',' +
      0.045 * Math.abs(shade) +
      ')'
    g.fillRect(0, y, 1024, 1)
    for (let i = 0; i < 18; i++) {
      const x = ((i * 439 + y * 189) % 1080) - 65
      g.fillStyle = 'rgba(40,15,0,0.032)'
      g.fillRect(
        x,
        y + Math.sin(x / 105 + y / 31) * 1.3,
        12 + 33 * (1 + Math.sin(i * y)),
        0.8,
      )
    }
  }
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  return t
}

function geometry(m, i) {
  const [a, b, c] = m.geom_size.slice(3 * i, 3 * i + 3)
  switch (m.geom_type[i]) {
    case 0:
      return new T.PlaneGeometry(100, 100)
    case 2:
      return new T.SphereGeometry(a, 32, 20)
    case 3:
      return new T.CapsuleGeometry(a, 2 * b, 10, 24).rotateX(Math.PI / 2)
    case 4:
      return new T.SphereGeometry(1, 32, 20).scale(a, b, c)
    case 5:
      return new T.CylinderGeometry(a, a, 2 * b, 48).rotateX(Math.PI / 2)
    case 6:
      return new T.BoxGeometry(2 * a, 2 * b, 2 * c)
    case 7:
      return mesh(m, m.geom_dataid[i])
    default:
      throw Error('Unsupported geometry ' + m.geom_type[i])
  }
}

function checker() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = '#38404f'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#454f61'
  g.fillRect(0, 0, 128, 128)
  g.fillRect(128, 128, 128, 128)
  const tex = new T.CanvasTexture(c)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.colorSpace = T.SRGBColorSpace
  tex.repeat.set(120, 120)
  return tex
}
function material([r, g, b, a], map = null) {
  return new T.MeshStandardMaterial({
    color: new T.Color().setRGB(r, g, b, T.SRGBColorSpace),
    map,
    transparent: a < 1,
    opacity: a,
    depthWrite: a >= 0.9,
    roughness: 0.64,
  })
}
export class View {
  constructor() {
    this.renderer = new T.WebGLRenderer({ antialias: true })
    const shadows = this.renderer.shadowMap
    shadows.enabled = true
    shadows.type = T.PCFSoftShadowMap
    shadows.autoUpdate = false
    this.camera = new T.PerspectiveCamera(45, 1, 0.025, 60)
    this.camera.up.set(0, 0, 1)
    this.free = poses.free.slice()
    this.scene = new T.Scene()
    this.scene.background = new T.Color(0x172335)
    this.scene.fog = new T.FogExp2(0x19283c, 0.12)
    const sky = new T.HemisphereLight(0xeef6ff, 0xb4c7e2, 1.6)
    sky.position.set(0, 0, 1)
    const key = new T.DirectionalLight(0xfff5ed, 1.96)
    key.position.set(1.4, -1.8, 3)
    key.target.position.set(0.25, -0.13, 0.1)
    key.castShadow = true
    Object.assign(key.shadow.camera, {
      left: -0.9,
      right: 0.9,
      top: 0.9,
      bottom: -0.9,
      near: 0.1,
      far: 6,
    })
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.normalBias = 0.001
    key.shadow.bias = -0.00015
    const fill = new T.DirectionalLight(0xb5dfff, 1.3)
    fill.position.set(-1, 2, 1)
    this.scene.add(sky, key, key.target, fill)
    this.depth = new T.ShaderMaterial({
      vertexShader:
        'varying float z;void main(){vec4 p=modelViewMatrix*vec4(position,1.);z=-p.z;gl_Position=projectionMatrix*p;}',
      fragmentShader:
        'varying float z;void main(){float v=1.-clamp((z-.3)/2.,0.,1.);gl_FragColor=vec4(clamp(vec3(1.4*v-.35,1.25*v-.10,.18+.82*v),0.,1.),1.);}',
    })
    this.objects = []
    this.floor = checker()
    this.woods = [wood(false), wood(true)]
    this.scans = {}
  }
  async badge() {
    this.plaque = await new T.TextureLoader().loadAsync(
      new URL('plaque.png', import.meta.url).href,
    )
    this.plaque.colorSpace = T.SRGBColorSpace
    await Promise.all(
      ['akita_black_bowl', 'plate', 'cream_cheese'].map(async (n) => {
        const t = await new T.TextureLoader().loadAsync(
          new URL('../data/' + n + '.jpg', import.meta.url).href,
        )
        t.colorSpace = T.SRGBColorSpace
        t.flipY = false
        t.needsUpdate = true
        this.scans['scan_' + n] = t
      }),
    )
  }
  setModel(m, sim) {
    this.pair?.dispose()
    this.pair = sim.key ? new Pair(this.scene, sim) : null
    this.bench = sim.task >= 10
    this.scene.background.set(this.bench ? 0x767373 : 0x172335)
    this.scene.fog.color.set(this.bench ? 0x726861 : 0x19283c)
    for (const { obj } of this.objects) {
      this.scene.remove(obj)
      obj.geometry.dispose()
      obj.material.dispose()
    }
    this.objects = []
    const add = (obj, i, site = false) => {
      obj.matrixAutoUpdate = false
      obj.receiveShadow = true
      obj.castShadow =
        !site && obj.material.opacity > 0.5 && m.geom_type[i] !== 0
      this.objects.push({ obj, i, site })
      this.scene.add(obj)
    }
    for (let i = 0; i < m.ngeom; i++) {
      if (m.geom_group[i] === 3) continue
      const mid = m.geom_matid[i]
      const rgba =
        mid < 0
          ? m.geom_rgba.slice(i * 4, i * 4 + 4)
          : m.mat_rgba.slice(mid * 4, mid * 4 + 4)
      if (!rgba[3]) continue
      const mat = material(
        rgba,
        m.geom_type[i] === 0
          ? this.floor
          : m.geom_type[i] === 6 &&
              Math.abs(m.geom_size[i * 3] - 0.116) < 1e-6 &&
              Math.abs(m.geom_size[i * 3 + 2] - 0.0006) < 1e-6
            ? this.plaque
            : null,
      )
      if (this.bench) {
        const label = sim.mj.mj_id2name(m, 5, i)
        if (label === 'table_surface') {
          mat.color.set(0xffffff)
          mat.map = this.woods[Number(sim.task >= 12)]
        }
        if (label === 'lab_floor') {
          mat.color.set(0x77716a)
          mat.map = null
        }
        if (label && this.scans[label]) mat.map = this.scans[label]
        if (label === 'scan_key' || label === 'scan_coin') {
          mat.metalness = 0.32
          mat.roughness = 0.37
        }
      }
      add(new T.Mesh(geometry(m, i), mat), i)
    }
    for (let i = 0; i < m.nsite; i++)
      if (m.site_rgba[i * 4 + 3] > 0) {
        add(
          new T.Mesh(
            new T.SphereGeometry(m.site_size[i * 3], 20, 12),
            material(m.site_rgba.slice(i * 4, i * 4 + 4)),
          ),
          i,
          true,
        )
      }
  }
  sync(d) {
    this.pair?.update(d)
    for (const { obj, i, site } of this.objects) {
      const r = (site ? d.site_xmat : d.geom_xmat).subarray(i * 9)
      const p = (site ? d.site_xpos : d.geom_xpos).subarray(i * 3)
      obj.matrix.set(
        r[0],
        r[1],
        r[2],
        p[0],
        r[3],
        r[4],
        r[5],
        p[1],
        r[6],
        r[7],
        r[8],
        p[2],
        0,
        0,
        0,
        1,
      )
      obj.matrixWorldNeedsUpdate = true
    }
    this.dirty = true
  }
  move({
    home,
    dAzimuth = 0,
    dElevation = 0,
    dDistance = 0,
    dPanX = 0,
    dPanY = 0,
  }) {
    if (home) this.free = (this.freeHome || poses.free).slice()
    const p = this.free
    p[4] += dAzimuth
    p[5] = clamp(p[5] + dElevation, -89, -4)
    p[3] = clamp(p[3] + dDistance, 0.35, 3)
    const a = rad(p[4])
    p[0] += -Math.sin(a) * dPanX + Math.cos(a) * dPanY
    p[1] += Math.cos(a) * dPanX + Math.sin(a) * dPanY
  }
  draw(canvas, name, depth) {
    const { camera, renderer, scene } = this
    let w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const dualView = this.pair && ['front', 'top', 'left'].includes(name)
    if (dualView) {
      w = Math.min(w, (h * 4) / 3)
      h = (w * 3) / 4
    }
    const scale = Math.min(devicePixelRatio, 2, 1920 / w, 1200 / h)
    const W = Math.round(w * scale),
      H = Math.round(h * scale)
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W
      canvas.height = H
    }
    if (renderer.domElement.width !== W || renderer.domElement.height !== H)
      renderer.setSize(W, H, false)
    const [x, y, z, d, az, el] = name === 'free' ? this.free : poses[name]
    const a = rad(az),
      e = rad(el)
    camera.aspect = W / H
    camera.fov =
      (2 *
        Math.atan(
          Math.tan(rad(22.5)) *
            Math.max(
              name === 'top' ? 1.1 : name === 'free' ? 1 : 1.25,
              (name === 'top' ? 1.44 : 1.16) / camera.aspect,
            ),
        ) *
        180) /
      Math.PI
    camera.up.set(0, 0, 1)
    camera.position.set(
      x - d * Math.cos(a) * Math.cos(e),
      y - d * Math.sin(a) * Math.cos(e),
      z - d * Math.sin(e),
    )
    camera.lookAt(x, y, z)
    if (dualView) this.pair.camera(camera, name)
    camera.updateProjectionMatrix()
    scene.overrideMaterial = depth ? this.depth : null
    if (!depth && this.dirty) {
      renderer.shadowMap.needsUpdate = true
      this.dirty = false
    }
    renderer.render(scene, camera)
    canvas
      .getContext('2d', { alpha: false })
      .drawImage(renderer.domElement, 0, 0)
  }
}
