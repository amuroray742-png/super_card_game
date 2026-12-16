import type { GateStyle } from '../../core/config/art.ts'
import type { BossMoment } from './gate-boss.ts'
import { clamp, glow, ring, TAU } from './gate-effects.ts'
import { ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const gold = '#ffc761'
const white = '#fffbd2'
const coral = '#ff6747'

function glint(c: Pen, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(x, y - r)
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    c.lineTo(x + (Math.cos(a) + Math.sin(a)) * r * 0.21, y + (Math.sin(a) - Math.cos(a)) * r * 0.21)
    c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
  }
  c.closePath()
  c.fill()
}

export function meteorShower(c: Pen, w: number, h: number, t: number, fast: boolean) {
  c.save()
  for (let i = 0; i < (fast ? 3 : 9); i++) {
    const u = (i * 0.381 + t * (0.00027 + (i % 3) * 0.00009)) % 1
    const x = w * (0.22 + ((i * 0.724) % 1) - 0.59 * u)
    const y = h * (0.04 + 0.37 * u)
    const length = ((i % 3) + 1) * 13
    c.globalAlpha = Math.sin(u * Math.PI) ** 2
    ray(c, x, y, x + length, y - length, i % 2 ? 1.6 : 1, gold)
    glint(c, x, y, 3.7, white)
  }
  for (let i = 0; i < (fast ? 9 : 27); i++) {
    const q = (t * 0.00022 + i * 0.42) % 1
    c.globalAlpha = Math.sin(Math.PI * q) * 0.64
    c.fillStyle = i % 4 ? gold : white
    c.fillRect(Math.round(((i * 0.618 + q * 0.05) % 1) * w), Math.round(h * (1 - q * 0.61)), 2, 2)
  }
  c.restore()
}

/** 从星核飞出的陨火沿抛物线落向这次真实命中的位置，镜面法术沿弧线反射。 */
export function starBolt(c: Pen, style: GateStyle, from: Point, to: Point, p: number) {
  const boss = style === 'quake'
  const mirror = style === 'scroll'
  const color = mirror ? '#ae9bff' : coral
  const r = boss ? 16 : 10
  const dx = to.x - from.x
  const dy = to.y - from.y
  const arc = mirror ? -64 : dx < 0 ? -38 : 38
  const x = from.x + dx * p + 4 * arc * p * (1 - p)
  const y = from.y + dy * p * p
  c.save()
  c.translate(x, y)
  c.rotate(Math.atan2(2 * dy * p, dx + 4 * arc * (1 - 2 * p)))
  glow(c, 0, 0, r * 2.7, color, 0.94)
  const trail = r * Math.min(5, p * 14)
  for (let j = -1; j <= 1; j++)
    ray(c, 0, r * j * 0.35, -trail * (1 - Math.abs(j) * 0.36), j * r, j ? 3 : 7, j ? color : gold)
  if (mirror) ring(c, 0, 0, r * 0.68, r * 1.7, '#d7c1ff', 2)
  glint(c, 0, 0, r * 1.35, gold)
  glint(c, 0, 0, r, white)
  c.restore()
}

/** 观星台的浑仪。入场时两道斜轨并拢，幻象消散时向外张开。 */
export function astralHalo(c: Pen, b: BossMoment, size: number, t: number, fast: boolean) {
  const arriving = b.phase === 'arrival'
  const falling = b.phase === 'fall'
  const power = arriving || falling ? Math.sin(Math.PI * b.p) : 0
  const r = size * (0.36 + (arriving ? 0.19 * (1 - b.p) : falling ? 0.32 * b.p : 0))
  c.translate(0, -size * 0.32)
  if (!fast && (power || b.shield)) glow(c, 0, 0, size * 0.59, coral, 0.24 + 0.53 * power)
  c.globalAlpha *= falling ? 1 - b.p : 0.47 + power * 0.53
  for (const side of [-1, 1]) {
    c.save()
    c.rotate(side * (0.27 + 0.16 * Math.sin(t / 1400) + power * 0.49))
    ring(c, 0, 0, r * 1.32, r * 0.62, gold, 1.5)
    const a = (side * t) / 690
    glint(c, Math.cos(a) * r * 1.32, Math.sin(a) * r * 0.62, 8, white)
    c.restore()
  }
  if (fast || !power) return
  c.globalAlpha *= power
  for (let i = 0; i < 18; i++) {
    c.rotate(TAU / 18)
    const orbit = size * (0.34 + 0.38 * ((i * 0.38 + (falling ? b.p : 1 - b.p)) % 1))
    ray(c, orbit, 0, orbit + size * 0.21, 0, i % 3 ? 1 : 3, i % 2 ? gold : white)
  }
}

