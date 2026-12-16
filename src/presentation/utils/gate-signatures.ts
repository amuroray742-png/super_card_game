import type { GateSignature } from '../../core/config/art.ts'
import type { BattleLogKind } from '../../core/model/types.ts'
import { TAU, clamp, glow, ring } from './gate-effects.ts'
import { accents, petal, ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const ivory = '#fff3cb'

function star(c: Pen, x: number, y: number, r: number, color: string) {
  ray(c, x - r, y, x + r, y, r * 0.15, color)
  ray(c, x, y - r, x, y + r, r * 0.15, color)
  glow(c, x, y, r * 0.66, ivory, 0.95)
}

function wings(c: Pen, r: number, turn: number, light: string) {
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    c.rotate(turn)
    for (let i = 0; i < 6; i++) {
      c.rotate(-0.16)
      petal(c, r * (0.6 + i * 0.135), r * 0.1, light + 'ad', r * 0.024)
    }
    c.restore()
  }
}

/** 在真实命中前的同一窗口内绘制弹道。飞行路径的终点始终是本条事件的目标。 */
export function signatureFlight(
  c: Pen,
  key: GateSignature,
  from: Point,
  to: Point,
  p: number,
  kind: BattleLogKind,
) {
  const [tint] = accents[key]
  const light = kind === 'heal' ? '#87ffd2' : tint
  const attack = kind === 'damage'
  const raining = attack && (key === 'salvo' || key === 'volley' || key === 'fleet')
  const lift = raining ? 102 : key === 'glider' ? 59 : key === 'rush' || key === 'scope' ? 0 : 28
  const fan = raining || key === 'fire'
  const dx = to.x - from.x,
    dy = to.y - from.y
  c.save()
  c.globalAlpha *= clamp(p * 7)
  for (const i of fan ? [-1, 1, 0] : [0]) {
    const x = (u: number) => from.x + dx * u + Math.sin(Math.PI * u) * i * 47
    const y = (u: number) => from.y + dy * u - 4 * (lift + i * 14) * u * (1 - u)
    c.save()
    if (key === 'route' || key === 'cipher') c.setLineDash([5, 4])
    c.beginPath()
    for (let j = 0; j <= 12; j++) {
      const u = p * (0.25 + (0.75 * j) / 12)
      c.lineTo(x(u), y(u))
    }
    c.strokeStyle = light + 'bb'
    c.lineWidth = key === 'fire' || key === 'flood' ? 5 : 2
    c.stroke()
    c.translate(x(p), y(p))
    glow(c, 0, 0, 18, light, 0.8)
    if (key === 'glider') wings(c, 17, 0.6 * Math.sin(p * TAU), light)
    else if (key === 'orbit' || key === 'gravity' || key === 'radium') {
      c.rotate(p * 5)
      for (let j = 0; j < 3; j++) {
        c.rotate(TAU / 3)
        ring(c, 0, 0, 12, 4, light, 1.7)
      }
    } else if (attack) {
      c.rotate(Math.atan2(y(p) - y(p - 0.02), x(p) - x(p - 0.02)))
      ray(c, -(key === 'volley' ? 34 : 19), 0, 6, 0, key === 'salvo' ? 6 : 2.5, light)
      ray(c, -13, 0, 8, 0, 1.6, ivory)
    } else star(c, 0, 0, 11, light)
    c.restore()
  }
  c.restore()
}

function path(c: Pen, color: string, width: number, coords: number[], fill?: string) {
  c.beginPath()
  for (let i = 0; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1])
  if (fill) {
    c.closePath()
    c.fillStyle = fill
    c.fill()
  }
  c.lineWidth = width
  c.strokeStyle = color
  c.stroke()
}

