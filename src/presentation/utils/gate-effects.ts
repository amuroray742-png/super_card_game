import type { Element } from '../../core/model/types.ts'
import type { GateSprite, GateStyle, MeleeStyle } from '../../core/config/art.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
export const PALETTE: Record<Element, string> = {
  金: '#ffdc82',
  木: '#75ffc4',
  水: '#76cfff',
  火: '#ff7644',
  土: '#ffb253',
}
export const TAU = Math.PI * 2
export const clamp = (n: number) => Math.max(0, Math.min(1, n))
export function glow(c: Pen, x: number, y: number, radius: number, color: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius)
  g.addColorStop(0, color)
  g.addColorStop(1, color + '00')
  c.save()
  c.globalAlpha *= clamp(alpha)
  c.fillStyle = g
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  c.restore()
}

export function ring(c: Pen, x: number, y: number, w: number, h: number, color: string, line = 1) {
  c.beginPath()
  c.ellipse(x, y, w, h, 0, 0, TAU)
  c.strokeStyle = color
  c.lineWidth = line
  c.stroke()
}

/** 弓手的流光和工匠的齿轮沿弧线飞行，最后一帧抵达本次实际落点。 */
export function projectile(
  c: Pen,
  kind: NonNullable<GateSprite['projectile']>,
  from: Point,
  to: Point,
  p: number,
  color: string,
  heavy: boolean,
) {
  const span = heavy ? 56 : 28
  const dx = to.x - from.x,
    dy = to.y - from.y
  for (let i = 0; i < 6; i++) {
    const q = Math.max(0, p - i * 0.032)
    const x = from.x + dx * q,
      y = from.y + dy * q - Math.sin(q * Math.PI) * span
    c.save()
    c.translate(x, y)
    c.globalAlpha = 1 - i / 6
    glow(c, 0, 0, 18, color, 0.64)
    c.fillStyle = i ? color : '#fff6d2'
    if (i) {
      c.fillRect(-2, -2, 4, 4)
    } else if (kind === 'arrow') {
      c.rotate(Math.atan2(dy - Math.PI * span * Math.cos(q * Math.PI), dx))
      c.fillRect(-28, -1, 27, 2)
      c.beginPath()
      c.moveTo(8, 0)
      c.lineTo(-5, 5)
      c.lineTo(-2, 0)
      c.lineTo(-5, -5)
      c.fill()
    } else {
      c.rotate(q * TAU)
      ring(c, 0, 0, 8, 8, '#ffce73', 4)
      for (let j = 0; j < 8; j++) {
        c.rotate(TAU / 8)
        c.fillRect(9, -2, 4, 4)
      }
    }
    c.restore()
  }
}

/** 共用出手阶段，样板的六种终技使用不同的运动轨迹。 */
export function flourish(
  c: Pen,
  style: GateStyle,
  origin: Point,
  dest: Point,
  p: number,
  color: string,
  heavy: boolean,
) {
  c.save()
  c.globalCompositeOperation = 'lighter'
  const alpha = Math.sin(Math.PI * p)
  const scale = heavy ? 1 : 0.55
  const x = origin.x + (dest.x - origin.x) * p,
    y = origin.y + (dest.y - origin.y) * p
  const size = 18 * scale
  c.globalAlpha = alpha
  c.strokeStyle = color
  c.fillStyle = color
  c.lineWidth = heavy ? 2 : 1
  glow(c, x, y, 48 * scale, color, 0.48)
  switch (style) {
    case 'coil':
      for (let ray = 0; ray < 3; ray++) {
        c.beginPath()
        c.moveTo(origin.x, origin.y)
        for (let i = 1; i <= 14; i++) {
          const q = i / 14
          const kink = Math.sin(Math.PI * q) * Math.sin(i * 17 + ray * 7 + Math.floor(p * 9)) * size
          c.lineTo(origin.x + (x - origin.x) * q + kink, origin.y + (y - origin.y) * q)
        }
        c.strokeStyle = ray === 0 ? '#fff5b6' : color
        c.stroke()
      }
      ring(c, x, y, size * 1.1, size * 0.55, color, 2)
      break
    case 'ink':
      c.translate(x, y)
      c.rotate(-0.75 + 1.5 * p)
      for (let i = 0; i < 3; i++) {
        c.beginPath()
        c.arc(0, 40, size * (1.9 + i * 0.48), Math.PI * 1.08, Math.PI * 1.92)
        c.lineWidth = i === 1 ? 4 : 1
        c.strokeStyle = i === 1 ? '#fff3cc' : color
        c.stroke()
      }
      break
    case 'leaf':
      for (let i = 0; i < 14; i++) {
        const a = (TAU * i) / 14 + p * 4
        const r = size * (0.7 + Math.sin(a * 4 + p) * 0.4)
        c.beginPath()
        c.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, 2 * scale, 5 * scale, a, 0, TAU)
        c.fill()
      }
      break
    case 'scroll':
      for (let i = 0; i < 3; i++) {
        c.save()
        c.translate(x, y)
        c.rotate(p * 3 + (i * Math.PI) / 3)
        c.strokeRect(-size, -size, 2 * size, 2 * size)
        c.restore()
      }
      break
    case 'standard':
      for (const side of [-1, 0, 1]) {
        c.beginPath()
        c.moveTo(origin.x, origin.y)
        c.quadraticCurveTo(x + side * size * 3, (y + origin.y) * 0.5, x, y)
        c.stroke()
      }
      break
    case 'quake':
      for (let i = 0; i < 9; i++) {
        const q = i / 9
        const r = size * (0.5 + q)
        ring(c, x + Math.sin(i * 17) * size * 0.6, y + q * size * 2, r, r * 0.3, color, 1 + q)
      }
  }
  c.restore()
}

