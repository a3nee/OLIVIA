/**
 * A cabeça da Olivia em 3D, modelada aqui por fórmulas: não há ficheiros de modelos para descarregar.
 * A cara olha para +z e tem cerca de 2 unidades de altura.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { REST, type Mouth } from './mouth.ts'

export type Mood = 'idle' | 'listening' | 'thinking' | 'speaking'

export interface Head {
  /** `look` é para onde está o rato, de -1 a 1 em cada eixo; `calm` tira os movimentos de enfeite. */
  render(seconds: number, mouth: Mouth, mood: Mood, look: { x: number; y: number }, calm: boolean): void
  resize(width: number, height: number): void
  accent(color: string): void
  /** Desenha com menos pormenor, para computadores lentos. */
  lighter(): void
  dispose(): void
}

const SKIN = 0xf0bd9c
const HAIR = 0x4a2a1c
const MOUTH_Y = -0.5
const EYE = { x: 0.32, y: 0.04, r: 0.235 }

const { smoothstep, lerp, clamp } = THREE.MathUtils
const bump = (x: number, y: number, cx: number, cy: number, sx: number, sy = sx) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2)

/** Um ponto da esfera passa a um ponto da cabeça. */
function sculpt(p: THREE.Vector3) {
  const jaw = smoothstep(-p.y, 0.05, 1)
  let x = p.x * 0.87 * (1 - 0.2 * jaw)
  let y = p.y * (p.y < 0 ? 0.99 : 1.06)
  let z = p.z * 0.93 * (1 - 0.1 * jaw)
  const front = smoothstep(p.z, 0.05, 0.5)
  if (front) {
    const side = Math.abs(x)
    z += front * (
      -0.1 * bump(side, y, EYE.x, EYE.y, 0.2, 0.15) +
      0.04 * bump(x, y, 0, -0.03, 0.075, 0.2) +
      0.15 * bump(x, y, 0, -0.2, 0.085, 0.085) +
      0.05 * bump(side, y, 0.085, -0.225, 0.05, 0.045) +
      0.065 * bump(side, y, 0.42, -0.28, 0.2, 0.17) +
      0.07 * bump(x, y, 0, MOUTH_Y, 0.24, 0.17) -
      0.025 * bump(x, y, 0, MOUTH_Y - 0.2, 0.16, 0.05) +
      0.08 * bump(x, y, 0, -0.82, 0.2, 0.14)
    )
  }
  return p.set(x, y, z)
}

/** A altura da cara em cada ponto (x, y), para assentar nela os lábios e as sobrancelhas. */
function surface(x: number, y: number) {
  const dir = new THREE.Vector3()
  let px = x / 0.8
  let py = y / 1.06
  const at = new THREE.Vector3()
  for (let i = 0; i < 9; i++) {
    const rest = Math.max(0.0001, 1 - px * px - py * py)
    at.copy(dir.set(px, py, Math.sqrt(rest)))
    sculpt(at)
    px += (x - at.x) / 0.8
    py += (y - at.y) / 1.06
  }
  return at.z
}

/** Um fio de cabelo grosso (ou uma sobrancelha): tubo achatado que afina nas pontas. */
function lock(points: THREE.Vector3[], width: number, thick: number, taper: (t: number) => number, center: THREE.Vector3, steps = 40, sides = 10) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
  const position: number[] = []
  const index: number[] = []
  const out = new THREE.Vector3()
  const across = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const p = curve.getPointAt(t)
    const along = curve.getTangentAt(t)
    out.copy(p).sub(center)
    out.addScaledVector(along, -out.dot(along)).normalize()
    across.crossVectors(along, out).normalize()
    const size = taper(t)
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2
      const q = p.clone().addScaledVector(across, Math.cos(a) * width * size).addScaledVector(out, Math.sin(a) * thick * size)
      position.push(q.x, q.y, q.z)
      if (i < steps) {
        const here = i * sides + j
        const next = i * sides + ((j + 1) % sides)
        index.push(here, next, here + sides, next, next + sides, here + sides)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** Números sempre iguais, para o cabelo não mudar de cada vez que se abre a aba. */
function dice(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

function irisTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  const mid = size / 2
  const fill = c.createRadialGradient(mid, mid, 20, mid, mid, mid)
  fill.addColorStop(0, '#a9a052')
  fill.addColorStop(0.45, '#7c8a3c')
  fill.addColorStop(0.8, '#4c5a26')
  fill.addColorStop(0.97, '#1c2410')
  c.fillStyle = fill
  c.fillRect(0, 0, size, size)
  const random = dice(7)
  for (let i = 0; i < 150; i++) {
    const a = random() * Math.PI * 2
    c.strokeStyle = random() > 0.5 ? '#d8cf7a40' : '#1f2a1040'
    c.lineWidth = 1 + random() * 2
    c.beginPath()
    c.moveTo(mid + Math.cos(a) * 50, mid + Math.sin(a) * 50)
    c.lineTo(mid + Math.cos(a) * (80 + random() * 36), mid + Math.sin(a) * (80 + random() * 36))
    c.stroke()
  }
  c.fillStyle = '#0b0a08'
  c.beginPath()
  c.arc(mid, mid, 54, 0, Math.PI * 2)
  c.fill()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const LIP_U = 48
const LIP_V = 10

/** Um lábio: uma faixa de um canto ao outro da boca, redonda de dentro para fora. */
function lipGeometry() {
  const geometry = new THREE.BufferGeometry()
  const index: number[] = []
  for (let i = 0; i < LIP_U; i++)
    for (let j = 0; j < LIP_V; j++) {
      const a = i * (LIP_V + 1) + j
      const b = a + LIP_V + 1
      index.push(a, a + 1, b, a + 1, b + 1, b)
    }
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((LIP_U + 1) * (LIP_V + 1) * 3), 3))
  geometry.setIndex(index)
  return geometry
}