/** 局部坐标的单位是命中半径。星轨、军阵、波浪和器物都按事件年龄重新计算。 */
export function signatureImpact(c: Pen, key: GateSignature, kind: BattleLogKind, radius: number, p: number) {
  const [light, shade] = accents[key]
  const k = 1 - (1 - p) ** 3
  const attack = kind === 'damage'
  c.save()
  c.scale(radius, radius)
  c.lineJoin = 'round'
  if (kind === 'shield') {
    path(c, ivory, 0.045, [-0.7, -0.66, 0, -0.88, 0.7, -0.66, 0.6, 0.32, 0, 0.9, -0.6, 0.32], light + '40')
  } else if (kind === 'heal') {
    for (const s of [-1, 1]) {
      const x = 0.67 * s,
        y = 0.36 - p
      ray(c, x - 0.22, y, x + 0.22, y, 0.075, '#84ffba')
      ray(c, x, y - 0.22, x, y + 0.22, 0.075, '#84ffba')
    }
  } else if (kind === 'buff') {
    for (let j = 0; j < 2; j++) {
      const y = 0.5 - p - j * 0.24
      path(c, light, 0.08, [-0.48, y, 0, y - 0.26, 0.48, y])
    }
    // 进攻大招的前置增益只显示上升纹，避免在队友脚下触发爆炸。
    if (key === 'salvo' || key === 'laurel') {
      c.restore()
      return
    }
  }
  switch (key) {
    case 'orbit':
      for (let i = 0; i < 3; i++) {
        const a = p * 5 + (i * TAU) / 3,
          r = 1.45 - i * 0.23 - k * 0.52
        ring(c, 0, 0, r, r, light, 0.032)
        star(c, Math.cos(a) * r, Math.sin(a) * r, 0.22, ivory)
      }
      ray(c, -1.5, 0, 1.5, 0, 0.032, ivory)
      break
    case 'manual':
      for (let i = -6; i <= 6; i++) {
        c.save()
        c.rotate(i * (attack ? 0.16 : 0.1) * (0.5 + k))
        c.translate(0, attack ? 0.83 - k : 0.48)
        ray(c, 0, 0, 0, -1.46, 0.098, light)
        ray(c, 0, -0.4, 0, -1.4, 0.024, ivory)
        c.restore()
      }
      break
    case 'solar':
      c.rotate(p * 0.5)
      ring(c, 0, 0, 0.65, 0.65, ivory, 0.056)
      for (let i = 0; i < 16; i++) {
        c.rotate(TAU / 16)
        ray(c, 0.49, 0, (i % 2 ? 0.97 : 1.44) * (0.8 + k * 0.25), 0, 0.074, light)
      }
      if (attack) ray(c, -1.48, 1.48, 1.48, -1.48, 0.12, ivory)
      break
    case 'salvo':
      for (let j = -1; j <= 1; j++) {
        const v = clamp(k - j * j * 0.16)
        ring(c, 0.58 * j, 0.3 - j * j * 0.25, 0.14 + 0.64 * v, 0.08 + 0.36 * v, light, 0.08 * (1 - p))
        for (let i = -2; i <= 2; i++)
          ray(
            c,
            0.58 * j,
            0.3,
            0.58 * j + i * v * 0.36,
            -v * (1.25 - 0.21 * Math.abs(i)),
            0.076,
            i % 2 ? light : ivory,
          )
      }
      break
    case 'laurel':
      for (const side of [-1, 1]) {
        c.save()
        c.scale(side, 1)
        c.rotate(-k * 0.28)
        for (let j = 0; j < 8; j++) {
          c.rotate(-0.31)
          c.save()
          c.translate(0, 0.97)
          c.rotate(j % 2 ? 0.35 : -0.65)
          petal(c, 0.47, 0.15, light, 0.017)
          c.restore()
        }
        c.restore()
      }
      star(c, 0, -0.88, 0.44, ivory)
      break
    case 'pincer':
      for (const side of [-1, 1]) {
        c.save()
        c.scale(side, 1)
        c.translate(1.05 - k, 0)
        path(c, light, 0.045, [0.82, -1.1, -0.12, 0, 0.82, 1.1, 0.46, 0], light + '70')
        ray(c, 1.48, 0, -0.43, 0, 0.08, ivory)
        c.restore()
      }
      break
    case 'fulcrum':
      path(c, light, 0.06, [-0.46, 0.64, 0, -0.16, 0.46, 0.64], light + '40')
      c.rotate((attack ? 1 : -1) * (k - 0.3))
      ray(c, -1.4, 0, 1.4, 0, 0.11, ivory)
      ring(c, 1.15, 0, 0.31, 0.31, light, 0.09)
      break
    case 'banner':
      c.translate(-0.39, 0.34 - k * 0.44)
      ray(c, 0, 0.86, 0, -1.56, 0.061, light)
      for (let i = 0; i < 14; i++) {
        c.fillStyle = i % 4 === 0 ? light : ivory + 'b5'
        c.fillRect(i * 0.087, -1.19 + 0.1 * Math.sin(i * 0.44 - p * 6), 0.09, 0.61)
      }
      star(c, 0, -1.3, 0.32, light)
      break
    case 'lamp':
      c.translate(Math.sin(p * 6) * 0.14, -k * 0.7)
      ring(c, 0, -0.43, 0.19, 0.23, light, 0.05)
      path(c, light, 0.047, [-0.32, -0.36, 0.32, -0.36, 0.23, 0.35, -0.23, 0.35], light + '55')
      star(c, 0, 0, 0.6, ivory)
      for (let i = 1; i <= 3; i++) ring(c, 0, 0, (0.26 + p) * i, (0.26 + p) * i, light + 'a0', 0.026)
      break
    case 'cipher':
      for (let i = 0; i < 4; i++) {
        c.rotate(TAU / 4)
        path(c, light, 0.036, [0.07, 0.1, 0.45, 0.1, 0.45, 0.54, 1.1, 0.54])
        c.fillStyle = ivory
        c.fillRect(0.45 + 0.61 * p, 0.48, 0.12, 0.12)
        c.fillRect(0.72, -0.09, 0.11, 0.18)
      }
      break
    case 'volley':
      c.rotate(0.43)
      for (let i = -2; i <= 2; i++) {
        const x = i * 0.36,
          y = 0.64 * k - i * i * 0.09
        ray(c, x, -1.68, x, y, 0.042, light)
        path(c, ivory, 0.044, [x - 0.11, y - 0.27, x, y, x + 0.11, y - 0.27])
      }
      break
    case 'flood':
      for (let j = 0; j < 4; j++) {
        c.beginPath()
        for (let i = -16; i <= 16; i++) {
          const x = i / 13
          c.lineTo(x, 0.6 - j * 0.22 - 0.42 * k + 0.19 * Math.sin(4 * x + j - p * 8))
        }
        c.lineWidth = j % 2 ? 0.05 : 0.098
        c.strokeStyle = j % 2 ? ivory : light
        c.stroke()
      }
      break
    case 'route':
      for (let j = 0; j <= 7; j++) {
        const x = j * 0.31 - 1.1,
          y = Math.sin(j * 1.35) * 0.31 - k * 0.37
        if (j) ray(c, x - 0.31, Math.sin((j - 1) * 1.35) * 0.31 - k * 0.37, x, y, 0.03, light)
        star(c, x, y, 0.16 + 0.19 * Math.max(0, 1 - Math.abs(j - 7 * p)), ivory)
      }
      break
    case 'fleet':
      if (attack) c.rotate(-0.7)
      ring(c, 0, 0, 0.95, 0.95, light, 0.052)
      c.rotate(0.71 * k)
      for (let i = 0; i < 8; i++) {
        c.rotate(TAU / 8)
        ray(c, 0, 0, i % 2 ? 1.24 : 0.67, 0, 0.113, i % 2 ? light : ivory)
      }
      break
    case 'scope':
      c.rotate(-0.44)
      for (let i = 0; i < 4; i++) {
        c.rotate(TAU / 4)
        ray(c, 1.49, 0, 0.38, 0, 0.036, ivory)
      }
      ring(c, 0, 0, 1.23 - 0.7 * k, 1.23 - 0.7 * k, light, 0.054)
      star(c, 0, 0, 0.63, light)
      break
    case 'glider':
      wings(c, 1.28, 0.91 - k, light)
      ring(c, 0, 0, 0.39, 0.39, ivory, 0.05)
      break
    case 'guard':
      for (let j = 0; j < 3; j++) {
        const y = 0.43 - j * 0.32 - 0.38 * k
        path(c, light, 0.064, [-1, y, 0, y - 0.65, 1, y])
        for (const side of [-1, 1]) ray(c, side * 0.8, y + 0.21, side * 0.6, y - 0.53, 0.082, ivory)
      }
      break
    case 'fire':
      for (let i = -5; i <= 5; i++) {
        c.save()
        c.translate(i * 0.19, 0.54)
        c.rotate(-Math.PI / 2 + i * 0.064 + Math.sin(p * 8 + i) * 0.18)
        const h = 0.87 + 0.55 * Math.cos(i * 0.51) + 0.38 * Math.sin(i * 3 + p * 7)
        petal(c, h, 0.24, light + 'ca', 0.022)
        petal(c, h * 0.67, 0.13, '#ffce43', 0.012)
        c.restore()
      }
      break
    case 'gravity':
      c.rotate(-0.37)
      c.globalCompositeOperation = 'source-over'
      c.fillStyle = shade + 'ec'
      c.beginPath()
      c.arc(0, 0, 0.52 - 0.23 * k, 0, TAU)
      c.fill()
      c.globalCompositeOperation = 'lighter'
      for (let j = 0; j < 3; j++) {
        const r = 1.66 - k + j * 0.14
        ring(c, 0, 0, r, r * 0.24, light, 0.042)
        star(c, r * Math.cos(p * 7 + j * 2), r * 0.24 * Math.sin(p * 7 + j * 2), 0.19, ivory)
      }
      break
    case 'radium':
      for (let i = 0; i < 14; i++) {
        const x = Math.sin(i * 7.1 + p) * 0.91,
          y = 0.88 - ((i / 14 + p) % 1) * 2.24
        ring(c, x, y, 0.054 + (i % 3) * 0.047, 0.054 + (i % 3) * 0.047, light, 0.037)
        glow(c, x, y, 0.28, light, 0.8)
      }
      break
    case 'decoy':
      for (let i = -2; i <= 2; i++) {
        c.save()
        c.translate(i * 0.45, 0.31 * Math.sin(i * 3 + p * 4))
        c.globalAlpha *= clamp(2.6 - Math.abs(i) - p * 1.5)
        ring(c, 0, 0, 0.24, 0.105, light, 0.04)
        ray(c, 0, 0, 0.16, -0.77, 0.116, light)
        c.restore()
      }
      break
    case 'rush':
      c.rotate(-0.8)
      for (const s of [-1, 1]) {
        const y = s * (0.48 - k * 0.33)
        ray(c, -1.7, y, 1.65, y - s * 0.34, 0.111, light)
        ray(c, -1.56, y, 1.8, y - s * 0.34, 0.05, ivory)
      }
      break
    case 'senate':
      c.translate(0, 0.48 - k * 0.63)
      path(c, light, 0.055, [-0.97, -0.46, 0, -0.99, 0.97, -0.46], light + '70')
      for (const i of [-3, -1, 1, 3]) {
        c.fillStyle = ivory + 'cf'
        c.fillRect(i * 0.24 - 0.063, -0.38, 0.126, 1.05)
      }
      ray(c, -1, 0.74, 1, 0.74, 0.09, light)
      break
    case 'logic':
      c.rotate(p * 1.7)
      for (let j = 0; j < 3; j++) {
        c.rotate(TAU / 3)
        path(c, j ? light : ivory, 0.041, [0, -1, 0.85, 0.52, -0.85, 0.52], light + '12')
        c.rotate(0.27)
      }
      break
    case 'pulse':
      ring(c, 0, 0, 0.56 + k * 0.64, 0.56 + k * 0.64, light, 0.044)
      path(c, light, 0.073, [-1.44, 0, -0.51, 0, -0.31, -0.25, -0.11, 0.48, 0.12, -0.78, 0.3, 0, 1.44, 0])
      star(c, -1.4 + 2.8 * p, 0, 0.26, ivory)
      break
    case 'rampart':
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.73,
          y = 0.81 + Math.abs(i) * 0.39 - 1.83 * k
        path(c, light, 0.049, [x - 0.8, 0.62, x, y, x + 0.8, 0.62], light + '47')
        ray(c, x, y, x - 0.32, y + 0.49, 0.075, ivory)
      }
      break
    case 'dialogue':
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++) {
          const r = 0.34 + p * 0.67 + i * 0.21
          ring(c, s * (1 - k * 0.68), 0, r * 0.66, r, i === 1 ? ivory : light, 0.036)
        }
      break
    default: {
      const exhaustive: never = key
      throw new Error('未登记的终结技 ' + exhaustive)
    }
  }
  c.restore()
}
