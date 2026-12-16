import type { GateLandscape, GateStyle } from '../../core/config/art.ts'
import { TAU, clamp, glow, ring } from './gate-effects.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const sand = '#ffd065'
const foam = '#65ffec'

/** 远处细、近处粗。水面高光原地明灭，风沙随地面起伏横穿战场。 */
export function chapterWeather(
  c: Pen,
  setting: Extract<GateLandscape, 'dunes' | 'harbor'>,
  w: number,
  h: number,
  t: number,
  fast: boolean,
) {
  const dunes = setting === 'dunes'
  c.save()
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
  setting: 'dunes' | 'harbor',
  style: GateStyle,
  from: Point,
  to: Point,
  p: number,
) {
  const dunes = setting === 'dunes'
  const stone = style === 'quake'
  const jelly = style === 'ink'
  const tint = dunes ? sand : jelly ? '#e7a1ff' : foam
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
  setting: 'dunes' | 'harbor',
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
  if (setting === 'dunes') {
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
