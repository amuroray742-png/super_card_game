import type { GateLandscape, GateStyle } from '../../core/config/art.ts'
import { TAU, clamp, glow, ring } from './gate-effects.ts'
import { petal, ray } from './gate-ultimate.ts'
import { bolt } from './gate-boss-effects.ts'
import { unravel } from './gate-dream-abyss.ts'
import { meteorShower, starBolt, scatterStars } from './gate-starfall.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const sand = '#ffd065'
const foam = '#65ffec'

/** 远处细、近处粗。水面高光原地明灭，风沙随地面起伏横穿战场。 */
export function chapterWeather(
  c: Pen,
  setting: Exclude<GateLandscape, 'gate'>,
  w: number,
  h: number,
  t: number,
  fast: boolean,
) {
  if (setting === 'starfall') return meteorShower(c, w, h, t, fast)
  const dunes = setting === 'dunes'
  c.save()
  if (setting === 'reverie' || setting === 'chasm') {
    const dream = setting === 'reverie'
    for (let i = 0; i < (fast ? 14 : 38); i++) {
      const d = i % 3
      const u = (i * 0.369 + t * (0.000049 + d * 0.000026)) % 1
      const x = w * ((i * 0.618 + u * (dream ? 0.38 : 0.03)) % 1) + Math.sin(i + u * 10) * 12
      const y = h * (dream ? u : 1 - u)
      c.globalAlpha = Math.sin(Math.PI * u) * (0.34 + 0.16 * d)
      if (dream && d > 0) {
        c.save()
        c.translate(x, y)
        c.rotate(i + u * 6)
        petal(c, 4 + 2 * d, 1.8 + d * Math.cos(u * 9), i % 2 ? '#ff9ed9' : '#ffe6b6')
        c.restore()
      } else {
        c.fillStyle = dream ? '#ffeab3' : '#78faff'
        c.fillRect(x, y, d + 1, d + 2)
        if (!fast && d === 2) glow(c, x, y, 8, '#41bfff', 0.8)
      }
    }
    c.restore()
    return
  }
  if (setting === 'foundry' || setting === 'snowfield') {
    const hot = setting === 'foundry'
    for (let i = 0; i < (fast ? 18 : 58); i++) {
      const layer = i % 3
      const v = (i * 0.387 + t * (0.000095 + layer * 0.000042)) % 1
      const wind = hot ? Math.sin(i + v * 9) * 0.05 : v * 0.48 + Math.sin(t * 0.0018 + layer) * 0.032
      const x = Math.round(((1 + i * 0.618 + wind) % 1) * w)
      const y = Math.round(h * (hot ? (0.5 + (i % 5) * 0.12) * (1 - v) : v))
      c.globalAlpha = Math.sin(v * Math.PI) * (0.37 + layer * 0.2)
      if (hot) {
        if (!fast && layer === 2) glow(c, x, y, 6, '#ff4809', 0.8)
        c.fillStyle = layer === 1 ? '#ff672c' : '#ffda72'
        c.fillRect(x, y, 1 + layer, 3 + layer)
      } else {
        c.fillStyle = '#f0ffff'
        c.fillRect(x, y, layer + 1, layer + 1)
        if (layer === 2) ray(c, x, y, x - 5, y - 7, 0.9, '#d3ecff')
      }
    }
    c.restore()
    return
  }
  if (setting === 'ravine' || setting === 'grove') {
    const storm = setting === 'ravine'
    for (let i = 0; i < (fast ? 18 : 43); i++) {
      const v = (i * 0.597 + t * (storm ? 0.00046 : 0.000053) * (1 + (i % 3) * 0.4)) % 1
      const x = ((i * 0.618) % 1) * w + (storm ? (0.5 - v) * w * 0.25 : Math.sin(v * 8 + i) * 21)
      const y = v * h
      c.globalAlpha = (0.3 + 0.25 * Math.sin(i * 21 + t * 0.003)) * Math.sin(v * Math.PI)
      if (storm) ray(c, x, y, x - 3, y + 6 + (i % 12), 0.8, '#bbddff')
      else if (i % 5 === 0) {
        c.save()
        c.translate(x, y)
        c.rotate(i + v * 9)
        petal(c, 7 + (i % 6), 3, i % 2 ? '#ffaf52' : '#c4f27b')
        c.restore()
      } else {
        glow(c, x, y, 7, '#c6ff7e', 0.74)
        c.fillStyle = '#fffcb2'
        c.fillRect(x, y, 2, 2)
      }
    }
    c.restore()
    return
  }
  for (let i = 0; i < (fast ? 28 : 65); i++) {
    const depth = (i * 0.397) % 1
    const phase = t * 0.002 + i * 31
    const x = ((i * 0.618 + t * (dunes ? 0.00012 : 0.000008) * (1 + depth)) % 1) * w
    const y = (dunes ? 0.17 + depth * 0.77 : 0.36 + depth * 0.53) * h + Math.sin(phase) * 4
    const light = 0.5 + 0.5 * Math.cos(phase)
    c.globalAlpha = 0.18 + light * 0.54
    c.fillStyle = dunes ? '#ffe499' : '#cbfff6'
    c.fillRect(x, y, 1 + light * (dunes ? 3 : 10) * depth, 1 + depth)
    if (!dunes && light > 0.9) c.fillRect(x + 2, y - 2, 1, 5)
    if (dunes && i % 7 === 0) {
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x - 30, y - 6, x - w * 0.2, y + 7)
      c.strokeStyle = '#ffebad80'
      c.lineWidth = 1 + depth
      c.stroke()
    }
  }
  c.restore()
}

