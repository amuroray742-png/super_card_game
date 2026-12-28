import { GATE_ULTIMATE_ART } from '../../core/config/art.ts'
import type { PartnerMotif } from '../../core/config/partners.ts'
import type { PartnerCue } from './gate-ensemble.ts'
import { clamp, glow, label, ring, TAU } from './gate-effects.ts'
import { accents, ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }

const ink: Record<PartnerMotif, string> = {
  break: '#ff9654',
  encircle: '#ffce53',
  sight: '#77eaff',
  print: '#ca96ff',
  triage: '#73ffd2',
  defend: '#7dbdff',
  ride: '#ffac52',
  interrupt: '#c3deff',
  divert: '#66deff',
  command: '#ffe690',
  exploit: '#ff766c',
  aid: '#9bff88',
}

export function landing(c: Pen, x: number, y: number, size: number, p: number, tint: string) {
  if (p <= 0 || p >= 1) return
  c.save()
  c.translate(x, y - 3)
  c.globalAlpha *= (1 - p) ** 2
  const r = size * (0.14 + 0.46 * p)
  ring(c, 0, 0, r, 0.16 * r, tint, 2)
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8
    const dx = Math.cos(a) * r,
      dy = Math.sin(a) * r * 0.14
    ray(c, dx * 0.52, dy * 0.52, dx, dy - size * p * (i % 2 ? 0.16 : 0.52), 1.85, tint)
  }
  c.restore()
}

/** 两条弧线只在羁绊事件内汇合。伤害、治疗、护盾的数字和打击仍由各自的事件单独触发。 */
export function partnerTrails(
  c: Pen,
  cue: PartnerCue,
  p: number,
  centers: Map<string, Point>,
  fast: boolean,
) {
  const target = centers.get(cue.target.id)
  if (!target) return
  const tint = ink[cue.motif]
  c.save()
  c.globalAlpha *= clamp(p * 9) * clamp((1 - p) * 10)
  c.globalCompositeOperation = 'lighter'
  for (const [i, participant] of [cue.actor, cue.partner].entries()) {
    const point = centers.get(participant.id)
    if (!point) continue
    const side = i ? 1 : -1
    const color = accents[cue.keys[i]][0]
    ring(c, point.x, point.y + 12, 24, 10, color, 1.7)
    if (fast) continue
    const dx = target.x - point.x,
      dy = target.y - point.y
    const reach = clamp((p - 0.26) / 0.58)
    const bend = side * Math.min(64, 24 + Math.abs(dy) * 0.17)
    const x = (u: number) => point.x + dx * u + bend * 4 * u * (1 - u)
    const y = (u: number) => point.y + dy * u - 4 * u * (1 - u) * (point === target ? 66 : 34)
    if (reach <= 0) continue
    for (let j = 0; j < 2; j++) {
      c.beginPath()
      for (let n = 0; n <= 18; n++) {
        const u = reach * (n / 18)
        c.lineTo(x(u), y(u))
      }
      c.strokeStyle = j ? '#ffecc5' : color + '99'
      c.lineWidth = j ? 1.3 : 4
      c.stroke()
    }
    glow(c, x(reach), y(reach), 16, color, 0.87)
  }
  const rise = clamp((p - 0.54) / 0.37)
  if (rise > 0) {
    c.translate(target.x, target.y)
    c.globalAlpha *= rise
    const r = 20 + rise * 16
    ring(c, 0, 0, r, r, tint, 1.65)
    if (!fast)
      switch (cue.motif) {
        case 'break':
        case 'exploit':
        case 'ride':
          c.rotate(cue.motif === 'break' ? 0 : cue.motif === 'ride' ? 0.74 : -0.74)
          for (const s of [-1, 1]) ray(c, s * r * 0.55, -r, s * 4, r, 4, tint)
          break
        case 'sight':
        case 'encircle':
        case 'print':
          c.rotate(cue.motif === 'print' ? Math.PI / 4 : 0)
          if (cue.motif === 'print') {
            c.strokeStyle = tint
            c.lineWidth = 2
            c.strokeRect(-21, -21, 42, 42)
          }
          for (let i = 0; i < 4; i++) {
            c.rotate(TAU / 4)
            ray(c, r * 1.42, 0, r * 0.38, 0, cue.motif === 'encircle' ? 6 : 2, tint)
          }
          break
        case 'triage':
        case 'aid':
        case 'divert':
          for (let i = 0; i < (cue.motif === 'aid' ? 6 : 4); i++) {
            c.rotate(TAU / (cue.motif === 'aid' ? 6 : 4))
            ray(c, 0, 0, r * 0.79, 0, 5, tint)
          }
          if (cue.motif === 'divert') ring(c, 0, 0, r * 1.3, 9, tint, 2)
          break
        case 'defend':
        case 'interrupt':
        case 'command':
          for (let j = 0; j < 3; j++) {
            const y = 12 - j * 10 - 8 * rise
            for (const s of [-1, 1]) ray(c, 0, y, s * 23, y + (cue.motif === 'defend' ? -12 : 12), 3, tint)
          }
          if (cue.motif === 'interrupt') ring(c, 0, 0, r * 1.17, r * 1.17, tint, 2)
      }
  }
  c.restore()
}

