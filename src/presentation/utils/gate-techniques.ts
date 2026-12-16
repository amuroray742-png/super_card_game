import { isSignature, type GateStyle, type GateTechnique } from '../../core/config/art.ts'
import { signatureFlight, signatureImpact } from './gate-signatures.ts'
import type { BattleLogKind } from '../../core/model/types.ts'
import { TAU, clamp, glow, ring } from './gate-effects.ts'
import { accents, petal, ray, sigil } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }

// 出手帧与飞行起点一致。近战由 leapPose 按腾空和接敌时刻选帧。
const RELEASE_MS = 138
export function techniquePose(
  key: GateTechnique | GateStyle,
  t: number,
  at: number,
  contact: number,
  end: number,
) {
  if (t < at + (contact - at) * 0.26) return 0
  // 木鸟仍在掌上的帧只用于亮相。离手后切到空手，飞行轨迹接管同一只木鸟。
  if (key === 'woodbird') {
    if (t < contact - RELEASE_MS - 56) return 1
    return t < contact - RELEASE_MS ? 2 : 3
  }
  if (t < contact - RELEASE_MS) return 1
  return t < contact + (end - contact) * 0.39 ? 2 : 3
}

/** 各帧的施法点按图集内的手部位置给出，随人物实际缩放、前移。 */
export function techniqueOrigin(key: GateTechnique, x: number, feet: number, size: number) {
  const [dx, dy] =
    key === 'woodbird'
      ? [0.24, 0.57]
      : key === 'falcon'
        ? [0.23, 0.65]
        : key === 'trigram'
          ? [0.33, 0.79]
          : [0.17, 0.59]
  return { x: x + dx * size, y: feet - dy * size }
}

function wings(c: Pen, mechanical: boolean, span: number, flap: number, light: string) {
  for (const side of [-1, 1]) {
    c.save()
    c.scale(1, side)
    c.rotate(flap)
    if (mechanical) {
      ray(c, 0, 0, span * 0.3, span * 0.56, 4, '#ac5120')
      c.translate(span * 0.3, span * 0.56)
      ring(c, 0, 0, 3.2, 3.2, '#ffed9b', 2.3)
      c.rotate(flap * 0.63)
    }
    for (let j = 0; j < 5; j++) {
      const d = span * (1 - j * 0.11)
      const x = -span * (mechanical ? 0.59 : 0.44) - j * 2
      ray(c, -j * 3, 0, x, d, 4, mechanical ? '#c36e2a' : light)
      ray(c, -j * 3, 0, x, d, 1.45, '#fff8c1')
    }
    c.restore()
  }
}

/** 只在本次日志落点前绘制飞行物。弧线位置和转向均由同一条抛物线求得。 */
export function techniqueFlight(
  c: Pen,
  key: GateTechnique,
  from: Point,
  to: Point,
  remaining: number,
  kind: BattleLogKind,
) {
  if (remaining <= 0 || remaining > RELEASE_MS || key === 'dragon' || key === 'roar') return
  const p = 1 - remaining / RELEASE_MS
  if (isSignature(key)) return signatureFlight(c, key, from, to, p, kind)
  const [light] = accents[key]
  const dx = to.x - from.x,
    dy = to.y - from.y
  const rise = key === 'woodbird' ? 48 : key === 'falcon' ? 25 : 14
  const x = (u: number) => from.x + dx * u
  const y = (u: number) => from.y + dy * u - 4 * rise * u * (1 - u)
  c.save()
  c.globalAlpha *= clamp(p * 7)
  const strings = key === 'lute'
  for (let i = -1; i <= 1; i++) {
    c.strokeStyle = i === 0 ? '#fffbd6' : light
    c.lineWidth = i === 0 ? 2.4 : 1.2
    c.beginPath()
    for (let j = 0; j <= 14; j++) {
      const u = p * (j / 14)
      c.lineTo(x(u), y(u) + i * (strings ? 14 : 6) * Math.sin(Math.PI * u))
    }
    c.stroke()
  }
  c.translate(x(p), y(p))
  c.rotate(Math.atan2(dy - 4 * rise * (1 - 2 * p), dx))
  glow(c, 0, 0, 26, light, 0.88)
  if (strings || key === 'trigram') {
    c.rotate(p * 3)
    petal(c, strings ? 13 : 22, 6, light)
  } else {
    const mechanical = key === 'woodbird'
    wings(
      c,
      mechanical,
      mechanical ? 22 : 31,
      mechanical ? 0.46 * Math.sin(p * TAU * 1.5) : 0.4 - p * 0.42,
      light,
    )
    ray(c, -20, 0, mechanical ? 14 : 32, 0, mechanical ? 6 : 3, light)
    if (mechanical) sigil(c, key, 6, p * 6)
    else ray(c, 5, 0, 35, 0, 1.5, '#ffffff')
  }
  c.restore()
}

