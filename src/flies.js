import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { PI, sin, cos, hypot, atan2 } = Math
const { clamp, damp, smoothstep } = THREE.MathUtils
const V = THREE.Vector3
const TAU = 2 * PI
const up = new V(0, 1, 0)

// Body length is one unit. The head faces +Z. The feet share a ground plane.
const foot = .34
function bottlefly() {
  const pieces = []
  const ink = 0x151419
  function solid(geometry, paint) {
    const p = geometry.attributes.position
    const rgb = []
    for (let i = 0; i < p.count; i++) {
      const color = typeof paint === 'function' ? paint(p.getX(i), p.getY(i), p.getZ(i)) : paint
      new THREE.Color(color).toArray(rgb, rgb.length)
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    pieces.push(geometry)
    return geometry
  }
  function oval(x, y, z, w, h, d, paint, res = 12) {
    return solid(new THREE.SphereGeometry(1, res, res), paint).scale(w, h, d).translate(x, y, z)
  }
  function rod(from, to, start, end, paint = ink) {
    const a = new V(...from), b = new V(...to)
    const direction = b.clone().sub(a)
    const q = new THREE.Quaternion().setFromUnitVectors(up, direction.clone().normalize())
    const mid = a.lerp(b, .5)
    solid(new THREE.CylinderGeometry(end, start, direction.length(), 5, 1, true), paint)
      .applyQuaternion(q).translate(mid.x, mid.y, mid.z)
  }

  // Ridged blue-green abdomen, dark dorsal seam and striped thorax.
  const abdomen = oval(0, -.012, -.272, .162, .149, .256, (x, y, z) => {
    if (Math.abs(x) < .09 || cos(23 * z) > .7) return 0x101721
    return y < .1 ? 0x12202a : 0x165057
  }, 22)
  const p = abdomen.attributes.position
  for (let i = 0; i < p.count; i++) {
    const s = (1 + p.getZ(i) * .34) * (1 - .027 * cos(23 * (p.getZ(i) + .272) / .256))
    p.setX(i, p.getX(i) * s)
    p.setY(i, p.getY(i) * s)
  }
  abdomen.computeVertexNormals()
  oval(0, .028, .056, .184, .186, .216,
    (x, y) => y > .3 && sin(Math.abs(x) * 13) > 0 ? 0x394344 : 0x191d23, 18)
  oval(0, .025, .323, .17, .15, .148, ink)
  rod([0, -.062, .4], [0, -.172, .456], .029, .015)
  oval(0, -.175, .455, .032, .018, .021, 0x332728, 7)

  for (const s of [-1, 1]) {
    oval(s * .113, .053, .36, .09, .127, .11,
      (x, y, z) => z + y * .6 > .22 ? 0x982619 : 0x591417, 14)
    rod([s * .034, .067, .453], [s * .05, .099, .505], .014, .01)
    rod([s * .05, .099, .505], [s * .118, .143, .53], .006, .001)
    // Halteres beneath the wing hinge.
    rod([s * .117, .018, -.045], [s * .208, .038, -.123], .007, .009)
    oval(s * .208, .038, -.123, .022, .024, .021, 0xbc8d52, 6)

    // Coxa, bent femur, tibia, tarsus and claw, in fore / mid / hind pairs.
    for (const [root, kneeX, kneeZ, heelX, heelZ, toeZ] of [
      [.18, .223, .314, .226, .376, .501],
      [.065, .32, .122, .364, .008, -.06],
      [-.054, .304, -.224, .316, -.374, -.512]
    ]) {
      const hip = [s * .093, -.094, root]
      const knee = [s * kneeX, -.061, kneeZ]
      const ankle = [s * heelX, -.289, heelZ]
      const toe = [s * (heelX + .07), -foot + .008, toeZ]
      rod(hip, knee, .025, .016)
      rod(knee, ankle, .016, .011)
      rod(ankle, toe, .012, .008)
      oval(...knee, .018, .018, .019, ink, 6)
      oval(...ankle, .013, .013, .014, ink, 6)
      rod(toe, [toe[0] * 1.08, -foot + .005, toeZ * 1.06], .008, .003)
      rod(knee, [knee[0] * 1.18, -.053, kneeZ * 1.07], .006, .0001)
    }
    for (let j = 0; j < 8; j++) {
      const z = .16 - j * .033
      const y = .16 - (z - .046) ** 2 * 3
      rod([s * .093, y, z], [s * (.14 + .02 * sin(j * 7)), y + .069, z - .073], .006, .0001)
    }
  }

  const model = mergeGeometries(pieces)
  for (const part of pieces) part.dispose()
  return model
}

// Each cross section is defined by longitudinal distance and fractional chord.
// Thin ribbons of darker material trace the costa, radial and cross veins.
function wing() {
  const positions = [], colors = [], indices = []
  function point(u, v, hex, opacity) {
    const width = .29 * Math.pow(Math.max(0, sin(PI * (.03 + .967 * u))), .55) * (.63 + .54 * u)
    positions.push(.79 * u, .024 * sin(PI * v) * sin(PI * u), .038 * u - (v - .28) * width)
    new THREE.Color(hex).toArray(colors, colors.length)
    colors.push(opacity)
  }
  const rows = 24, cols = 6
  function grid(start, w, h) {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
      const a = start + i * (h + 1) + j, b = a + h + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    point(i / rows, j / cols, j === 1 || j === 4 ? 0xc4e1ec : 0x779ba4, .38)
  }
  grid(0, rows, cols)
  function vein(path, thickness = .026) {
    const start = positions.length / 3
    for (const [u, v] of path) {
      point(u, v - thickness, 0x31303b, .66)
      point(u, v + thickness, 0x31303b, .66)
    }
    grid(start, path.length - 1, 1)
  }
  const edge = Array.from({ length: rows + 1 }, (_, i) => i / rows)
  vein(edge.map(u => [u, .01]), .04)
  vein(edge.map(u => [u, .99]))
  vein([[0, .44], [.25, .24], [.5, .16], [.68, 0]])
  vein([[.25, .24], [.47, .31], [.73, .31], [.98, .2]])
  vein([[0, .5], [.25, .52], [.63, .57], [.83, .56], [.97, .37]])
  vein([[.05, .65], [.31, .82], [.57, 1]])
  vein([[.46, .31], [.49, .53]])
  vein([[.61, .57], [.56, .98]])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function rng(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}

const polar = (a, r, y) => new V(sin(a) * r, y, cos(a) * r)
const clearance = y => clamp(2.12 - .774 * y, .35, 1.64) * (1 - smoothstep(y, 2.24, 2.56))
const arc = angle => atan2(sin(angle), cos(angle))

function nextTarget(f, swarm) {
  const rand = f.rand
  const takeoff = f.mode === 'rest'
  const land = !takeoff && f.hops > 3 && rand() < .22 &&
    !swarm.some(other => other.mode === 'rest' || other.mode === 'land')
  const azimuth = atan2(f.pos.x, f.pos.z)
  if (rand() < .29) f.direction *= -1
  for (let trial = 0; trial < 9; trial++) {
    const a = azimuth + f.direction * (.2 + rand() * (takeoff ? .26 : .89))
    const y = land ? f.size * foot : clamp(f.pos.y + 1.62 * (rand() - .46) +
      (1.32 - f.pos.y) * .31 + (takeoff ? .66 : 0), .4 + rand() * .3, 2.57)
    const r = land ? 1.76 + rand() * .25 : clearance(y) + .07 + rand() * Math.min(.81, 1.96 - clearance(y))
    f.target.copy(polar(a, r, y))
    if (swarm.every(other => other === f || (other.pos.distanceToSquared(f.target) > .46 &&
      other.target.distanceToSquared(f.target) > .51))) break
  }
  f.mode = land ? 'land' : 'dart'
  f.hops = land ? 0 : f.hops + 1
  f.speed = land ? 2.5 : 2.65 + rand() * 1.8
  // Retry if another fly is blocking the approach.
  f.wait = land ? 2.2 : 1.45
  if (takeoff) f.vel.y = 1.75
}

const delta = new V(), acceleration = new V()

// Limit acceleration as well as speed. Substeps keep fast turns stable at low frame rates.
function integrate(f, swarm, time, dt) {
  f.wait -= dt
  if (f.wait <= 0) nextTarget(f, swarm)
  const { pos, vel, target, phase } = f
  const t = time + phase
  const rest = f.mode === 'rest', hover = f.mode === 'hover'
  const d = delta.subVectors(target, pos)
  if (hover) {
    d.x += .089 * sin(7 * t) + .019 * cos(23.6 * t)
    d.y += .068 * sin(8.4 * t) + .012 * sin(37 * t)
    d.z += .077 * sin(5.9 * t)
  }
  if (!rest) {
    const gain = f.mode === 'land' ? 8 : 12
    acceleration.copy(d).multiplyScalar(gain).clampLength(0, f.speed).sub(vel).multiplyScalar(17)
    for (const other of swarm) {
      if (other === f) continue
      d.subVectors(pos, other.pos)
      const distance = d.length()
      if (distance < .47) acceleration.addScaledVector(d, 75 * (.47 - distance) / (distance + .001))
    }
    vel.addScaledVector(acceleration.clampLength(0, 27), dt)
    pos.addScaledVector(vel, dt)
    pos.y = Math.max(f.size * foot, pos.y)
    // Slide along a conservative envelope around the coil.
    const r = hypot(pos.x, pos.z), wall = clearance(pos.y)
    if (r < wall && r > 0) {
      const nx = pos.x / r, nz = pos.z / r
      const inward = Math.min(0, nx * vel.x + nz * vel.z)
      pos.x = wall * nx
      pos.z = wall * nz
      vel.x -= inward * nx
      vel.z -= inward * nz
    }
    if (!hover && target.distanceToSquared(pos) < .00032 && vel.lengthSq() < .14) {
      if (f.mode === 'land') {
        f.mode = 'rest'
        f.wait = .87 + f.rand() * 1.51
        pos.copy(target)
        vel.setScalar(0)
      } else {
        f.mode = 'hover'
        f.wait = .27 + f.rand() * 1.06
      }
    }
  }
  const h = hypot(vel.x, vel.z)
  const heading = rest ? f.yaw : (hover || h < .3) ? atan2(-pos.x, -pos.z) + sin(5.4 * t) * .45 :
    atan2(vel.x, vel.z)
  const turn = arc(heading - f.yaw)
  f.yaw += turn * (1 - Math.exp(-(hover ? 6 : 18) * dt))
  f.bank = damp(f.bank, -clamp(turn * h * .31, -.63, .63), 12, dt)
  f.pitch = damp(f.pitch, rest ? 0 : clamp(-.12 + h * .088 - vel.y * .22, -.64, .66), 16, dt)
  f.fold = damp(f.fold, rest ? 1 : 0, rest ? 10 : 49, dt)
}

export function createFlies(scene) {
  const group = new THREE.Group()
  group.name = 'Bottleflies'
  const swarm = [
    [-1.23, 1.83, .87], [-2.34, 1.47, 1.92], [2.02, 1.84, 1.32],
    [.72, 1.54, 2.14], [-.26, 1.81, 1.34], [1.01, 1.92, .48]
  ].map(([a, r, y], i) => {
    const pos = polar(a + .427, r, y)
    const rand = rng(2825 + 122881 * i)
    return { rand, pos, target: pos.clone(), vel: new V(), phase: rand() * 15, size: .132 + rand() * .021,
      mode: 'hover', wait: .34 + i * .263, yaw: a + PI, bank: 0, pitch: -.15, fold: 0,
      direction: i % 3 === 0 ? -1 : 1, hops: i, speed: 3, hz: 178 + rand() * 42 }
  })
  function batch(geometry, material, count = swarm.length) {
    const mesh = new THREE.InstancedMesh(geometry, material, count)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    group.add(mesh)
    return mesh
  }
  const bodies = batch(bottlefly(), new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: .23, roughness: .34
  }))
  bodies.castShadow = true
  const wings = batch(wing(), new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    forceSinglePass: true, metalness: .11, roughness: .26
  }), swarm.length * 2)
  const shadows = batch(new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      varying float weight;
      void main() {
        coord = uv * 2. - 1.;
        weight = instanceColor.r;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float weight;
      void main() {
        gl_FragColor = vec4(0., 0., 0., exp(-5. * dot(coord,coord)) * weight);
      }`
  }))
  scene.add(group)
  const body = new THREE.Object3D(), hinge = new THREE.Object3D(), shade = new THREE.Object3D()
  const color = new THREE.Color()
  function update(time, dt = 0) {
    dt = clamp(dt, 0, .15)
    const steps = Math.ceil(dt * 120)
    for (let k = 0; k < steps; k++) {
      for (const f of swarm) integrate(f, swarm, time - dt + (k + 1) * dt / steps, dt / steps)
    }
    swarm.forEach((f, i) => {
      body.position.copy(f.pos)
      body.rotation.set(f.pitch, f.yaw, f.bank, 'YXZ')
      body.scale.setScalar(f.size)
      body.updateMatrix()
      bodies.setMatrixAt(i, body.matrix)
      // Sample independent ~200 Hz strokes. The wing twists through stroke reversal.
      const cycle = TAU * (f.hz * time + .23 * sin(14 * time + f.phase)) + f.phase
      for (const s of [-1, 1]) {
        const spread = 1 - f.fold
        const sweep = .44 + .36 * sin(cycle) + .032 * cos(f.phase + time)
        const lift = .14 + .72 * cos(cycle)
        hinge.position.set(s * .105, .136, .041)
        hinge.rotation.set(.48 * sin(cycle) * spread,
          s * (sweep * spread + 1.36 * f.fold),
          (s < 0 ? PI : 0) + s * (lift * spread + .071 * f.fold), 'YXZ')
        hinge.updateMatrix()
        wings.setMatrixAt(2 * i + (s > 0 ? 1 : 0), hinge.matrix.premultiply(body.matrix))
      }
      const h = Math.max(0, f.pos.y - f.size * foot)
      const blur = f.size + .46 * h
      shade.position.set(f.pos.x, .001, f.pos.z)
      shade.rotation.y = f.yaw
      shade.scale.set(blur * .63, 1, blur)
      shade.updateMatrix()
      shadows.setMatrixAt(i, shade.matrix)
      shadows.setColorAt(i, color.setScalar(.33 * (1 - smoothstep(h, 0, .87)) / (1 + h * 12)))
    })
    bodies.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = true
    shadows.instanceMatrix.needsUpdate = shadows.instanceColor.needsUpdate = true
  }
  update(0, 0)
  return { update, group }
}
