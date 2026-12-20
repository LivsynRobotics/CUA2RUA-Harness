// Articulated visual proxy for the X5 pair. Both wrist cameras use the
// simulated tool transform, never recorded video or a target look-at.
const T = THREE
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const dark = 0x181819,
  ivory = 0xe5e2dc,
  steel = 0x989694
const zAxis = vec(0, 0, 1)
function part(parent, geometry, color, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({
      color,
      roughness: 0.44,
      metalness: color === steel ? 0.56 : 0.21,
    }),
  )
  obj.position.set(x, y, z)
  obj.castShadow = obj.receiveShadow = true
  parent.add(obj)
  return obj
}
function box(parent, c, x, y, z, w, h, d) {
  return part(parent, new T.BoxGeometry(w, h, d), c, x, y, z)
}
function motor(parent, c, x, y, z, r, h) {
  return part(
    parent,
    new T.CylinderGeometry(r, r, h, 36).rotateX(Math.PI / 2),
    c,
    x,
    y,
    z,
  )
}
function span(obj, start, end) {
  const v = end.clone().sub(start)
  obj.position.lerpVectors(start, end, 0.5)
  obj.scale.z = v.length()
  obj.quaternion.setFromUnitVectors(zAxis, v.normalize())
}
function arm(root, side) {
  const base = vec(side * 0.385, -0.38, 0.095)
  box(root, dark, base.x, base.y, 0.008, 0.14, 0.132, 0.016)
  motor(root, ivory, base.x, base.y, 0.046, 0.058, 0.068)
  motor(root, dark, base.x, base.y, 0.089, 0.046, 0.025)
  const shoulder = motor(root, dark, ...base.toArray(), 0.045, 0.09)
  shoulder.rotation.y = Math.PI / 2
  const upper = motor(root, dark, 0, 0, 0, 0.036, 1)
  const fore = new T.Group(),
    hand = new T.Group()
  root.add(fore, hand)
  box(fore, ivory, 0, 0, -0.085, 0.058, 0.045, 0.76)
  motor(fore, dark, 0, 0, 0.395, 0.031, 0.205)
  for (const i of [-1, 1]) {
    motor(fore, ivory, i * 0.023, 0, -0.085, 0.015, 0.76)
    box(fore, steel, i * 0.037, 0, 0, 0.002, 0.011, 0.52)
  }
  const elbow = motor(root, dark, 0, 0, 0, 0.046, 0.103)
  elbow.rotation.y = Math.PI / 2
  const cap = motor(elbow, steel, 0, 0, -side * 0.052, 0.032, 0.003)
  for (let i = 0; i < 6; i++)
    motor(
      cap,
      dark,
      0.023 * Math.cos((i * Math.PI) / 3),
      0.023 * Math.sin((i * Math.PI) / 3),
      -side * 0.002,
      0.0027,
      0.002,
    )
  const joint = motor(hand, dark, 0, 0, 0.151, 0.036, 0.075)
  joint.rotation.y = Math.PI / 2
  motor(joint, steel, 0, 0, -side * 0.038, 0.027, 0.002)
  for (let i = 0; i < 6; i++)
    motor(
      joint,
      dark,
      0.019 * Math.cos((i * Math.PI) / 3),
      0.019 * Math.sin((i * Math.PI) / 3),
      -side * 0.04,
      0.002,
      0.002,
    )
  for (let k = 0; k < 7; k++)
    box(
      hand,
      dark,
      side * (0.028 + k * 0.005),
      0.026,
      0.102,
      0.002,
      0.01,
      0.001,
    )
  motor(hand, dark, 0, 0, 0.119, 0.032, 0.064)
  motor(hand, steel, 0, 0, 0.09, 0.029, 0.006)
  motor(hand, dark, 0, 0, 0.083, 0.028, 0.012)
  box(hand, dark, 0, 0, 0.067, 0.134, 0.031, 0.025)
  box(hand, ivory, side * 0.045, 0.023, 0.083, 0.078, 0.025, 0.038)
  box(hand, steel, side * 0.045, 0.037, 0.083, 0.065, 0.002, 0.023)
  motor(hand, dark, side * 0.045, 0.035, 0.071, 0.009, 0.018)
  const fingers = [-1, 1].map((i) => {
    const finger = new T.Group()
    hand.add(finger)
    box(finger, dark, i * 0.008, 0, 0.049, 0.023, 0.029, 0.018)
    box(finger, dark, i * 0.004, 0, 0.026, 0.009, 0.021, 0.046)
    box(finger, 0x303031, 0, 0, 0.012, 0.003, 0.022, 0.021)
    for (const x of [-1, 1])
      motor(finger, steel, i * 0.008, x * 0.007, 0.059, 0.002, 0.002)
    return finger
  })
  return {
    hand,
    update(d, i, gap) {
      hand.position.fromArray(d.mocap_pos, i * 3)
      const [w, x, y, z] = d.mocap_quat.slice(i * 4, i * 4 + 4)
      hand.quaternion.set(x, y, z, w)
      fingers[0].position.x = -gap
      fingers[1].position.x = gap
      const wrist = vec(0, 0, 0.151)
        .applyQuaternion(hand.quaternion)
        .add(hand.position)
      const axis = wrist.clone().sub(base)
      const length = axis.length()
      axis.normalize()
      const bend = vec(side, 0.12, 0.45)
      bend.addScaledVector(axis, -bend.dot(axis)).normalize()
      const center = elbow.position.lerpVectors(base, wrist, 0.5)
      center.addScaledVector(
        bend,
        Math.sqrt(Math.max(0, 0.335 ** 2 - length ** 2 / 4)),
      )
      span(upper, base, center)
      span(fore, center, wrist)
    },
  }
}
export class Pair {
  constructor(scene, sim) {
    this.sim = sim
    this.root = new T.Group()
    scene.add(this.root)
    this.arms = [-1, 1].map((side) => arm(this.root, side))
  }
  update(d) {
    this.arms.forEach((a, i) => a.update(d, i, this.sim.key.arms[i].gap))
  }
  camera(cam, name) {
    if (name === 'front') {
      cam.position.set(0, -0.56, 0.62)
      cam.lookAt(0, 0, 0)
      cam.fov = 55
    } else {
      const { hand } = this.arms[Number(name === 'left')]
      cam.position.copy(hand.localToWorld(vec(0, 0.052, 0.07)))
      cam.up.copy(vec(0, 1, 0).applyQuaternion(hand.quaternion))
      cam.lookAt(hand.localToWorld(vec(0, 0.007, -0.047)))
      cam.fov = 79
    }
  }
  dispose() {
    this.root.removeFromParent()
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
  }
}