/** 每道沙刃或浪头只驶向本次行动实际命中的目标。 */
export function chapterAttack(
  c: Pen,
  setting: Exclude<GateLandscape, 'gate'>,
  style: GateStyle,
  from: Point,
  to: Point,
  p: number,
) {
  if (setting === 'starfall') return starBolt(c, style, from, to, p)
  const dunes = setting === 'dunes'
  const stone = style === 'quake'
  const jelly = style === 'ink'
  const tint = dunes ? sand : jelly ? '#e7a1ff' : foam
  if (setting === 'reverie' || setting === 'chasm') {
    const dream = setting === 'reverie'
    const r = dream ? 9 : 12
    const color = dream ? (jelly ? '#ecc6ff' : '#ff95e4') : stone ? '#5bcbff' : '#65ffe4'
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    c.save()
    c.translate(from.x, from.y)
    c.rotate(Math.atan2(to.y - from.y, to.x - from.x))
    for (let i = 0; i < 9; i++) {
      const u = p - i * 0.028
      if (u < 0) break
      const x = length * u
      const y = dream ? Math.sin(u * TAU) * 15 : 0
      c.globalAlpha = 1 - i / 9
      if (dream && !jelly) {
        c.save()
        c.translate(x, y)
        c.rotate(u * 5)
        petal(c, 13, 5, i % 2 ? color : '#ffe795')
        c.restore()
      } else if (jelly || stone) {
        ray(c, x - r, y, x + r * 1.6, y, (jelly ? 7 : 4) * (1 - i / 9), i ? color : '#fff9ff')
      } else {
        ring(c, x, 0, r * 0.48, r + i, color, 2)
      }
    }
    c.globalAlpha = 1
    glow(c, length * p, dream ? Math.sin(p * TAU) * 15 : 0, 23, color, 0.9)
    c.restore()
    return
  }
  if (setting === 'foundry' || setting === 'snowfield') {
    const hot = setting === 'foundry'
    const dx = to.x - from.x
    const dy = to.y - from.y
    const lift = hot ? (stone ? 52 : 29) : 0
    const r = stone ? 13 : 10
    const color = hot ? '#ff631b' : jelly ? '#b894ff' : '#5ddfff'
    c.save()
    c.translate(from.x + dx * p, from.y + dy * p - 4 * lift * p * (1 - p))
    c.rotate(Math.atan2(dy - 4 * lift * (1 - 2 * p), dx))
    glow(c, 0, 0, r * 2.7, color, 0.82)
    for (let i = -1; i <= 1; i++) {
      const tail = Math.min(1, p * 5) * (3.8 - Math.abs(i) + 0.4 * Math.sin(i + p * 19))
      ray(c, 0, 0, -r * tail, i * r, r * 0.43, color)
    }
    if (hot) {
      c.rotate(p * 7)
      for (let i = 0; i < 6; i++) {
        c.rotate(TAU / 6)
        ray(c, 0, 0, r, 0, r * 0.56, i % 2 ? '#ffb018' : '#7f271e')
      }
      glow(c, 0, 0, r, '#fff9ae', 0.96)
    } else {
      ray(c, -r * 1.28, 0, r * 1.82, 0, r * 0.73, '#2b79c7')
      ray(c, -r * 1.28, 0, r * 1.82, 0, r * 0.5, '#e3ffff')
      ray(c, -r * 1.28, 0, r * 1.58, 0, r * 0.25, color)
    }
    c.restore()
    return
  }
  if (setting === 'ravine') {
    const head = { x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p }
    c.save()
    const electric = stone ? '#80bcff' : '#abfbff'
    bolt(c, from, head, p * 230, electric, stone ? 3 : 1.6)
    glow(c, head.x, head.y, 26, electric, 0.84)
    if (stone) {
      c.translate(head.x, head.y)
      c.rotate(p * 5)
      for (let i = 0; i < 5; i++) {
        c.rotate(TAU / 5)
        ray(c, 4, 0, 22, 1, 5, '#7594ff')
        ray(c, 6, 1, 20, 2, 2, '#defaff')
      }
    }
    c.restore()
    return
  }
  if (setting === 'grove') {
    if (!jelly) {
      briar(c, from, to, p, false)
      return
    }
    c.save()
    for (let i = 11; i >= 0; i--) {
      const u = p - i * 0.033
      if (u < 0) continue
      const x = from.x + (to.x - from.x) * u + Math.sin(i * 2.1) * i
      const y = from.y + (to.y - from.y) * u - 41 * Math.sin(Math.PI * u)
      c.globalAlpha = 1 - i / 12
      glow(c, x, y, 25, '#b256ff', 0.75)
      ring(c, x, y, 8 - i * 0.6, 8 - i * 0.6, '#ffd2ff', 2)
    }
    c.restore()
    return
  }
  c.save()
  c.translate(from.x, from.y)
  c.rotate(Math.atan2(to.y - from.y, to.x - from.x))
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  for (let i = 0; i < 16; i++) {
    const u = p - i * 0.024
    if (u < 0) break
    c.globalAlpha = 1 - i / 16
    const x = distance * u
    const y = Math.sin(i * 2.4) * i
    c.fillStyle = i % 2 ? tint : '#fff9db'
    if (stone) {
      c.beginPath()
      c.moveTo(x + 12, y)
      c.lineTo(x - 9, y + 8)
      c.lineTo(x - 5, y - 5)
      c.fillStyle = i % 2 ? '#935032' : '#e79943'
      c.strokeStyle = tint
      c.fill()
      c.stroke()
    } else if (jelly || (!dunes && i % 4 === 0)) ring(c, x, y, 9 - i * 0.48, 9 - i * 0.48, tint, 2)
    else c.fillRect(x, y, 8 - i * 0.34, 4 - i * 0.18)
  }
  c.globalAlpha = 1
  c.translate(distance * p, 0)
  glow(c, 0, 0, 36, tint, 0.85)
  if (!jelly && !stone) {
    c.beginPath()
    c.moveTo(-21, -33)
    c.quadraticCurveTo(31, 0, -21, 33)
    c.quadraticCurveTo(6, 0, -21, -33)
    c.fillStyle = tint
    c.fill()
    c.strokeStyle = '#fffbe3'
    c.lineWidth = 2
    c.stroke()
  }
  c.restore()
}

