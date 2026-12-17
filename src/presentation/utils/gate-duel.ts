import type { BattleUnitRosterEntry } from '../../core/model/types.ts'
import type { DuelField } from '../../core/config/art.ts'
import type { BattleTimeline } from './battle-timeline.ts'
import type { GatePlan } from './gate-director.ts'
import { clamp, glow, label, PALETTE, ring, TAU } from './gate-effects.ts'
import { ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Unit = BattleUnitRosterEntry
type Star = NonNullable<NonNullable<BattleTimeline['duel']>['mvp']>
const blue = '#71ecf3',
  red = '#ff977a',
  gold = '#ffda88'
const ease = (n: number) => 1 - (1 - clamp(n)) ** 3
export const duelThemes = {
  arena: { title: '镜像试炼', foe: '镜像', color: red, horizon: 0.31 },
  ladder: { title: '三队天梯', foe: '投影', color: '#e5b3ff', horizon: 0.26 },
}

/** 为顶部的回合、技能条与中间对阵界线留白。双方均使用名册中的原始槽位。 */
export function duelPosition(u: Unit, w: number, h: number) {
  const row = Math.floor(u.slot / 3)
  const step = (h - 92 - 42) / 4
  const size = Math.max(1, Math.min(w * 0.284, step - 43))
  const x = w * (0.5 + ((u.slot % 3) - 1) * 0.302)
  const y = u.side === 'enemy' ? 84 + (2 - row) * step - 40 : h - 54 - (1 - row) * step
  return { x, y, size, height: size, minTop: y - step + 36 }
}

export function duelPhase(plan: GatePlan, t: number, fast: boolean) {
  const { tl, arrival } = plan
  const duel = tl.duel
  if (!duel || t >= tl.duration) return
  if (duel.mvp && t >= duel.mvp.at)
    return {
      kind: 'mvp' as const,
      p: fast ? 1 : (t - duel.mvp.at) / (tl.duration - duel.mvp.at),
      star: duel.mvp,
    }
  if (t >= duel.outro && tl.victoryAt === undefined)
    return {
      kind: 'defeat' as const,
      p: fast ? 1 : (t - duel.outro) / ((duel.mvp?.at ?? tl.duration) - duel.outro),
    }
  if (!fast && arrival && t < arrival.end) return { kind: 'faceoff' as const, p: t / arrival.end }
}

/** 两队从各自一侧踏入，失利时存活队员向后收阵。死亡单位只留下散开的阵位光点。 */
export function duelTravel(u: Unit, phase: ReturnType<typeof duelPhase>) {
  const sign = u.side === 'ally' ? 1 : -1
  const wait = Math.floor(u.slot / 3) * 0.065 + Math.abs((u.slot % 3) - 1) * 0.04
  if (phase?.kind === 'faceoff') {
    const p = clamp((phase.p - wait - (sign > 0 ? 0.04 : 0)) / 0.41)
    return { alpha: clamp(p * 5), dy: sign * (1 - ease(p)) * 0.25 }
  }
  if (phase?.kind === 'defeat' && sign > 0) {
    const p = clamp((phase.p - wait) / 0.68)
    return { alpha: 1 - p * p, dy: 0.12 * p * p }
  }
  return { alpha: 1, dy: 0 }
}

export function duelAtmosphere(c: Pen, field: DuelField, w: number, h: number, t: number, fast: boolean) {
  c.save()
  const mirror = field === 'arena'
  for (let i = 0; i < (fast ? 10 : 27); i++) {
    const p = (i * 0.417 + t * (0.00012 + (i % 3) * 0.000028)) % 1
    const x = ((i * 0.618 + Math.sin(p * 6 + i) * 0.04 + 1) % 1) * w
    const y = h * (mirror ? 1 - p : p)
    c.globalAlpha = Math.sin(Math.PI * p) * 0.74
    c.fillStyle = mirror ? (i % 2 ? red : blue) : gold
    c.fillRect(x, y, 2, 3)
    if (!mirror && i % 4 === 0) c.fillRect(x - 2, y + 1, 6, 1)
  }
  c.restore()
}

/** 两面战旗相向展开，等待阵位落定后向两侧收起。 */
export function faceoff(c: Pen, field: DuelField, w: number, h: number, p: number) {
  const y = h / 2 + 17
  const theme = duelThemes[field]
  c.save()
  c.translate(w / 2, y)
  const enter = ease((p - 0.11) / 0.24),
    exit = ease((p - 0.82) / 0.18)
  c.globalAlpha = enter * (1 - exit)
  c.rotate(-0.046)
  for (const sign of [-1, 1]) {
    c.save()
    const tint = sign < 0 ? blue : theme.color
    c.translate(sign * (1 - enter + exit) * w * 0.6, 0)
    const g = c.createLinearGradient(0, 0, sign * w * 0.5, 0)
    g.addColorStop(0, '#0a0c1b')
    g.addColorStop(0.67, sign < 0 ? '#134761fa' : '#662035fa')
    g.addColorStop(1, '#130c1a15')
    c.fillStyle = g
    c.fillRect(0, -21, sign * w * 0.54, 42)
    for (const s of [-1, 1]) ray(c, 0, 21 * s, sign * w * 0.5, 21 * s, 1, tint)
    label(c, sign < 0 ? '我 方' : Array.from(theme.foe).join(' '), sign * w * 0.271, 1, tint, 18)
    c.restore()
  }
  c.rotate(0.046)
  glow(c, 0, 0, w * 0.29, gold, 0.45)
  c.save()
  c.rotate(Math.PI / 4)
  c.fillStyle = '#291725'
  c.fillRect(-24, -24, 48, 48)
  c.strokeStyle = gold
  c.lineWidth = 1.8
  c.strokeRect(-24, -24, 48, 48)
  c.strokeRect(-21, -21, 42, 42)
  c.restore()
  label(c, '战', 0, 1, '#fff0b4', 26)
  c.restore()
}

export function retreat(
  c: Pen,
  w: number,
  h: number,
  p: number,
  team: Unit[],
  positions: Map<string, { x: number; y: number; size: number }>,
) {
  c.save()
  const g = c.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#0a0c181a')
  g.addColorStop(0.55, '#0e0c20c5')
  g.addColorStop(1, '#111427f0')
  c.globalAlpha = clamp(p * 3)
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  for (const u of team) {
    if (u.side !== 'ally') continue
    const { x, y, size } = positions.get(u.id)!
    const q = clamp((p - 0.038 * u.slot) / 0.8)
    c.globalAlpha = (1 - q) * 0.9
    ring(c, x, y, size * 0.41 * (1 - q), size * 0.06, blue, 2)
    for (let i = 0; i < 20; i++) {
      const a = (i * TAU) / 20
      const r = size * (0.3 + q * 0.47)
      c.fillStyle = i % 3 ? blue : '#fff5ce'
      c.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.23 - q * size * (0.55 + (i % 4) * 0.2), 3, 4)
    }
  }
  const show = ease((p - 0.13) / 0.34)
  c.globalAlpha = show
  c.translate(w / 2, h * 0.504 - 18 * (1 - show))
  const band = c.createLinearGradient(-w / 2, 0, w / 2, 0)
  band.addColorStop(0, '#1a142600')
  band.addColorStop(0.5, '#111326fa')
  band.addColorStop(1, '#1a142600')
  c.fillStyle = band
  c.fillRect(-w / 2, -39, w, 78)
  for (const sign of [-1, 1]) ray(c, -w * 0.39 * show, sign * 39, w * 0.39 * show, sign * 39, 1, '#b7cee0')
  label(c, '战 败', 0, 0, '#e1eaff', Math.round(w * 0.106))
  c.restore()
}