/** 十二枚星位从当前盾量取得亮度与点亮数。破盾后各碎片带切向速度飞出并下坠。 */
export function astralWard(c: Pen, b: BossMoment, size: number, t: number, fast: boolean) {
  const broken = b.phase === 'break'
  const p = broken ? b.p : 0
  const raise = b.cue?.kind === 'guard' ? 1 - (1 - b.p) ** 3 : 1
  const r = size * 0.304 * (0.36 + 0.64 * raise)
  const flash = broken ? 1 - p : b.absorption
  const lit = Math.ceil(12 * b.shieldRatio)
  c.globalAlpha *= 1 - p * p
  c.rotate((broken ? b.cue!.at : t) * 0.00039)
  if (!broken) {
    ring(c, 0, 0, r * 1.05, r * 1.05, '#ffce73c4', 1)
    ring(c, 0, 0, r * 0.91, r * 0.91, '#fff2ab9a', 1)
    c.beginPath()
    c.arc(0, 0, r * 1.05, -Math.PI / 2, TAU * b.shieldRatio - Math.PI / 2)
    c.strokeStyle = white
    c.lineWidth = 3.2
    c.stroke()
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * TAU) / 12 - Math.PI / 2
    const drift = Math.sin(i * 17)
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    const litColor = i < lit || broken
    c.save()
    if (!broken && !fast && litColor) {
      const end = a + (TAU * 5) / 12
      ray(c, x, y, r * Math.cos(end), r * Math.sin(end), 1.1, '#ffdb7e87')
    }
    c.translate(x * (1 + p) - y * p * drift, y * (1 + p) + x * p * drift + size * p * (0.7 * p - 0.2))
    c.rotate(a + p * (3 + 7 * drift))
    c.scale(1 - p * 0.5, 1 - p * 0.5)
    c.beginPath()
    c.moveTo(-r * 0.13, 0)
    c.lineTo(0, -r * 0.066)
    c.lineTo(r * 0.17, 0)
    c.lineTo(0, r * 0.066)
    c.closePath()
    c.fillStyle = litColor ? gold : '#42244c'
    c.fill()
    c.strokeStyle = litColor ? white : '#cb9553'
    c.lineWidth = 1.4
    c.stroke()
    if (litColor) glint(c, 0, 0, r * 0.077, white)
    if (broken && !fast) {
      ray(c, 0, 0, -r * 0.34, 0, 2, gold)
      glint(c, -r * 0.27, r * 0.18, 5, white)
    }
    c.restore()
  }
  if (flash) {
    glow(c, 0, 0, r * 1.25, gold, flash * 0.66)
    ring(c, 0, 0, r * (1.65 - flash), r * (1.65 - flash), white, 2 * flash)
  }
}

/** 退场帧依次崩落，碎光在空中连回北斗七星。原点在脚底。 */
const dipper = [
  [-0.37, -0.63],
  [-0.24, -0.69],
  [-0.1, -0.58],
  [0.02, -0.52],
  [0.27, -0.61],
  [0.22, -0.38],
  [0.07, -0.34],
] as const
export function scatterStars(
  c: Pen,
  sheet: CanvasImageSource,
  src: { x: number; y: number; w: number; h: number },
  w: number,
  h: number,
  u: number,
) {
  const cols = 12,
    rows = 6
  for (let i = 0; i < cols * rows; i++) {
    const col = i % cols,
      row = Math.floor(i / cols)
    const lag = (i * 0.618) % 1
    const p = clamp((u - (1 - row / rows) * 0.18 - lag * 0.09) / 0.52)
    if (p >= 1) continue
    const x = w * ((col + 0.5) / cols - 0.5),
      y = h * ((row + 0.5) / rows - 1)
    c.save()
    c.translate(x * (1 + p * 0.95) + w * p * (lag - 0.5) * 0.26, y + h * p * (p * 0.89 - 0.34 - lag * 0.37))
    c.rotate((lag - 0.5) * p * 9)
    const dw = (w / cols) * (1 - p) + 0.6,
      dh = (h / rows) * (1 - p) + 0.6
    c.globalAlpha *= 1 - p * p
    c.drawImage(
      sheet,
      src.x + (col * src.w) / cols,
      src.y + (row * src.h) / rows,
      src.w / cols,
      src.h / rows,
      -dw / 2,
      -dh / 2,
      dw,
      dh,
    )
    if (p > 0.12) glint(c, 0, 0, 6 * Math.sin(p * Math.PI), i % 3 ? gold : white)
    c.restore()
  }
  for (let i = 0; i < dipper.length; i++) {
    const p = clamp((u - 0.26 - i * 0.047) / 0.13)
    if (!p) continue
    const x = dipper[i][0] * w,
      y = dipper[i][1] * h
    if (i > 0) {
      const sx = dipper[i - 1][0] * w,
        sy = dipper[i - 1][1] * h
      ray(c, sx, sy, sx + (x - sx) * p, sy + (y - sy) * p, 1.8, gold)
    }
    if (i === 6) ray(c, x, y, dipper[3][0] * w, dipper[3][1] * h, 1.8, gold)
    glow(c, x, y, w * 0.082, gold, p)
    glint(c, x, y, w * 0.036 * p, white)
  }
}