/** 主动出手沿藤蔓向前抽击。反伤从战报扣血时刻刺中目标，随即收回。 */
export function briar(c: Pen, from: Point, to: Point, p: number, counter: boolean) {
  c.save()
  c.translate(from.x, from.y)
  c.rotate(Math.atan2(to.y - from.y, to.x - from.x))
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const length = distance * (counter ? 1 - 0.6 * p ** 3 : p)
  const path = new Path2D()
  const color = counter ? '#f74449' : '#97eb65'
  c.globalAlpha *= counter ? 1 - p ** 2 : 1
  for (let i = 0; i <= 32; i++) {
    const u = i / 32
    const x = length * u
    const y = Math.sin(Math.PI * u) * Math.cos(8 * u - p * 3) * Math.min(24, length * 0.12)
    path.lineTo(x, y)
    if (i % 3 === 0 && i > 0) {
      const d = i % 2 ? -1 : 1
      ray(c, x, y, x + 10, y + 15 * d, 5, '#562239')
      ray(c, x, y, x + 9, y + 14 * d, 3, color)
    }
  }
  for (const [width, tint] of [
    [9, '#422131'],
    [5, counter ? '#b51d39' : '#39733c'],
    [1.6, counter ? '#ffd978' : '#e1ff92'],
  ] as const) {
    c.lineWidth = width
    c.strokeStyle = tint
    c.stroke(path)
  }
  glow(c, length, 0, 25, color, 0.94)
  ray(c, length - 14, 0, length + 13, 0, 5, '#fff3a8')
  c.restore()
}

