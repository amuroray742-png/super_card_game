import type { Cast } from './gate-director.ts'
import { TAU, clamp, glow } from './gate-effects.ts'
import { accents, sigil } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Ultimate = NonNullable<Cast['ultimate']>
const ease = (v: number) => 1 - (1 - clamp(v)) ** 3
const face = '"STKaiti","KaiTi","Kaiti SC","Songti SC","SimSun",serif'

/** 笔锋上下边缘按笔触方向收窄，所有纹理都由索引确定。 */
function brush(c: Pen, w: number, h: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(-w * 0.63, -h * 0.12)
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 80; i++) {
      const x = (i / 80 - 0.5) * -side
      const noise = Math.sin(i * 75.2 + side) * 0.04 + Math.cos(i * 38 + side) * 0.035
      c.lineTo(w * x, h * side * (0.45 + noise - x * x * 0.95))
    }
  }
  c.closePath()
  c.fill()
  for (let i = 0; i < 17; i++) {
    const x = w * Math.sin(i * 17) * 0.44
    const y = h * (i % 2 ? 1 : -1) * (0.44 + 0.09 * Math.cos(13 * i))
    c.fillRect(x, y, w * 0.33, 0.5 + (i % 3))
  }
}

/** 书法题字：上方一行小字，正中大字，右侧一枚印章。 */
export function lettering(
  c: Pen,
  w: number,
  { accent, over, title, seal }: { accent: string; over: string; title: string; seal: string },
  p: number,
) {
  c.save()
  c.rotate(-0.074)
  c.translate(w * (1 - ease((p - 0.08) / 0.22)) * 0.55, 0)
  c.globalAlpha *= clamp((p - 0.09) * 9)
  brush(c, w * 1.25, w * 0.34, '#0b0a10f2')
  c.fillStyle = accent
  c.fillRect(-w * 0.45, w * 0.129, w * 0.86, 1.2)
  c.font = 'bold ' + Math.round(w * 0.058) + 'px ' + face
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const n = Array.from(over).join(' ')
  const nameW = c.measureText(n).width
  c.fillStyle = '#171119'
  c.fillRect(-nameW / 2 - 12, -w * 0.26, nameW + 24, w * 0.095)
  c.fillStyle = '#ffdb8f'
  c.fillText(n, 0, -w * 0.21)
  for (const sign of [1, -1]) {
    c.save()
    c.scale(sign, 1)
    c.fillRect(nameW / 2 + 5, -w * 0.21, w * 0.14, 1)
    c.translate(nameW / 2 + w * 0.16, -w * 0.21)
    c.rotate(Math.PI / 4)
    c.fillRect(-3, -3, 6, 6)
    c.restore()
  }
  const glyphs = Array.from(title)
  const size = w * Math.min(0.188, 0.745 / glyphs.length)
  const gold = c.createLinearGradient(0, -size * 0.52, 0, size * 0.5)
  gold.addColorStop(0, '#fff6be')
  gold.addColorStop(0.45, '#fffff3')
  gold.addColorStop(0.9, '#f2bc54')
  gold.addColorStop(1, '#c77d23')
  c.font = '900 ' + Math.round(size) + 'px ' + face
  c.lineJoin = 'round'
  c.strokeStyle = '#241225'
  c.lineWidth = 4
  c.fillStyle = gold
  glyphs.forEach((char, i) => {
    c.save()
    const show = ease((p - 0.1 - i * 0.027) / 0.19)
    c.globalAlpha *= show
    c.translate((i + 0.5 - glyphs.length / 2) * size * 0.99 - w * 0.04, (1 - show) * size * 0.48)
    c.transform(1, 0, -0.13, 1, 0, 0)
    c.rotate(0.035 * Math.sin(i * 23))
    c.strokeText(char, 0, 1)
    c.fillText(char, 0, 1)
    c.restore()
  })
  c.translate((size * glyphs.length) / 2 + w * 0.018, -w * 0.062)
  c.fillStyle = '#a71e18'
  const stamp = Array.from(seal)
  const sealH = w * (0.02 + 0.045 * stamp.length)
  c.fillRect(-w * 0.034, -3, w * 0.068, sealH)
  c.lineWidth = 1
  c.strokeStyle = '#ffce87'
  c.strokeRect(-w * 0.031, -2, w * 0.062, sealH - w * 0.006)
  c.font = 'bold ' + Math.round(w * 0.043) + 'px ' + face
  c.fillStyle = '#fff2c1'
  stamp.forEach((s, i) => c.fillText(s, 0, w * (0.023 + 0.045 * i)))
  c.restore()
}