/** 左右画面各取自己的高清立绘裁框。标题居中，队员名固定在各自一侧。 */
export function drawDuet(
  c: Pen,
  cue: PartnerCue,
  p: number,
  w: number,
  h: number,
  images: Map<string, HTMLImageElement>,
) {
  if (p >= 0.76) return
  const light = ink[cue.motif]
  const reveal = 1 - (1 - clamp(p / 0.26)) ** 3
  const exit = clamp((p - 0.54) / 0.22) ** 2
  const half = Math.min(h * 0.127, w * 0.269)
  const travel = (1 - reveal + exit) * w * 0.38
  const mid = h * 0.397
  c.save()
  c.globalAlpha *= clamp(p * 10) * (1 - exit)
  c.fillStyle = '#08091c77'
  c.fillRect(0, 0, w, h)
  c.translate(w / 2, mid)
  c.rotate(-0.056)
  for (let i = 0; i < 2; i++) {
    const src = GATE_ULTIMATE_ART[cue.keys[i]]
    const img = images.get(src.path)
    if (!img) continue
    const s = i ? 1 : -1
    const [tint, dark] = accents[cue.keys[i]]
    c.save()
    c.translate(travel * s, 0)
    c.beginPath()
    c.moveTo(w * 0.055, -half)
    c.lineTo(s * w * 0.58, -half)
    c.lineTo(s * w * 0.58, half)
    c.lineTo(-w * 0.055, half)
    c.closePath()
    c.clip()
    const g = c.createLinearGradient(0, 0, s * w * 0.5, 0)
    g.addColorStop(0, '#0b0b1d')
    g.addColorStop(0.63, dark)
    g.addColorStop(1, tint)
    c.fillStyle = g
    c.fillRect(-w, -half, 2 * w, 2 * half)
    for (let j = 0; j < 12; j++)
      ray(c, s * w * 0.56, half * Math.sin(j * 2.72), s * w * 0.13, 0, 1.9, tint + '9c')
    const width = w * (0.64 + 0.046 * p)
    c.imageSmoothingEnabled = true
    c.drawImage(
      img,
      src.x,
      0,
      src.width,
      src.height,
      s * w * 0.264 - width / 2,
      -half - w * 0.024,
      width,
      (width * src.height) / src.width,
    )
    c.fillStyle = '#110c19dc'
    c.fillRect(-w, half - 25, 2 * w, 25)
    label(
      c,
      i ? cue.partner.name : cue.actor.name,
      s * w * 0.285,
      half - 12,
      '#fff0bc',
      Math.min(15, Math.floor(w * 0.048)),
    )
    c.restore()
  }
  for (const s of [-1, 1]) ray(c, -s * w * 0.58, s * half, s * w * 0.58, s * half, 2.4, light)
  ray(c, w * 0.055, -half - 9, -w * 0.055, half + 9, 2.5, '#fff3c4')
  c.globalAlpha *= clamp((p - 0.085) * 8)
  const r = Math.min(40, w * 0.117)
  c.rotate(0.056)
  c.fillStyle = '#120d1cf2'
  c.beginPath()
  c.moveTo(0, -r * 1.27)
  c.lineTo(r, 0)
  c.lineTo(0, r * 1.27)
  c.lineTo(-r, 0)
  c.closePath()
  c.fill()
  c.lineWidth = 1.8
  c.strokeStyle = light
  c.stroke()
  label(c, cue.name, 0, 0, light, Math.round(r * 0.61))
  c.restore()
}