/** 沙涡位于本次生成的单位背后。同一批的左右两次召唤各有独立时间。 */
export function drawSummon(c: Pen, hand: Point, feet: Point, size: number, p: number, fast: boolean) {
  c.save()
  c.globalAlpha *= Math.sin(Math.PI * p)
  c.beginPath()
  c.moveTo(hand.x, hand.y)
  c.quadraticCurveTo(feet.x, Math.min(hand.y, feet.y) - size * 0.64, feet.x, feet.y)
  for (const [color, width] of [
    ['#ffb41f4a', 11],
    [sand, 4],
    ['#fffadd', 1.5],
  ] as const) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  glow(c, hand.x, hand.y, size * 0.53, sand, 1)
  c.translate(feet.x, feet.y)
  const r = size * (0.32 + 0.29 * clamp(p * 3))
  glow(c, 0, -size * 0.38, size * 0.84, sand, 0.9)
  ring(c, 0, 0, r, r * 0.23, sand, 3)
  ring(c, 0, 0, r * 0.74, r * 0.16, '#fffada', 1.5)
  for (let i = 0; i < (fast ? 14 : 44); i++) {
    const u = (i * 0.391 + p * 1.5) % 1
    const a = i * 7.19 + p * TAU
    const x = Math.sin(a) * r * (1 - u * 0.4)
    const y = -u * size * 1.34 + Math.cos(a) * size * 0.1
    c.fillStyle = i % 4 ? '#fff2b1' : foam
    c.fillRect(x, y, 2 + (i % 5), 2 + (i % 3))
  }
  c.restore()
}

/** 两侧水流沿曲线回到胸珠。回潮结束后涟漪消失，血量由战报独立驱动。 */
export function drawRegen(c: Pen, x: number, y: number, size: number, p: number, fast: boolean) {
  c.save()
  c.translate(x, y)
  c.globalAlpha *= Math.sin(p * Math.PI)
  for (const side of [-1, 1]) {
    const stream = new Path2D()
    const pathPoint = (u: number) => ({
      x: side * size * (1 - u) * (0.39 + 0.072 * Math.sin(u * TAU + p * 6)),
      y: size * (0.218 * (1 - u) - Math.sin(u * Math.PI) * 0.135),
    })
    for (let i = 0; i <= 32; i++) {
      const u = i / 32
      const point = pathPoint(u)
      stream.lineTo(point.x, point.y)
      if (!fast && i % 2 === 0) {
        const v = (u + p * 1.32) % 1
        const drop = pathPoint(v)
        const r = 1 + (i % 4)
        ring(c, drop.x, drop.y - size * 0.04 * Math.cos(i), r, r, '#cdfff7', 1.2)
      }
    }
    c.lineCap = 'round'
    for (const [color, width] of [
      ['#1eedd93f', 12],
      [foam, 3],
      ['#efffff', 1],
    ] as const) {
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke(stream)
    }
  }
  const r = size * (0.059 + 0.18 * p * p)
  glow(c, 0, 0, size * 0.175, foam, 0.68)
  ring(c, 0, 0, r, r, foam, 2)
  ring(c, 0, 0, r * 0.86, r * 0.86, '#e9fff0')
  c.fillStyle = '#f6ffdf'
  c.fillRect(-size * 0.105, -1, size * 0.21, 2)
  c.fillRect(-1, -size * 0.08, 2, size * 0.16)
  c.restore()
}

