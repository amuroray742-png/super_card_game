import { BOSS_IMPACT_MS, type BossMoment } from './gate-boss.ts'
import { clamp, glow, ring, TAU } from './gate-effects.ts'
import { petal, ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const silk = '#ffe29e'
const blossom = '#ff90e3'
export const irisColor = (enraged: boolean) => (enraged ? '#ff336e' : '#52faff')

/** 每条召唤记录单独牵丝。镜面固定在这名援军的实际槽位。 */
export function weaveSummon(c: Pen, hand: Point, feet: Point, size: number, p: number, fast: boolean) {
  c.save()
  c.globalAlpha *= Math.sin(Math.PI * p)
  const x = feet.x
  const y = feet.y - size * 0.49
  const r = size * (0.25 + 0.35 * clamp(p * 3))
  glow(c, hand.x, hand.y, size * 0.65, silk, 0.85)
  for (let i = -2; i <= 2; i++) {
    c.beginPath()
    c.moveTo(hand.x, hand.y + i * 3)
    c.bezierCurveTo(hand.x, hand.y - i * r * 0.48, x, y + i * r, x, y - i * r * 0.43)
    c.strokeStyle = i % 2 ? blossom : silk
    c.lineWidth = i === 0 ? 2.4 : 1.2
    c.stroke()
  }
  c.translate(x, y)
  glow(c, 0, 0, r * 1.9, '#dd68ff', 0.98)
  ring(c, 0, 0, r, r, silk, 2)
  ring(c, 0, 0, r * 1.11, r * 1.11, blossom, 1)
  c.rotate(p * 1.7)
  for (let i = 0; i < 12; i++) {
    c.rotate(TAU / 12)
    ray(c, r * 0.91, 0, r * 1.22, 0, 2.2, '#fff6cc')
    if (!fast) {
      const a = TAU / 3
      ray(c, r, 0, r * Math.cos(a), r * Math.sin(a), 0.7, silk)
    }
  }
  c.restore()
}

/** 沉渊全体预告只圈出我方区域。锁定光束要等到战报出现实际受击者。 */
export function gazeField(c: Pen, b: BossMoment, w: number, h: number, t: number, fast: boolean) {
  const aiming = b.warning?.scope === 'allEnemies'
  if (!aiming && b.phase !== 'release' && b.phase !== 'gaze') return
  const color = irisColor(b.enraged)
  const y = h * 0.51
  c.save()
  const shade = c.createLinearGradient(0, y, 0, h)
  shade.addColorStop(0, '#0d092600')
  shade.addColorStop(0.32, '#14083666')
  shade.addColorStop(1, color + '40')
  c.fillStyle = shade
  c.fillRect(0, y, w, h - y)
  if (aiming) {
    c.lineWidth = 1.6
    c.setLineDash([10, 5])
    c.lineDashOffset = -t * 0.023
    c.strokeStyle = '#ffcd84'
    c.strokeRect(3, y, w - 6, h - y - 4)
    if (!fast) {
      const scan = y + (h - y) * ((t / 1450) % 1)
      const g = c.createLinearGradient(0, scan - 35, 0, scan)
      g.addColorStop(0, color + '00')
      g.addColorStop(1, color + '51')
      c.fillStyle = g
      c.fillRect(3, scan - 35, w - 6, 35)
      c.fillStyle = color + '99'
      c.fillRect(3, scan - 1, w - 6, 1)
    }
  }
  c.restore()
}

/** 以眼心为原点。蓄力时双环内收，打断则淡出，发动时瞳孔横向张开。 */
export function iris(c: Pen, b: BossMoment, size: number, t: number, fast: boolean) {
  const { phase, p } = b
  const releasing = phase === 'release' || phase === 'gaze'
  const flare = phase === 'enrage'
  if (!releasing && !flare && phase !== 'charge' && phase !== 'interrupt') return
  const color = irisColor(b.enraged)
  const open = phase === 'release' ? p : 1
  const pulse = fast ? 1 : 0.91 + 0.09 * Math.sin(t / 100)
  const radius = size * (releasing ? 0.13 + 0.09 * open : 0.146) * pulse
  c.save()
  if (phase === 'interrupt') c.globalAlpha *= 1 - p
  glow(c, 0, 0, radius * 1.75, color, 0.62)
  if (releasing || flare) {
    const spread = size * (flare ? 0.65 * Math.sin(p * Math.PI) : 0.39 * open)
    for (const sign of [-1, 1]) {
      ray(c, 0, 0, sign * spread, 0, 4, color)
      ray(c, 0, 0, sign * spread, 0, 1.4, '#ffffff')
    }
  }
  if (!fast) {
    for (let i = 0; i < 2; i++) {
      const v = (t / 1100 + i * 0.5) % 1
      const r = radius * (1 + (releasing ? v : 1 - v) * 0.65)
      c.save()
      c.globalAlpha *= Math.sin(Math.PI * v)
      ring(c, 0, 0, r, r, color, 2)
      c.rotate(t * (i ? -0.002 : 0.002))
      for (let j = 0; j < 12; j++) {
        c.rotate(TAU / 12)
        ray(c, r * 0.96, 0, r * (j % 3 ? 1.08 : 1.25), 0, 2, '#ecfffd')
      }
      c.restore()
    }
  }
  c.restore()
}

export function gazeHit(c: Pen, b: BossMoment, from: Point, to: Point, age: number, fast: boolean) {
  const p = clamp(age / BOSS_IMPACT_MS)
  const color = irisColor(b.enraged)
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  c.save()
  c.globalAlpha *= 1 - p * p
  c.translate(from.x, from.y)
  c.rotate(Math.atan2(to.y - from.y, to.x - from.x))
  const width = fast ? 3 : 9 * (1 - p) + 2
  c.fillStyle = color + '56'
  c.fillRect(0, -width, length, width * 2)
  c.fillStyle = color
  c.fillRect(0, -width * 0.42, length, width * 0.84)
  c.fillStyle = '#f4ffff'
  c.fillRect(0, -1.4, length, 2.8)
  if (!fast) {
    for (let i = 0; i < 5; i++) {
      const d = length * ((p + i * 0.2) % 1)
      ring(c, d, 0, 4, width * 1.7, color, 1.6)
    }
  }
  glow(c, length, 0, 52, color, 1 - p)
  ring(c, length, 0, 12 + p * 38, 12 + p * 38, '#e0ffff', 2 * (1 - p))
  c.restore()
}

/** 织锦逐行抽丝，瞳孔则将整圈残片卷回中心。 */
export function unravel(
  c: Pen,
  dream: boolean,
  image: CanvasImageSource,
  src: { x: number; y: number; w: number; h: number },
  w: number,
  h: number,
  u: number,
) {
  c.save()
  c.translate(0, -h / 2)
  const rows = dream ? 32 : 12
  const cols = dream ? 1 : 18
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const lag = (j * 0.618 + i * 0.377) % 1
      const v = clamp((u - lag * 0.26) / 0.69)
      if (v >= 1) continue
      const x = w * (i / cols - 0.5)
      const y = h * (j / rows - 0.5)
      c.save()
      c.globalAlpha *= 1 - v
      if (dream) {
        const dir = j % 2 ? 1 : -1
        c.translate(x + dir * v * v * w * 0.67, y - h * v * lag * 0.47)
        c.scale(1, 1 - v)
        c.fillStyle = j % 3 ? blossom : silk
        c.fillRect(dir > 0 ? -w * v : w, 0, w * v, 2)
      } else {
        c.rotate(v * v * 4.5)
        c.scale(1 - v, 1 - v)
        c.translate(x, y)
      }
      c.drawImage(
        image,
        src.x + (i * src.w) / cols,
        src.y + (j * src.h) / rows,
        src.w / cols,
        src.h / rows,
        0,
        0,
        Math.ceil(w / cols),
        Math.ceil(h / rows),
      )
      c.restore()
    }
  }
  c.globalAlpha *= Math.sin(u * Math.PI)
  if (!dream) {
    const r = w * 0.42 * (1 - u)
    glow(c, 0, 0, r * 1.6, '#140529', 1)
    ring(c, 0, 0, r, r * 0.64, '#ff497b', 3)
    ring(c, 0, 0, r * 0.91, r * 0.58, '#97faff', 1.5)
  }
  for (let i = 0; i < 36; i++) {
    c.save()
    const a = i * 2.4 + u * (dream ? 0.55 : 6)
    const r = dream ? 0.08 + u * (0.25 + (i % 5) * 0.1) : (1 - u) * (0.3 + (i % 5) * 0.16)
    c.translate(Math.cos(a) * r * w, Math.sin(a) * r * h)
    c.rotate(a + u * 6)
    if (dream) petal(c, 9 + (i % 10), 4, i % 3 ? blossom : silk)
    else ray(c, 0, 0, r * 60, 0, 2, i % 3 ? '#9bfaff' : '#ff497b')
    c.restore()
  }
  c.restore()
}