export function createHead(canvas: HTMLCanvasElement): Head {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = true
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room, 0.04)
  room.dispose()
  pmrem.dispose()
  scene.environment = environment.texture
  scene.environmentIntensity = 0.42
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50)

  const key = new THREE.DirectionalLight(0xfff0e0, 2.5)
  key.position.set(-2.2, 2.6, 4.2)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 7
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.025
  Object.assign(key.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -2, near: 1, far: 10 })
  const fill = new THREE.DirectionalLight(0xffd9c8, 0.7)
  fill.position.set(3, 0.2, 3)
  const rimLeft = new THREE.DirectionalLight(0xffffff, 1.1)
  rimLeft.position.set(-3, 1.6, -2.6)
  const rimRight = rimLeft.clone()
  rimRight.position.x = 3
  scene.add(key, fill, rimLeft, rimRight)

  const skin = (extra: THREE.MeshPhysicalMaterialParameters = {}) =>
    new THREE.MeshPhysicalMaterial({ color: SKIN, roughness: 0.52, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xff8f70), ...extra })

  const body = new THREE.Group()
  const head = new THREE.Group()
  scene.add(body, head)
  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, shadow = true) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = shadow
    parent.add(mesh)
    return mesh
  }

  // ---- A cabeça. A boca é um buraco a sério: a pele não se desenha dentro do contorno dos lábios.
  const hole = { uMouth: { value: new THREE.Vector4(0.2, 0, 0, 0) }, uJaw: { value: 0 } }
  const faceSkin = skin({ vertexColors: true, color: 0xffffff })
  faceSkin.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, hole)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uJaw;\nvarying vec3 vFace;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y -= uJaw * smoothstep(${(MOUTH_Y + 0.03).toFixed(3)}, ${(MOUTH_Y - 0.07).toFixed(3)}, position.y) * smoothstep(-0.1, 0.5, position.z) * exp(-position.x * position.x * 3.2);
        vFace = transformed;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uMouth;\nvarying vec3 vFace;')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        float mt = vFace.x / uMouth.x;
        float gap = pow(max(0.0, 1.0 - mt * mt), 0.62);
        float my = vFace.y - (${MOUTH_Y.toFixed(3)}) - uMouth.w * mt * mt;
        if (vFace.z > 0.3 && abs(mt) < 1.0 && my < uMouth.y * gap && my > -uMouth.z * gap) discard;`,
      )
  }
  const skull = new THREE.SphereGeometry(1, 260, 260)
  {
    const at = skull.attributes.position
    const colors = new Float32Array(at.count * 3)
    const p = new THREE.Vector3()
    const base = new THREE.Color(SKIN)
    const blush = new THREE.Color(0xe58672)
    const c = new THREE.Color()
    for (let i = 0; i < at.count; i++) {
      sculpt(p.fromBufferAttribute(at, i))
      at.setXYZ(i, p.x, p.y, p.z)
      const side = Math.abs(p.x)
      const red = p.z > 0.2 ? 0.52 * bump(side, p.y, 0.44, -0.24, 0.17, 0.13) + 0.3 * bump(p.x, p.y, 0, -0.21, 0.1, 0.08) + 0.15 * bump(p.x, p.y, 0, -0.85, 0.15, 0.1) : 0
      c.copy(base).lerp(blush, Math.min(0.75, red)).toArray(colors, i * 3)
    }
    skull.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    skull.computeVertexNormals()
  }
  add(head, skull, faceSkin)

  // ---- A boca: o que se vê lá dentro e os lábios.
  const dark = new THREE.MeshStandardMaterial({ color: 0x5a1a1c, roughness: 0.8, side: THREE.BackSide })
  const mouthZ = surface(0, MOUTH_Y)
  const cavity = add(head, new THREE.SphereGeometry(1, 32, 24), dark, false)
  cavity.scale.set(0.25, 0.22, 0.2)
  cavity.position.set(0, MOUTH_Y, mouthZ - 0.29)
  const enamel = new THREE.MeshPhysicalMaterial({ color: 0xfffaf2, roughness: 0.25, clearcoat: 0.6 })
  const arch = (height: number) => new THREE.CylinderGeometry(0.235, 0.225, height, 40, 1, true, -1.05, 2.1)
  enamel.side = THREE.DoubleSide
  const upper = add(head, arch(0.085), enamel, false)
  upper.position.set(0, MOUTH_Y + 0.035, mouthZ - 0.285)
  const lower = add(head, arch(0.06), enamel, false)
  const tongue = add(head, new THREE.SphereGeometry(1, 32, 20), new THREE.MeshPhysicalMaterial({ color: 0xd9676a, roughness: 0.4, clearcoat: 0.3 }), false)
  tongue.scale.set(0.12, 0.045, 0.13)

  const rouge = new THREE.MeshPhysicalMaterial({ color: 0xc8666a, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.35, side: THREE.DoubleSide })
  const topLip = add(head, lipGeometry(), rouge, false)
  const lowLip = add(head, lipGeometry(), rouge, false)
  // A altura da pele à volta da boca, medida uma vez.
  const GRID = 40
  const AREA = { x: 0.34, low: -0.2, high: 0.16 }
  const relief = Array.from({ length: GRID + 1 }, (_, j) =>
    Array.from({ length: GRID + 1 }, (_, i) => surface((i / GRID) * AREA.x, MOUTH_Y + lerp(AREA.low, AREA.high, j / GRID))),
  )
  const skinAt = (x: number, y: number) => {
    const u = clamp(Math.abs(x) / AREA.x, 0, 0.999) * GRID
    const v = clamp((y - AREA.low) / (AREA.high - AREA.low), 0, 0.999) * GRID
    const i = Math.floor(u)
    const j = Math.floor(v)
    return lerp(lerp(relief[j][i], relief[j][i + 1], u - i), lerp(relief[j + 1][i], relief[j + 1][i + 1], u - i), v - j)
  }

  const shapeMouth = ({ open, width }: Mouth, smile: number) => {
    const half = 0.125 + width * 0.12 - open * 0.018
    const top = open * 0.035
    const drop = open * 0.19
    const corner = 0.015 + smile * 0.075 * (1 - open * 0.6)
    const pucker = Math.max(0, 0.45 - width) * 0.11
    hole.uMouth.value.set(half, top + 0.006, drop + 0.006, corner)
    hole.uJaw.value = drop * 0.8
    for (const [mesh, up] of [[topLip, true], [lowLip, false]] as const) {
      const at = mesh.geometry.attributes.position as THREE.BufferAttribute
      for (let i = 0; i <= LIP_U; i++) {
        const t = -1 + (2 * i) / LIP_U
        const x = t * half * 1.05
        const round = Math.max(0, 1 - t * t)
        const gap = round ** 0.62
        const inner = corner * t * t + (up ? top : -drop) * gap
        // O arco de cupido em cima; em baixo o lábio é mais cheio.
        const full = up
          ? 0.05 * round ** 0.75 - 0.014 * Math.exp(-((t / 0.13) ** 2)) + 0.008 * Math.exp(-(((Math.abs(t) - 0.3) / 0.18) ** 2))
          : 0.062 * round ** 0.62
        for (let j = 0; j <= LIP_V; j++) {
          const v = j / LIP_V
          // Começa um pouco para dentro da boca, sai, e volta à pele.
          const y = inner + (up ? 1 : -1) * full * (v * 1.08 - 0.08)
          const rise = Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.14)) ** 0.8 * (up ? 0.032 : 0.044) * round ** 0.6
          const rest = up ? y : y + drop * gap
          at.setXYZ(i * (LIP_V + 1) + j, x, MOUTH_Y + y, skinAt(x, rest) - 0.006 + rise + pucker * round - (v === 0 ? 0.03 : 0))
        }
      }
      at.needsUpdate = true
      mesh.geometry.computeVertexNormals()
    }
    lower.position.set(0, MOUTH_Y - 0.03 - drop * 0.8, mouthZ - 0.33)
    tongue.position.set(0, MOUTH_Y - 0.045 - drop * 0.66, mouthZ - 0.21)
  }

  // ---- Os olhos.
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf7f3ee, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 })
  const irisMap = irisTexture()
  const irisSkin = new THREE.MeshPhysicalMaterial({ map: irisMap, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03 })
  const ink = new THREE.MeshStandardMaterial({ color: 0x1d120d, roughness: 0.6 })
  const glint = new THREE.MeshBasicMaterial({ color: 0xffffff })
  const lidSkin = skin({ color: 0xe9ae8d, side: THREE.DoubleSide })
  const cap = new THREE.SphereGeometry(EYE.r * 1.012, 40, 16, 0, Math.PI * 2, 0, 0.6)
  {
    const at = cap.attributes.position
    const uv = cap.attributes.uv
    const edge = EYE.r * 1.012 * Math.sin(0.6)
    for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getX(i) / edge / 2, 0.5 - at.getZ(i) / edge / 2)
    cap.rotateX(Math.PI / 2)
  }
  const eyes = [-1, 1].map((s) => {
    const socket = new THREE.Group()
    socket.position.set(s * EYE.x, EYE.y, surface(EYE.x, EYE.y) - EYE.r * 0.6)
    socket.rotation.set(0, s * 0.16, s * 0.1)
    head.add(socket)
    const ball = new THREE.Group()
    socket.add(ball)
    add(ball, new THREE.SphereGeometry(EYE.r, 48, 32), white).castShadow = false
    add(ball, cap, irisSkin).castShadow = false
    const shine = add(socket, new THREE.SphereGeometry(0.021, 16, 12), glint, false)
    shine.position.set(-0.05, 0.06, EYE.r * 0.95)
    // As pálpebras são meias esferas que rodam à volta do olho.
    const lidR = EYE.r * 1.075
    const upperLid = new THREE.Group()
    socket.add(upperLid)
    add(upperLid, new THREE.SphereGeometry(lidR, 48, 24, 0, Math.PI, 0, Math.PI / 2), lidSkin)
    const lash = Array.from({ length: 25 }, (_, i) => {
      const a = lerp(0.12, Math.PI - 0.12, i / 24)
      return new THREE.Vector3(Math.cos(a) * lidR * 1.01, 0, Math.sin(a) * lidR * 1.02)
    })
    // Do lado de fora a linha das pestanas levanta.
    const wing = s > 0 ? 0 : 24
    lash[wing].add(new THREE.Vector3(s * 0.045, 0.035, 0.0))
    add(upperLid, lock(lash, 0.011, 0.014, (t) => 0.35 + 0.9 * Math.sin(Math.PI * t) ** 0.5 + 0.35 * (s > 0 ? 1 - t : t), new THREE.Vector3(0, -1, 0)), ink, false)
    const lowerLid = add(socket, new THREE.SphereGeometry(lidR, 48, 16, 0, Math.PI, Math.PI / 2, Math.PI / 2), lidSkin)
    lowerLid.rotation.x = 0.62
    return { ball, upperLid, lowerLid }
  })

  // ---- As sobrancelhas.
  const hairSkin = new THREE.MeshPhysicalMaterial({ color: HAIR, roughness: 0.55, specularIntensity: 0.55, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new THREE.Color(0x9a5530) })
  const browSkin = new THREE.MeshStandardMaterial({ color: 0x5b3825, roughness: 0.8 })
  const brows = [-1, 1].map((s) => {
    const points = [[0.15, 0.375], [0.24, 0.405], [0.35, 0.418], [0.46, 0.4], [0.55, 0.355]].map(([x, y]) => new THREE.Vector3(s * x, y, surface(x, y) + 0.03))
    return add(head, lock(points, 0.024, 0.018, (t) => 0.3 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 0.88 + 0.12)), new THREE.Vector3(0, 0, -1)), browSkin, false)
  })

  // ---- O cabelo: uma base e, por cima, madeixas que saem da risca e caem para os lados.
  const middle = new THREE.Vector3(0, 0.05, -0.08)
  const shell = new THREE.Vector3(0.96, 1.13, 1.0)
  const around = (azimuth: number, height: number, out = 1) => {
    const flat = Math.sqrt(Math.max(0, 1 - height * height))
    return new THREE.Vector3(Math.sin(azimuth) * flat, height, Math.cos(azimuth) * flat).multiply(shell).multiplyScalar(out).add(middle)
  }
  const base = new THREE.SphereGeometry(1, 64, 48)
  {
    const at = base.attributes.position
    const p = new THREE.Vector3()
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i)
      // À frente a base recua para trás da testa.
      const back = smoothstep(p.z, 0.05, 0.55) * smoothstep(0.93 - p.y, 0, 0.35)
      p.multiply(shell).multiplyScalar(0.97 - 0.22 * back).add(middle)
      if (p.y < -0.2) p.y = -0.2 + (p.y + 0.2) * 1.05
      at.setXYZ(i, p.x, p.y, p.z)
    }
    base.computeVertexNormals()
  }
  add(head, base, hairSkin)
  const random = dice(42)
  const LOCKS = 30
  const PART = 0.16
  for (const s of [-1, 1])
    for (let layer = 0; layer < 2; layer++)
      for (let i = 0; i < LOCKS; i++) {
        const u = i / (LOCKS - 1)
        const azimuth = s * (lerp(0.98, Math.PI, u) + (random() - 0.5) * 0.06)
        const from = around(u < 0.5 ? 0 : Math.PI, 1, 1)
        // A risca vai da testa à nuca, um pouco para o lado.
        const z = lerp(0.62, -0.5, u)
        from.set(PART - s * 0.012, 0, z)
        from.y = middle.y + shell.y * Math.sqrt(Math.max(0, 1 - (from.x / shell.x) ** 2 - ((z - middle.z) / shell.z) ** 2)) * 1.0
        const out = 1.02 + layer * 0.03 + random() * 0.025
        const side = around(azimuth, 0.12, out)
        const over = [0.25, 0.5, 0.75].map((k) => {
          const p = from.clone().lerp(side, k).sub(middle)
          return p.multiplyScalar(out / p.clone().divide(shell).length()).add(middle)
        })
        const low = around(azimuth, 0.12, out + 0.03)
        const length = lerp(1.05, 1.2, u) + random() * 0.05
        const fall = low.clone().setY(-0.45)
        fall.x *= 1.06
        const tip = low.clone().setY(middle.y - length)
        tip.x *= 0.8
        tip.z = tip.z * 0.9 + 0.05
        const width = (0.085 + random() * 0.035) * (layer ? 0.8 : 1)
        add(head, lock([from, ...over, side, fall, tip], width, 0.034, (t) => Math.min(1, 0.45 + t * 2.4) * (t > 0.86 ? Math.sqrt(Math.max(0.0004, 1 - ((t - 0.86) / 0.14) ** 2)) : 1), middle, 44), hairSkin)
      }

  // ---- O gancho, com a flor do logótipo.
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xc8d28a, metalness: 0.55, roughness: 0.28, clearcoat: 0.5 })
  const clip = new THREE.Group()
  for (const turn of [0, Math.PI]) {
    const petals = Array.from({ length: 72 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2
      const r = 0.1 + 0.03 * Math.cos(6 * a + turn)
      return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.006 * Math.sin(6 * a + turn))
    })
    add(clip, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(petals, true), 144, 0.0095, 8, true), gold)
  }
  clip.position.copy(around(0.8, 0.52, 1.14))
  clip.lookAt(clip.position.clone().multiplyScalar(2))
  head.add(clip)

  // ---- O pescoço e os ombros.
  const neck = [[0.4, 0.2], [0.33, 0], [0.31, -0.18], [0.33, -0.36], [0.37, -0.6]].map(([r, y]) => new THREE.Vector2(r, y))
  const throat = add(body, new THREE.LatheGeometry(new THREE.SplineCurve(neck).getPoints(40), 64), skin({ side: THREE.DoubleSide }))
  throat.position.set(0, -0.86, -0.14)
  throat.scale.z = 0.92
  const cloth = new THREE.MeshPhysicalMaterial({ color: 0x66712f, side: THREE.DoubleSide, roughness: 0.85, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xc8d28a) })
  const shirt = [[0.37, 0.02], [0.385, 0.06], [0.42, 0.07], [0.46, 0.03], [0.75, -0.08], [1.1, -0.24], [1.28, -0.6], [1.3, -1.2]].map(([r, y]) => new THREE.Vector2(r, y))
  const chest = add(body, new THREE.LatheGeometry(new THREE.SplineCurve(shirt).getPoints(60), 80), cloth)
  chest.position.set(0, -1.36, -0.14)
  {
    // Redonda no pescoço, mais larga do que funda nos ombros.
    const at = chest.geometry.attributes.position
    for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) * lerp(0.96, 0.58, smoothstep(Math.hypot(at.getX(i), at.getZ(i)), 0.42, 1.2)))
    chest.geometry.computeVertexNormals()
  }

  // ---- O movimento. Cada valor aproxima-se do que o estado pede, para nada saltar.
  const now = { yaw: 0, pitch: 0, roll: 0, brow: 0, skew: 0, lid: 0, smile: 0.5, eyeX: 0, eyeY: 0 }
  let detail = Math.min(2, window.devicePixelRatio)
  const size = { width: 0, height: 0 }
  let last = 0
  let blinkAt = 2
  let talk = 0
  shapeMouth(REST, 0.6)

  return {
    render(seconds, mouth, mood, look, calm) {
      const elapsed = Math.min(0.1, Math.max(0, seconds - last))
      last = seconds
      const ease = (k: keyof typeof now, to: number, rate = 5) => (now[k] += (to - now[k]) * (1 - Math.exp(-elapsed * rate)))
      const sway = calm ? 0 : 1
      talk += (mouth.open - talk) * (1 - Math.exp(-elapsed * 6))
      const thinking = mood === 'thinking'
      const listening = mood === 'listening'
      ease('yaw', (thinking ? 0.2 : look.x * 0.22) + sway * 0.045 * Math.sin(seconds * 0.55), 3)
      ease('pitch', (thinking ? -0.1 : look.y * 0.12) + sway * (0.02 * Math.sin(seconds * 0.8) + talk * 0.07 * Math.sin(seconds * 3.1)), 4)
      ease('roll', (listening ? -0.11 : thinking ? 0.05 : 0) + sway * 0.018 * Math.sin(seconds * 0.43), 3)
      ease('brow', listening ? 0.035 : thinking ? 0.02 : talk * 0.05)
      ease('skew', thinking ? 1 : 0)
      ease('smile', thinking ? 0.1 : listening ? 0.8 : 0.6)
      ease('eyeX', thinking ? 0.24 : look.x * 0.3, 12)
      ease('eyeY', thinking ? -0.22 : look.y * 0.2, 12)
      ease('lid', listening ? -0.12 : 0)
      head.rotation.set(now.pitch, now.yaw, now.roll)
      body.rotation.y = now.yaw * 0.25
      body.position.y = calm ? 0 : Math.sin(seconds * 1.3) * 0.008

      if (seconds > blinkAt + 0.2) blinkAt = seconds + 2 + Math.random() * 3.5
      const shut = Math.max(0, Math.sin(Math.PI * clamp((seconds - blinkAt) / 0.18, 0, 1)))
      for (const eye of eyes) {
        eye.ball.rotation.set(now.eyeY, now.eyeX, 0)
        // 0 deixa a pálpebra a meio do olho: aberta sobe, fechada vem ao encontro da de baixo.
        eye.upperLid.rotation.x = lerp(-0.5 + now.lid + now.eyeY * 0.35, 0.56, shut)
      }
      brows.forEach((brow, i) => (brow.position.y = now.brow + (i ? 0.045 : -0.012) * now.skew))
      shapeMouth(mouth, now.smile)
      renderer.render(scene, camera)
    },
    resize(width, height) {
      if (!width || !height) return
      Object.assign(size, { width, height })
      renderer.setPixelRatio(detail)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.position.set(0, -0.02, 7.4)
      camera.lookAt(0, -0.2, 0)
      camera.updateProjectionMatrix()
    },
    lighter() {
      if (detail <= 0.5) return
      detail = Math.max(0.5, detail * 0.6)
      this.resize(size.width, size.height)
    },
    accent(color) {
      gold.color.set(color)
      cloth.color.set(color).multiplyScalar(0.45)
      cloth.sheenColor.set(color)
      rimLeft.color.set(color).lerp(new THREE.Color(0xffffff), 0.35)
      rimRight.color.copy(rimLeft.color)
    },
    dispose() {
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      })
      irisMap.dispose()
      environment.dispose()
      renderer.dispose()
    },
  }
}