/** 沙海从下往上风化，潮汐向下沉到脚下的水面。粒子轨迹只取决于退场进度。 */
export function chapterFall(
  c: Pen,
  setting: Exclude<GateLandscape, 'gate' | 'ravine'>,
  image: CanvasImageSource,
  src: { x: number; y: number; w: number; h: number },
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
) {
  const u = clamp((p - 0.2) / 0.8)
  c.save()
  c.translate(x, y)
  c.globalAlpha *= 1 - u ** 3
  if (setting === 'starfall') {
    scatterStars(c, image, src, w, h, u)
  } else if (setting === 'reverie' || setting === 'chasm') {
    unravel(c, setting === 'reverie', image, src, w, h, u)
  } else if (setting === 'foundry' || setting === 'snowfield') {
    const hot = setting === 'foundry'
    // 熔岩自下而上吞没巨像。冰翼从胸口向两侧碎裂，碎片先散开再受重力下坠。
    const cols = hot ? 32 : 16
    const rows = hot ? 1 : 8
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const dx = (i + 0.5) / cols - 0.5
        const dy = (j + 0.5) / rows - 0.5
        const lag = (i * 0.619 + j * 0.367) % 1
        const v = clamp((u - (hot ? lag * 0.17 : Math.hypot(dx, dy) * 0.42 + lag * 0.13)) / 0.62)
        if (v === 1) continue
        const left = Math.round(w * (i / cols - 0.5))
        const top = Math.round(h * (j / rows - 1))
        const dw = Math.round(w * ((i + 1) / cols - 0.5)) - left
        const dh = Math.round(h * ((j + 1) / rows - 1)) - top
        const remaining = hot ? 1 - v ** 2 : 1
        c.save()
        if (hot) {
          c.translate(left, top * remaining)
        } else {
          c.globalAlpha *= 1 - v
          c.translate(left + w * dx * v * 0.95, top + h * v * (dy * 0.66 - lag * 0.45 + v * 0.8))
          c.rotate(dx * v * (3 + lag * 6))
        }
        c.drawImage(
          image,
          src.x + (i * src.w) / cols,
          src.y + (j * src.h) / rows,
          src.w / cols,
          (src.h / rows) * remaining,
          0,
          0,
          dw,
          dh * remaining,
        )
        c.restore()
      }
    }
    c.globalAlpha *= Math.sin(u * Math.PI)
    if (hot) {
      ring(c, 0, -3, w * 0.43, h * 0.059, '#ff6517', 6)
      ring(c, 0, -3, w * 0.43, h * 0.059, '#fff180', 2)
    }
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4
      const v = clamp(u * 1.6 - (i % 6) * 0.1)
      const px = w * Math.cos(a) * (hot ? 0.28 + v * 0.2 : v * 0.52)
      const py =
        h * (hot ? -4 * v * (1 - v) * (0.18 + (i % 9) * 0.074) : -0.48 + v * (Math.sin(a) * 0.49 + v * 0.58))
      if (hot) {
        glow(c, px, py, 8, '#ff4900', 0.94)
        c.fillStyle = '#ffe965'
        c.fillRect(px, py, 3, 4)
      } else {
        ray(c, px, py, px + 13 * Math.cos(a), py + 18 * Math.sin(a), 3.6, i % 2 ? '#92ebff' : '#f0ffff')
      }
    }
  } else if (setting === 'grove') {
    // 树冠先枯落，根部最后化成飞叶。
    const cols = 18,
      rows = 12
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const lag = (i * 0.619 + j * 0.377) % 1
        const drift = clamp((u - (j / rows) * 0.41 - lag * 0.24) / 0.39)
        if (drift === 1) continue
        const dir = i < cols / 2 ? -1 : 1
        const left = Math.round(w * (i / cols - 0.5))
        const top = Math.round(h * (j / rows - 1))
        c.save()
        c.globalAlpha *= 1 - drift
        c.translate(left + dir * w * 0.33 * drift ** 2, top - h * 0.35 * drift * (1 - lag * 0.5))
        c.rotate(dir * drift ** 2 * 3)
        c.drawImage(
          image,
          src.x + (i * src.w) / cols,
          src.y + (j * src.h) / rows,
          src.w / cols,
          src.h / rows,
          0,
          0,
          Math.round(w * ((i + 1) / cols - 0.5)) - left,
          Math.round(h * ((j + 1) / rows - 1)) - top,
        )
        c.restore()
      }
    c.globalAlpha *= Math.sin(Math.PI * u)
    for (let i = 0; i < 58; i++) {
      const progress = clamp(u * 1.42 - (i % 7) * 0.07)
      const side = i % 2 ? 1 : -1
      const px = side * w * (((i * 0.691) % 1) * 0.18 + progress * (0.07 + 0.4 * ((i * 0.517) % 1)))
      const py =
        h * (-0.6 + ((i * 0.428) % 1) * 0.48 - 1.2 * progress * (1 - progress) + 0.29 * progress ** 2)
      c.save()
      c.translate(px, py)
      c.rotate(i + side * progress * 8)
      petal(c, 6 + (i % 14), 3 + (i % 4), i % 3 ? '#ff702d' : '#ffca49')
      c.restore()
    }
  } else if (setting === 'dunes') {
    // 按像素列切出错落的消散边缘。
    for (let i = 0; i < 48; i++) {
      const edge = 1 - clamp(u * 1.45 - ((i * 0.618) % 1) * 0.45)
      if (edge === 0) continue
      c.drawImage(
        image,
        src.x + (i * src.w) / 48,
        src.y,
        src.w / 48,
        src.h * edge,
        Math.floor((i / 48 - 0.5) * w),
        -h,
        Math.ceil(w / 48),
        h * edge,
      )
    }
    c.globalAlpha *= Math.sin(Math.PI * u)
    for (let i = 0; i < 120; i++) {
      const age = (u * 1.6 + i * 0.629) % 1
      const px = w * ((((i * 0.337) % 1) - 0.5) * 0.74 + age * age * 0.37)
      const py = -h * (u * 0.93 + age * 0.24 + Math.sin(age * 8 + i) * 0.09)
      c.fillStyle = i % 3 ? '#ffe491' : '#c7853f'
      c.fillRect(px, py, 1 + (i % 5), 2 + (i % 3))
    }
  } else {
    const height = 1 - u ** 1.55
    if (height > 0)
      c.drawImage(image, src.x, src.y, src.w, src.h * height, -w / 2, -height * h, w, height * h)
    c.globalAlpha *= Math.sin(Math.PI * u)
    for (let i = 0; i < 4; i++) {
      const r = w * (0.15 + ((u + i / 4) % 1) * 0.4)
      ring(c, 0, 0, r, r * 0.116, i % 2 ? foam : '#d5ffff', 2)
    }
    for (let i = 0; i < 52; i++) {
      const a = (u * 1.67 + i * 0.641) % 1
      const px = (i % 2 ? 1 : -1) * w * ((i % 11) * 0.027 + a * 0.26)
      const py = -4 * a * (1 - a) * h * (0.06 + (i % 5) * 0.041)
      c.fillStyle = i % 2 ? foam : '#e2fffc'
      c.fillRect(px, py, 3, 3 + (i % 5))
    }
  }
  c.restore()
}