/** 立绘、光轮、笔触与技能名分层推进。退场完成后再让出战场给像素角色。 */
export function drawCutin(c: Pen, w: number, h: number, ult: Ultimate, p: number, image?: HTMLImageElement) {
  const style = ult.technique ?? ult.style
  const [light, dark] = accents[style]
  const enter = ease(p / 0.23)
  const exit = clamp((p - 0.81) / 0.19) ** 2
  const mid = h * 0.48
  const titleY = mid + w * 0.39
  const side = ['standard', 'coil', 'scroll', 'dragon', 'woodbird', 'trigram'].includes(style) ? -1 : 1
  c.save()
  c.globalAlpha *= clamp(p * 10) * (1 - exit)
  c.fillStyle = '#080916f0'
  c.fillRect(0, 0, w, h)
  c.beginPath()
  const span = Math.min(h * 0.45, w * 0.87) * enter * (1 - exit)
  c.moveTo(0, mid - span + w * 0.09)
  c.lineTo(w, mid - span - w * 0.09)
  c.lineTo(w, mid + span - w * 0.09)
  c.lineTo(0, mid + span + w * 0.09)
  c.closePath()
  c.clip()
  const gradient = c.createRadialGradient(w * 0.5, mid - w * 0.15, 0, w * 0.5, mid, w * 0.86)
  gradient.addColorStop(0, light)
  gradient.addColorStop(0.57, dark)
  gradient.addColorStop(1, '#080914')
  c.fillStyle = gradient
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate(w / 2, mid - w * 0.12)
  c.globalAlpha *= 0.76
  sigil(c, style, w * (0.49 - 0.065 * enter + 0.05 * p), side * (p * 0.83 + enter * 0.52))
  for (let i = 0; i < 64; i++) {
    c.rotate(TAU / 64)
    const r = w * (0.35 + ((i * 0.693 + p * 0.83) % 1) * 0.52)
    c.fillStyle = i % 4 ? '#fff0a848' : light + 'ac'
    c.fillRect(r, 0, 0.37 * w, 0.5 + (i % 4) * 0.52)
  }
  c.restore()
  if (image) {
    const src = ult.art
    const width = w * (1.06 + p * 0.075)
    const x = (w - width) * 0.5 + side * w * (-0.58 * (1 - enter) + 0.27 * exit)
    const y = mid - w * 0.635 - w * p * 0.035
    c.imageSmoothingEnabled = true
    if ('x' in src) {
      c.drawImage(image, src.x, 0, src.width, src.height, x, y, width, (width * src.height) / src.width)
    } else {
      // 原卡有完整背景，用斜切金边与暗角连接法阵，保留人物比例。
      const height = (width * image.naturalHeight) / image.naturalWidth
      c.save()
      c.beginPath()
      c.moveTo(x, y + width * 0.12)
      c.lineTo(x + width, y)
      c.lineTo(x + width, y + height - width * 0.12)
      c.lineTo(x, y + height)
      c.closePath()
      c.clip()
      c.drawImage(image, x, y, width, height)
      const edge = c.createRadialGradient(w / 2, mid - w * 0.15, w * 0.24, w / 2, mid, w * 0.75)
      edge.addColorStop(0, '#070a1500')
      edge.addColorStop(1, dark + 'ea')
      c.fillStyle = edge
      c.fillRect(x, y, width, height)
      c.strokeStyle = '#ffdc91'
      c.lineWidth = 4
      c.stroke()
      c.restore()
    }
  }
  const fade = c.createLinearGradient(0, titleY - w * 0.22, 0, titleY + w * 0.31)
  fade.addColorStop(0, '#09071500')
  fade.addColorStop(1, '#090715')
  c.fillStyle = fade
  c.fillRect(0, titleY - w * 0.22, w, h)
  for (let i = 0; i < 32; i++) {
    const x = w * ((i * 0.781 + p * 0.19) % 1)
    const y = mid + w * (0.86 - ((i * 0.67 + p * 1.19) % 1.69))
    if (Math.abs(x - w * 0.5) < w * 0.24 && y < mid) continue
    c.save()
    c.translate(x, y)
    c.rotate(p * 5 + i)
    c.fillStyle = i % 2 ? light : '#fff4b9'
    if (i % 7 === 0) glow(c, 0, 0, 12, light, 0.8)
    c.fillRect(-1, -1, 2 + (i % 4), 2 + (i % 3))
    c.restore()
  }
  c.save()
  c.translate(w / 2, titleY)
  lettering(c, w, { accent: light, over: ult.actor.name, title: ult.name, seal: '终结技' }, p)
  c.restore()
  c.translate(w / 2, mid)
  c.rotate(-Math.atan(0.18))
  c.fillStyle = '#ffdb86'
  for (const sign of [-1, 1]) {
    c.fillRect(-w, sign * span * 0.983 - 2, w * 2, 3)
    c.fillRect(-w, sign * (span * 0.983 - 7), w * 2, 0.8)
  }
  c.restore()
}
