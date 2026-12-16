import type { Contact } from './gate-director.ts'
import { PALETTE, TAU, clamp, glow, ring } from './gate-effects.ts'
import { petal, ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }

/** 镜头先沿受力方向推开，再衰减回位。纯吸收、反伤与高速播放不震屏。 */
export function kick(hit: Contact | undefined, t: number, speed: number) {
  if (!hit || speed > 2 || hit.kind === 'thorns') return { x: 0, y: 0, push: 0 }
  const u = clamp((t - hit.at) / 155)
  const power = hit.kind === 'crit' ? 5 : hit.kind === 'heavy' ? 3.4 : 0.65
  const impulse = power * (1 - u) ** 2
  const direction = hit.target.side === 'enemy' ? -1 : 1
  return {
    x: impulse * Math.sin(u * 23) * 0.85,
    y: direction * impulse * Math.cos(u * 18),
    push: power > 1 ? impulse * 0.004 : 0,
  }
}

/** 以名册中的出手者五行为准。五种碎片共享弹道，不在粒子间保存位置。 */
export function strike(c: Pen, hit: Contact, point: Point, t: number, fast: boolean) {
  const p = clamp((t - hit.at) / 350)
  if (p === 1) return
  const critical = hit.kind === 'crit'
  const strong = critical || hit.kind === 'heavy'
  const element = hit.actor.element
  const tint = hit.kind === 'thorns' ? '#ff4857' : PALETTE[element]
  const size = critical ? 72 : strong ? 55 : 32
  const k = 1 - (1 - p) ** 3
  c.save()
  c.translate(point.x, point.y)
  c.globalAlpha *= 1 - p * p
  glow(c, 0, 0, size * (0.62 + k * 0.45), tint, 0.86 * (1 - p))
  if (strong) {
    const r = size * (0.23 + 0.85 * k)
    c.save()
    c.globalAlpha *= 1 - p
    ring(c, 0, 0, r, r * 0.8, tint, 2.4)
    if (critical) {
      c.rotate(-0.55)
      const span = size * (1.25 + p * 0.45)
      for (const d of [-1, 1]) {
        ray(c, 0, 0, span * d, 0, 6 * (1 - p), '#ffad2a')
        ray(c, 0, 0, span * d, 0, 2.8 * (1 - p), '#fffaca')
        ray(c, 0, 0, 0, span * 0.51 * d, 3, '#ffed97')
      }
    }
    c.restore()
  }
  const n = fast ? 5 : strong ? 15 : 8
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n + hit.target.slot * 0.58
    const d = size * (0.12 + k) * (0.6 + (i % 4) * 0.2)
    c.save()
    c.translate(Math.cos(a) * d, Math.sin(a) * d * 0.81 + size * 0.38 * p * p)
    c.rotate(a)
    const s = (strong ? 1.24 : 0.95) * (1 - p * 0.68)
    c.scale(s, s)
    if (i % 2 === 0 || hit.kind === 'thorns') ray(c, -d * 0.4, 0, 5, 0, 1.8, i % 4 ? tint : '#fff7c3')
    else if (element === '木') {
      c.rotate(p * 5)
      petal(c, 10, 4, tint)
    } else if (element === '水') {
      ring(c, 0, 0, 3 + (i % 3), 3 + (i % 3), '#bef9ff', 1.5)
      c.fillStyle = '#ebffff'
      c.fillRect(-2, -2, 2, 2)
    } else if (element === '土') {
      c.rotate(i + p * 6)
      c.fillStyle = '#9a552c'
      c.fillRect(-4, -3, 7, 7)
      c.fillStyle = tint
      c.fillRect(-4, -3, 7, 3)
    } else if (element === '火') {
      ray(c, 4, 0, -16, 0, 4, '#ff571c')
      ray(c, 4, 0, -7, 0, 2.2, '#ffdd61')
    } else {
      ray(c, -10, 0, 7, 0, 2.5, tint)
      ray(c, 0, -4, 0, 4, 1, '#fffbd6')
    }
    c.restore()
  }
  c.restore()
}