function dragon(c: Pen, r: number, p: number, light: string) {
  c.rotate(-0.89)
  for (let j = 0; j < 2; j++) {
    c.beginPath()
    for (let i = -24; i <= 24; i++) {
      const u = i / 24
      c.lineTo(u * r * 1.7, r * (1 - u * u) * 0.37 * Math.sin(6 * u - p * 7 + j * Math.PI))
    }
    c.strokeStyle = j ? '#f2fbff' : light
    c.lineWidth = j ? 2 : 5
    c.stroke()
  }
  ray(c, -r * 1.8, 0, r * 1.9, 0, 5, light)
  ray(c, -r * 1.8, 0, r * 1.9, 0, 2, '#ffffff')
  for (const i of [-1, 0, 1]) ring(c, (i + p - 0.4) * r * 0.68, 0, r * 0.19, r * 0.67, light, 2)
}

function roar(c: Pen, r: number, p: number, light: string) {
  for (let j = 0; j < 3; j++) {
    const wave = r * (0.75 + p * 1.17 - j * 0.19)
    ring(c, 0, r * 0.46, wave, wave * 0.28, j === 1 ? '#fff3ac' : light, 3 - j)
  }
  c.globalCompositeOperation = 'source-over'
  for (let i = -4; i <= 4; i++) {
    const x = i * r * 0.29
    const y = r * (0.37 - (i % 2 ? 1 : 1.58) * Math.sin((0.12 + p * 0.88) * Math.PI))
    ray(c, x, r * 0.58, x * 1.42, y, r * 0.15, '#461629d6')
    ray(c, x - 2, r * 0.58, x * 1.42, y, r * 0.07, light)
    ray(c, x, r * 0.58, x * 1.42, y, 1, '#ffe49c')
  }
}

export function techniqueImpact(
  c: Pen,
  key: GateTechnique,
  kind: BattleLogKind,
  x: number,
  y: number,
  radius: number,
  age: number,
  fast: boolean,
) {
  const duration = fast ? 220 : key === 'lute' ? 515 : 420
  if (age < 0 || age >= duration) return
  const p = age / duration
  const [light] = accents[key]
  const r = radius * (0.72 + 0.34 * Math.sin(Math.PI * p))
  c.save()
  c.translate(x, y)
  c.globalAlpha *= 1 - p * p
  c.globalCompositeOperation = 'lighter'
  glow(c, 0, 0, r * 1.5, light, 0.5 * (1 - p))
  if (fast) {
    ring(c, 0, 0, r, r * 0.66, light, 2)
  } else if (isSignature(key)) {
    signatureImpact(c, key, kind, r, p)
  } else if (key === 'dragon') {
    if (kind === 'shield') {
      for (let i = 0; i < 3; i++) {
        c.rotate(Math.PI / 3)
        ring(c, 0, 0, r * 1.24, r * (0.5 + p * 0.39), light, 2)
      }
    } else dragon(c, r, p, light)
  } else if (key === 'roar') {
    roar(c, r, p, light)
  } else if (key === 'falcon') {
    c.rotate(-Math.PI / 2)
    wings(c, false, r * 1.5, 0.72 - p, light)
    ray(c, -r * 1.8, 0, r * 1.58, 0, 6, '#fff3b3')
  } else if (key === 'woodbird') {
    sigil(c, key, r * 1.09, p * 2.3)
    sigil(c, key, r * 0.55, -p * 3.5)
    for (let i = 0; i < 12; i++) {
      c.rotate(TAU / 12)
      ray(c, r * (0.52 + p), 0, r * (1.5 + p), -6, 2.7, light)
    }
  } else if (key === 'trigram') {
    const seal = kind === 'control'
    c.scale(1, seal ? 1 : 0.58)
    sigil(c, key, r * (seal ? 1.28 - p * 0.47 : 1.42 + p * 0.25), seal ? -p * 0.6 : p * 1.6)
    if (seal)
      for (let j = 0; j < 4; j++) {
        c.rotate(Math.PI / 2)
        ray(c, 0, -r * 1.1, 0, -r * 0.57, 4, '#fff2be')
      }
  } else {
    const heal = kind === 'heal'
    const tint = heal ? '#8effc5' : light
    for (let j = 0; j < 3; j++) {
      const d = r * (0.65 + 0.58 * p + j * 0.15)
      ring(c, 0, r * (0.34 - j * 0.24 - p * 0.35), d, heal ? d * 0.21 : d * 0.7, tint, 1.8)
    }
    for (let i = 0; i < 9; i++) {
      const a = (i * TAU) / 9 + p * 1.8
      c.save()
      c.translate(r * Math.cos(a), r * (Math.sin(a) * 0.8 - p * 0.95))
      c.rotate(a + p * 4)
      petal(c, r * 0.33, r * 0.13, tint)
      c.restore()
    }
  }
  c.restore()
}
