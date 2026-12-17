import type { gateDungeon } from '../../core/config/art.ts'
import { clamp, TAU, glow, ring, label } from './gate-effects.ts'
import { ray } from './gate-ultimate.ts'

type Field = NonNullable<ReturnType<typeof gateDungeon>>
type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }
const light = '#fff3cc'

/** 难度仅改变色调与粒子密度。场景标签使用关卡配置的完整名称。 */
export function dungeonWeather(c: Pen, d: Field, w: number, h: number, t: number, fast: boolean) {
  const { tint, weather, stage } = d
  const level = stage.difficulty === 'hard' ? 2 : stage.difficulty === 'normal' ? 1 : 0
  const count = fast ? 12 : 26 + level * 9
  c.save()
  if (level) {
    const g = c.createLinearGradient(0, 0, 0, h * 0.65)
    g.addColorStop(0, level === 2 ? '#42092d98' : '#15145277')
    g.addColorStop(0.76, tint + '1c')
    g.addColorStop(1, tint + '00')
    c.fillStyle = g
    c.fillRect(0, 0, w, h * 0.65)
  }
  for (let i = 0; i < count; i++) {
    const n = i % 3
    const u = (i * 0.391 + t * (weather === 'rain' ? 0.00074 : 0.000079) * (1 + n * 0.48)) % 1
    const up = weather === 'ember' || weather === 'gear' || weather === 'drop'
    const x = w * ((i * 0.618 + (weather === 'wind' || weather === 'dust' ? u : u * 0.1)) % 1)
    const y = h * (up ? 1 - u : u)
    const r = 1 + n
    c.globalAlpha = Math.sin(Math.PI * u) * 0.78
    c.fillStyle = tint
    switch (weather) {
      case 'rain':
      case 'star': {
        const dx = weather === 'star' ? -1 : 0.27
        ray(c, x, y, x + dx * r * 6, y - r * 7, 1, tint)
        if (weather === 'star') c.fillRect(x - 1, y - 1, 3, 3)
        break
      }
      case 'leaf':
      case 'petal': {
        c.save()
        c.translate(x + Math.sin(i + u * 9) * 14, y)
        c.rotate(i + u * 6)
        c.fillRect(-r, -r * 0.5, 2 * r, r)
        c.fillRect(0, -r, 1.6 * r, r)
        c.restore()
        break
      }
      case 'drop':
        if (i % 3 === 0) ring(c, x, h * (0.47 + 0.49 * ((i * 0.715) % 1)), 3 + u * 19, 1 + u * 4, tint, 1)
        else ring(c, x, y, r, r, tint)
        break
      case 'gear':
        if (i % 4 === 0) {
          const a = t * 0.001 + i
          ring(c, x, y, r * 3, r * 3, tint, 1.4)
          for (let j = 0; j < 8; j++)
            c.fillRect(
              x + Math.cos(a + (j * TAU) / 8) * r * 3 - 1,
              y + Math.sin(a + (j * TAU) / 8) * r * 3 - 1,
              2,
              2,
            )
          break
        }
        c.fillRect(x, y, r, r)
        break
      case 'wind':
      case 'dust':
        ray(c, x, y, x + r * 7, y - r * 0.65, 1, tint)
        break
      case 'glint':
        c.fillRect(x - r, y, r * 2, 1)
        c.fillRect(x, y - r * 1.6, 1, r * 3.2)
        break
      default:
        c.fillRect(x + Math.sin(u * 8 + i) * 6, y, r, r + (weather === 'ember' ? 2 : 0))
    }
  }
  c.restore()
}

export function dungeonName(c: Pen, d: Field, w: number) {
  const text = d.stage.name
  const size = Math.min(14, Math.floor((w - 150) / text.length))
  label(c, text, w / 2, 24, d.tint, Math.max(10, size))
}

export function dungeonBolt(c: Pen, d: Field, from: Point, to: Point, p: number) {
  const x = from.x + (to.x - from.x) * p
  const y = from.y + (to.y - from.y) * p - Math.sin(Math.PI * p) * 46
  c.save()
  c.globalAlpha = clamp(p * 9)
  for (let j = 1; j <= 6; j++) {
    const q = clamp(p - j * 0.031)
    c.fillStyle = d.tint
    c.globalAlpha *= 0.79
    c.fillRect(
      from.x + (to.x - from.x) * q,
      from.y + (to.y - from.y) * q - Math.sin(Math.PI * q) * 46,
      7 - j,
      7 - j,
    )
  }
  c.globalAlpha = 1
  glow(c, x, y, 21, d.tint, 0.93)
  c.translate(x, y)
  c.rotate(p * TAU)
  c.fillStyle = light
  c.fillRect(-4, -4, 8, 8)
  c.strokeStyle = d.tint
  c.strokeRect(-7, -7, 14, 14)
  c.restore()
}