/** 斩痕只从战报命中时刻开始。弧光从宽到窄，火星沿出手方向散开。 */
export function meleeStrike(
  c: Pen,
  style: MeleeStyle,
  at: Point,
  facing: number,
  size: number,
  age: number,
  heavy: boolean,
) {
  const p = age / (heavy ? 185 : 145)
  if (p < 0 || p >= 1) return
  const tint = style === 'cleave' ? '#ff792e' : style === 'thrust' ? '#ffd65e' : '#70e9ff'
  const r = size * (heavy ? 0.83 : 0.62)
  c.save()
  c.translate(at.x, at.y)
  c.scale(facing, 1)
  c.rotate(style === 'cleave' ? 0.96 : style === 'thrust' ? -0.88 : -0.43)
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = 1 - p * p
  glow(c, 0, 0, r * 0.63, tint, 0.62 * (1 - p))
  // 突刺收成一束直线，另两种动作在刀锋背面留弧形余光。
  const curve = style === 'thrust' ? 0 : (style === 'cleave' ? 0.26 : -0.39) * r
  const tip = r * (0.65 + 0.6 * Math.sin((p * Math.PI) / 2))
  for (const layer of [1, 0.48, 0.18]) {
    const half = r * 0.13 * layer * (1 - p)
    c.fillStyle = layer === 1 ? tint + 'b8' : '#fff9dc'
    c.beginPath()
    c.moveTo(-r, curve)
    c.quadraticCurveTo(0, -curve - half * 2, tip, curve)
    c.quadraticCurveTo(0, -curve + half * 2, -r, curve)
    c.fill()
  }
  c.globalAlpha = (1 - p) ** 2
  for (let i = 0; i < (heavy ? 16 : 9); i++) {
    const angle = (i % 2 ? 1 : -1) * (0.23 + ((i * 7) % 13) * 0.145)
    const d = r * (0.14 + p * 1.16) * (0.55 + (i % 4) * 0.21)
    c.save()
    c.rotate(angle)
    c.fillStyle = i % 3 ? tint : '#fff4c8'
    c.fillRect(d, -1, r * (0.19 - p * 0.12), (i % 2) + 1)
    c.restore()
  }
  c.restore()
}

export function burst(c: Pen, x: number, y: number, p: number, color: string, power: number, heal = false) {
  c.save()
  c.globalAlpha = (1 - p) ** 2
  c.globalCompositeOperation = 'lighter'
  glow(c, x, y, power * 1.6, color, 0.85)
  ring(c, x, y, power * (0.3 + p), power * (0.3 + p) * 0.7, color, 2)
  c.strokeStyle = color
  for (let i = 0; i < 17; i++) {
    const dx = Math.sin(i * 13.71),
      dy = Math.cos(i * 13.71)
    const d = power * (p + 0.15) * (0.65 + (i % 5) * 0.27)
    c.lineWidth = i % 3 === 0 ? 2.5 : 1
    c.beginPath()
    c.moveTo(x + dx * d, y + dy * d - (heal ? p * 40 : 0))
    c.lineTo(x + dx * d * 0.69, y + dy * d * 0.69 - (heal ? p * 40 : 0))
    c.stroke()
  }
  c.restore()
}

export function shield(c: Pen, x: number, y: number, r: number, t: number, boss: boolean) {
  c.save()
  c.translate(x, y)
  const col = boss ? '#ffbf59' : '#80dcff'
  c.globalAlpha = 0.64 + Math.sin(t * 0.005) * 0.18
  c.lineWidth = 1.3
  c.strokeStyle = col
  c.fillStyle = col + '30'
  const d = r * 0.39
  for (let j = 0; j < 7; j++) {
    const angle = (TAU * j) / 6
    const a = j === 6 ? 0 : d * 1.74
    const cx = Math.sin(angle) * a,
      cy = Math.cos(angle) * a
    c.beginPath()
    for (let i = 0; i <= 6; i++) c.lineTo(cx + d * Math.cos((TAU * i) / 6), cy + d * Math.sin((TAU * i) / 6))
    c.fill()
    c.stroke()
  }
  c.restore()
}

export function label(c: Pen, text: string, x: number, y: number, color: string, size: number) {
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = 'bold ' + size + 'px "Microsoft YaHei", sans-serif'
  c.lineJoin = 'round'
  c.lineWidth = 3
  c.strokeStyle = '#171319de'
  c.strokeText(text, x, y)
  c.fillStyle = color
  c.fillText(text, x, y)
}