/** 战后定格使用原卡立绘，保留完整比例。光环、流星、题字和战绩分别按时间出现。 */
export function spotlight(
  c: Pen,
  w: number,
  h: number,
  star: Star,
  image: HTMLImageElement | undefined,
  p: number,
) {
  const { actor, damage, heal } = star
  const accent = PALETTE[actor.element]
  const enter = ease(p / 0.29)
  c.save()
  c.fillStyle = '#100f1b'
  c.fillRect(0, 0, w, h)
  c.globalAlpha = enter
  if (image) {
    const scale = Math.max(w / image.naturalWidth, (h * 0.72) / image.naturalHeight)
    const width = image.naturalWidth * scale,
      height = image.naturalHeight * scale
    c.imageSmoothingEnabled = true
    c.drawImage(image, (w - width) / 2 + (1 - enter) * w * 0.21, h * 0.068 - height * 0.035, width, height)
  }
  const shade = c.createLinearGradient(0, 0, 0, h)
  shade.addColorStop(0, '#080915')
  shade.addColorStop(0.19, '#18152711')
  shade.addColorStop(0.46, '#13132300')
  shade.addColorStop(0.76, '#14101dfc')
  shade.addColorStop(1, '#080915')
  c.fillStyle = shade
  c.fillRect(0, 0, w, h)
  const mid = h * 0.637
  glow(c, w * 0.5, mid, w * 0.57, accent, 0.23)
  for (let i = 0; i < 38; i++) {
    const q = (i * 0.47 + p * 0.55) % 1,
      x = w * ((i * 0.619) % 1)
    c.globalAlpha = enter * Math.sin(q * Math.PI) * 0.85
    c.fillStyle = i % 3 ? gold : '#ffffff'
    c.fillRect(x, h * (1 - q), 2 + (i % 2), 3 + (i % 2))
  }
  c.globalAlpha = enter
  c.translate(w / 2, mid + 24 * (1 - enter))
  for (const s of [-1, 1]) {
    ray(c, s * w * 0.19, 0, s * w * 0.45, 0, 1, gold)
    for (let i = 0; i < 3; i++) {
      c.save()
      c.translate(s * w * (0.19 + i * 0.032), 0)
      c.rotate(Math.PI / 4)
      c.fillStyle = gold
      c.fillRect(-3, -3, 6, 6)
      c.restore()
    }
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
  c.font = `italic 900 ${Math.floor(w * 0.125)}px Georgia,serif`
  const ink = c.createLinearGradient(0, -20, 0, 20)
  ink.addColorStop(0, '#fffbd7')
  ink.addColorStop(1, '#ecab42')
  c.lineWidth = 6
  c.strokeStyle = '#351c22'
  c.strokeText('MVP', 0, 0)
  c.fillStyle = ink
  c.fillText('MVP', 0, 0)
  c.globalAlpha = ease((p - 0.13) / 0.23)
  label(
    c,
    actor.name,
    0,
    h * 0.082,
    '#fff2d1',
    Math.floor(Math.min(w * 0.084, (w * 0.82) / actor.name.length)),
  )
  label(c, '我方英灵 · 伤害第一', 0, h * 0.138, gold, 14)
  c.globalAlpha = ease((p - 0.22) / 0.19)
  for (const [sign, caption, value] of [
    [-1, '造成伤害', damage],
    [1, '有效治疗', heal],
  ] as const) {
    label(c, caption, w * 0.213 * sign, h * 0.222, '#d1c3b9', 13)
    label(
      c,
      String(value),
      w * 0.213 * sign,
      h * 0.268,
      sign < 0 ? gold : blue,
      Math.min(24, Math.floor((w * 0.34) / String(value).length)),
    )
  }
  ray(c, 0, h * 0.21, 0, h * 0.29, 1, '#e8bf696e')
  c.restore()
}
