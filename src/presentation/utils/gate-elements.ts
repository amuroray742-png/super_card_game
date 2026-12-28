import type { BattleCondition, Element } from '../../core/model/types.ts'
import { startedCount } from './battle-timeline.ts'
import type { Contact } from './gate-director.ts'
import { clamp, glow, label, ring, TAU } from './gate-effects.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const life = 1620
/** 每个受击者只保留最近一道痕迹，避免连击时六层叠色。时间窗口独立于渲染帧率。 */
export function tracesAt(hits: Contact[], t: number, fast: boolean) {
  const traces: { hit: Contact; age: number }[] = []
  for (let i = startedCount(hits, t) - 1; i >= 0; i--) {
    const hit = hits[i],
      age = t - hit.at
    if (age >= (fast ? 320 : life) || traces.length >= (fast ? 2 : 6)) break
    if (hit.kind === 'thorns' || traces.some((v) => v.hit.target.id === hit.target.id)) continue
    traces.push({ hit, age })
  }
  return traces
}
function pixels(c: Pen, x: number, y: number, dx: number, dy: number, n: number, tint: string, width = 2) {
  c.fillStyle = tint
  for (let i = 0; i <= n; i++)
    c.fillRect(Math.round(x + (dx * i) / n), Math.round(y + (dy * i) / n), width, width)
}
function shard(c: Pen, x: number, y: number, w: number, h: number, tint: string, edge: string) {
  c.fillStyle = tint
  c.beginPath()
  c.moveTo(x - w, y)
  c.lineTo(x - w, y - h * 0.52)
  c.lineTo(x, y - h)
  c.lineTo(x + w, y - h * 0.4)
  c.lineTo(x + w, y)
  c.closePath()
  c.fill()
  c.fillStyle = edge
  c.beginPath()
  c.moveTo(x - w, y - h * 0.52)
  c.lineTo(x, y - h)
  c.lineTo(x, y - h * 0.2)
  c.closePath()
  c.fill()
}
function leaf(c: Pen, x: number, y: number, a: number, tint: string) {
  c.save()
  c.translate(Math.round(x), Math.round(y))
  c.rotate(a)
  c.fillStyle = tint
  c.fillRect(-5, -1, 10, 2)
  c.fillRect(-3, -3, 6, 6)
  c.fillStyle = '#ffffbe'
  c.fillRect(-2, -1, 5, 1)
  c.restore()
}
/** 在人物层后、镜头变换内绘制。落地处的水环和裂纹不随受击抖动。 */
export function groundTrace(c: Pen, hit: Contact, pos: Point & { size: number }, age: number, fast: boolean) {
  const p = age / (fast ? 320 : life),
    power = hit.kind === 'heavy' || hit.kind === 'crit' ? 1.18 : 1
  const size = Math.min(1.7, pos.size / 90) * power * (0.55 + 0.45 * clamp(age / 130))
  const element = hit.actor.element
  c.save()
  c.translate(Math.round(pos.x), Math.round(pos.y) - 6)
  c.scale(size, size)
  c.globalAlpha *= 0.88 * (1 - p) ** 1.4
  c.fillStyle = element === '火' ? '#34141cbd' : '#11132783'
  c.beginPath()
  c.ellipse(0, 0, 46, 10, 0, 0, TAU)
  c.fill()
  if (element === '金') {
    for (let j = -1; j <= 1; j++) {
      const x = -36 + j * 15,
        y = 9 - j * 2
      pixels(c, x, y, 61, -21, 29, '#2a1929', 4)
      pixels(c, x, y, 61, -21, 30, '#ffe382')
      pixels(c, x + 16, y - 5, 25, -9, 13, '#fffee7')
    }
  } else if (element === '木') {
    for (const side of [-1, 1])
      for (let i = 0; i < 16; i++) {
        const x = side * (i * 3 + 1),
          y = Math.round(Math.sin(i * 0.52) * 5 - i * 0.31)
        c.fillStyle = '#357544'
        c.fillRect(x, y, 4, 4)
        c.fillStyle = '#9aff97'
        c.fillRect(x, y, 3, 1)
        if (i % 4 === 3) leaf(c, x, y - 2, i * side, '#7ddc67')
      }
  } else if (element === '水') {
    for (let j = 0; j < 3; j++) {
      const q = (age / 710 + j / 3) % 1
      ring(c, 0, 0, 10 + q * 54, 3 + q * 13, j === 0 ? '#dcffff' : '#66dbff', 2.5 * (1 - q) + 0.5)
    }
    if (!fast)
      for (const side of [-1, 1])
        for (let j = 0; j < 3; j++)
          shard(c, side * (32 + j * 6), j * 3, 4, (19 - j * 5) * (1 - p), '#3faff0', '#d4ffff')
  } else if (element === '火') {
    for (let j = 0; j < 30; j++) {
      const a = j * 2.4,
        d = 20 + ((j * 7) % 23),
        x = Math.round(Math.cos(a) * d),
        y = Math.round(Math.sin(a) * d * 0.24)
      c.fillStyle = j % 3 ? '#4a1714' : '#f35515'
      c.fillRect(x - 4, y - 2, 8, 5)
      c.fillStyle = j % 2 ? '#ff9633' : '#ffe684'
      c.fillRect(x, y - Math.round((age / 75 + j * 5) % 11), 3, 3)
    }
  } else {
    for (let j = 0; j < 7; j++) {
      const a = (j * TAU) / 7,
        dx = Math.cos(a) * 13,
        dy = Math.sin(a) * 5
      for (let k = 0; k < 4; k++) {
        const y = k % 2 ? 4 : 0
        pixels(c, k * dx, k * dy + y, dx, dy + 4 - y * 2, 9, '#29161d', 4)
        pixels(c, k * dx, k * dy + y, dx, dy + 4 - y * 2, 9, '#ffbf67')
      }
    }
  }
  c.restore()
}
/** 命中前景和地面分开采样，死亡消散后不再对空位播放受击。 */
export function elementalImpact(c: Pen, hit: Contact, at: Point, age: number, fast: boolean) {
  if (age < 0 || age >= 440 || hit.kind === 'thorns' || fast) return
  const p = age / 440,
    k = 1 - (1 - p) ** 3,
    element = hit.actor.element
  const scale = hit.kind === 'normal' ? 0.86 : 1.12
  c.save()
  c.translate(Math.round(at.x), Math.round(at.y))
  c.scale(scale, scale)
  c.globalAlpha *= 1 - p * p
  if (element === '金') {
    c.rotate(-0.62)
    for (let j = -1; j <= 1; j++) {
      const x = -52 + j * 10 + k * 73
      c.fillStyle = '#ffa51f'
      c.fillRect(x - 35, 10 * j - 2, 74, 4)
      c.fillStyle = '#fffad8'
      c.fillRect(x - 22, j * 10 - 1, 72, 2)
      c.fillRect(x + 42, j * 10 - 7, 2, 14)
    }
  } else if (element === '木') {
    for (const side of [-1, 1])
      for (let j = 0; j < 22 * k; j++) {
        const a = j * 0.24 + p * 2,
          x = Math.round(side * (24 + Math.cos(a) * 14)),
          y = 28 - j * 3
        c.fillStyle = '#45ca83'
        c.fillRect(x, y, 4, 5)
        if (j % 4 === 0) leaf(c, x, y, side * a, j % 8 ? '#ffaeb9' : '#c4ff77')
      }
  } else if (element === '水') {
    for (let j = -2; j <= 2; j++) {
      c.save()
      c.rotate(j * 0.43)
      shard(c, 0, 7 - 14 * k, 5 + 2 * (1 - p), k * (60 - 8 * Math.abs(j)), '#42c4ff', '#eeffff')
      c.restore()
    }
  } else if (element === '火') {
    for (let i = 0; i < 12; i++) {
      const h = 22 + ((i * 13) % 27),
        x = Math.round(Math.sin(i * 27) * k * 29),
        y = Math.round(9 - p * h)
      c.fillStyle = '#f44418'
      c.fillRect(x - 5, y - 10, 11, 17)
      c.fillRect(x - 2, y - 18, 6, 12)
      c.fillStyle = '#ffb221'
      c.fillRect(x - 3, y - 8, 7, 13)
      c.fillStyle = '#fff2a1'
      c.fillRect(x, y - 2, 4, 6)
    }
  } else {
    for (let j = 0; j < 10; j++) {
      const x = Math.round(Math.cos(j * 2.4) * k * 51),
        y = Math.round(58 * p * p - (((j * 29) % 43) + 30) * k)
      c.fillStyle = '#714138'
      c.fillRect(x - 5, y - 4, 10, 10)
      c.fillStyle = '#cd8153'
      c.fillRect(x - 5, y - 5, 8, 8)
      c.fillStyle = '#ffdc92'
      c.fillRect(x - 4, y - 5, 7, 3)
    }
  }
  c.restore()
}
const conditions = {
  stun: ['震', '#ffe482'],
  silence: ['默', '#c7beff'],
  poison: ['毒', '#b6f36f'],
  burn: ['燃', '#ff925e'],
  mark: ['墨', '#9dd3ff'],
  designate: ['标', '#ff6f91'],
  opening: ['破', '#ffb45a'],
} as const satisfies Record<BattleCondition, readonly [string, string]>
/** 状态徽记独立于命中及掉血。名册的盾条、姓名与蓄力点下方不占空间。 */
export function conditionBadges(
  c: Pen,
  active: readonly BattleCondition[],
  x: number,
  y: number,
  t: number,
  fast: boolean,
) {
  c.save()
  active.forEach((kind, i) => {
    const [name, tint] = conditions[kind],
      cx = Math.round(x + (i - (active.length - 1) / 2) * 17),
      cy = Math.round(y)
    c.fillStyle = '#1b1226f0'
    c.fillRect(cx - 8, cy - 8, 16, 16)
    c.strokeStyle = tint
    c.lineWidth = 1
    c.strokeRect(cx - 7.5, cy - 7.5, 15, 15)
    label(c, name, cx, cy + 1, tint, 11)
    if (!fast && (kind === 'stun' || kind === 'silence')) {
      c.fillStyle = tint
      for (let j = 0; j < 3; j++) {
        const a = t / 156 + (j * TAU) / 3
        c.fillRect(Math.round(cx + Math.cos(a) * 10) - 1, Math.round(cy + Math.sin(a) * 9) - 1, 3, 3)
      }
    }
  })
  c.restore()
}
export function conditionPulse(c: Pen, kind: BattleCondition, pos: Point, age: number, fast: boolean) {
  if (age < 0 || age >= 480 || fast) return
  const p = age / 480,
    tint = conditions[kind][1]
  c.save()
  c.translate(pos.x, pos.y)
  c.globalAlpha *= 1 - p * p
  glow(c, 0, 0, 34, tint, 0.36)
  for (let i = 0; i < 6; i++) {
    const x = Math.round(Math.sin(i * 17) * 24),
      y = Math.round(20 - 51 * p - i * 3)
    if (kind === 'stun') {
      c.rotate(TAU / 6)
      c.fillStyle = tint
      c.fillRect(18 + 14 * p, -1, 11, 3)
      c.fillRect(22 + 14 * p, -5, 3, 11)
    }
    if (kind === 'silence' && i === 0) {
      ring(c, 0, 0, 22, 22, tint, 3)
      pixels(c, -16, -16, 32, 32, 18, tint, 3)
    }
    if (kind === 'burn') {
      c.fillStyle = i % 2 ? '#ff5522' : '#ffdc55'
      c.fillRect(x, y, 4, 8)
    }
    if (kind === 'poison') ring(c, x, y, 3 + (i % 3), 3 + (i % 3), tint, 2)
    // 准星由外向内收拢，落在被标定的敌人身上
    if (kind === 'designate' && i < 4) {
      c.rotate(TAU / 4)
      c.fillStyle = tint
      const r = 34 - 16 * Math.min(1, p * 2)
      c.fillRect(r, -1, 11, 3)
      if (i === 0) ring(c, 0, 0, r, r, tint, 2)
    }
    // 裂纹从中心向外绽开
    if (kind === 'opening') {
      c.rotate(TAU / 6)
      c.strokeStyle = tint
      c.lineWidth = 2.5
      c.beginPath()
      c.moveTo(4, 0)
      c.lineTo(8 + 10 * p, i % 2 ? 4 : -4)
      c.lineTo(12 + 26 * p, 0)
      c.stroke()
    }
    if (kind === 'mark') {
      c.fillStyle = '#151832'
      c.fillRect(x, y, 9, 10)
      c.fillStyle = tint
      c.fillRect(x, y, 2, 7)
    }
  }
  c.restore()
}
