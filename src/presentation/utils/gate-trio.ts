import { GATE_FACE_X, GATE_ULTIMATE_ART, gateSprite, type GateStyle, type GateTechnique } from '../../core/config/art.ts'
import { TRIOS, type TrioDef } from '../../core/config/trios.ts'
import type { BattleUnitRosterEntry, CloseupMode, TrioId } from '../../core/model/types.ts'
import { EVENT_DURATION, startedCount, type BattleTimeline } from './battle-timeline.ts'
import { lettering } from './gate-cutin.ts'
import { clamp, glow, label, ring, TAU } from './gate-effects.ts'
import { accents, ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }

export interface TrioCue {
  at: number
  /** 三人特写到这一刻结束，随后依次出手 */
  cut: number
  end: number
  trio: TrioDef
  actors: BattleUnitRosterEntry[]
  keys: (GateStyle | GateTechnique)[]
  hits: { at: number; actor: BattleUnitRosterEntry; target: BattleUnitRosterEntry }[]
  /** 立绘没载入时只演战场上的动作 */
  wide: boolean
}

const AFTERGLOW = 640
/** 出手前冲过去的时间，打中后退回来的时间 */
const RUSH = 170
const RETURN = 230
export const TRIO_FACTOR = 6
const TINT: Record<TrioId, [string, string]> = {
  hongmen: ['#ff8f6b', '#4a1016'],
  chibi: ['#ffa23f', '#5a1a08'],
  mobei: ['#ffd98c', '#4a3315'],
  shuhan: ['#7dffb8', '#0c3b2a'],
  xila: ['#d8e8ff', '#26345c'],
  tianwen: ['#a9c4ff', '#131a48'],
}

/** 战报里的宣告条目与随后三人的伤害组成一次合击。 */
export function planTrios(tl: BattleTimeline): TrioCue[] {
  const roster = new Map(tl.roster.map((u) => [u.id, u]))
  const cues: TrioCue[] = []
  for (const { entry: e, at } of tl.events) {
    if (!e.trio) continue
    if (e.kind === 'tactic') {
      const trio = TRIOS[e.trio]
      const actors = trio.members.flatMap((id) => roster.get(id) ?? [])
      const keys = actors.flatMap((u) => gateSprite(u)?.splash ?? [])
      const cut = at + EVENT_DURATION.tactic
      cues.push({ at, cut, end: cut, trio, actors, keys, hits: [], wide: keys.length < 3 })
      continue
    }
    const actor = roster.get(e.actorId)
    const target = roster.get(e.targetId)
    const cue = cues[cues.length - 1]
    if (!cue || !actor || !target || e.amount <= 0) continue
    cue.hits.push({ at, actor, target })
    cue.end = at + AFTERGLOW
  }
  return cues
}

export function trioAt(cues: readonly TrioCue[], t: number) {
  const cue = cues[startedCount(cues, t) - 1]
  return cue && t < cue.end ? cue : undefined
}

export function fullTrio(cue: TrioCue, mode: CloseupMode, speed: number) {
  return !cue.wide && speed <= 2 && mode !== 'off'
}

/** 轮到自己时冲向目标，打完退回。远程的人只踏前一步。 */
export function trioRush(cue: TrioCue, unit: BattleUnitRosterEntry, t: number, at: (id: string) => Point) {
  const hit = cue.hits.find((h) => h.actor === unit && t > h.at - RUSH && t < h.at + RETURN)
  if (!hit) return
  const p = t < hit.at ? (1 - (hit.at - t) / RUSH) ** 2 : (1 - (t - hit.at) / RETURN) ** 1.5
  const reach = p * (gateSprite(unit)?.melee ? 0.62 : 0.16)
  const from = at(unit.id)
  const to = at(hit.target.id)
  return { x: (to.x - from.x) * reach, y: (to.y - from.y) * reach }
}

/** 出手的轨迹，以及最后一击落下后在目标身上炸开的纹样。 */
export function drawTrio(
  c: Pen,
  cue: TrioCue,
  t: number,
  centers: ReadonlyMap<string, Point>,
  size: (id: string) => number,
  fast: boolean,
) {
  const [tint] = TINT[cue.trio.id]
  c.save()
  c.globalCompositeOperation = 'lighter'
  if (t < cue.cut) {
    const p = (t - cue.at) / (cue.cut - cue.at)
    c.globalAlpha *= clamp(p * 6)
    for (const u of cue.actors) {
      const from = centers.get(u.id)
      if (!from) continue
      glow(c, from.x, from.y, 44, tint, 0.55)
      ring(c, from.x, from.y + 14, 26, 10, tint, 2)
    }
    c.restore()
    return
  }
  const last = new Map(cue.hits.map((h) => [h.target.id, h.at]))
  for (const { at, actor, target } of cue.hits) {
    const from = centers.get(actor.id)
    const to = centers.get(target.id)
    if (!from || !to || fast) continue
    const p = (t - at + RUSH) / RUSH
    if (p > 0 && p < 1.5) {
      const head = clamp(p)
      const tail = clamp(p * 1.4 - 0.7)
      const color = accents[gateSprite(actor)?.splash ?? 'ink'][0]
      const x = (k: number) => from.x + (to.x - from.x) * k
      const y = (k: number) => from.y + (to.y - from.y) * k
      ray(c, x(head), y(head), x(tail), y(tail), 9, color)
      ray(c, x(head), y(head), x(tail), y(tail), 3.5, '#fffbe9')
      glow(c, x(head), y(head), 22, color, 0.9)
    }
  }
  for (const [id, at] of last) {
    const to = centers.get(id)
    const p = (t - at) / AFTERGLOW
    if (!to || p < 0 || p >= 1) continue
    const r = Math.max(44, Math.min(118, size(id) * 0.42))
    c.save()
    c.translate(to.x, to.y)
    c.globalAlpha *= (1 - p) ** 1.2
    glow(c, 0, 0, r * (0.8 + p), tint, 0.9)
    ring(c, 0, 0, r * (0.3 + p), r * (0.3 + p), '#fff3d2', 5 * (1 - p))
    if (!fast) MOTIF[cue.trio.id](c, 0.35 + 0.65 * (1 - (1 - p) ** 3), r, tint)
    c.restore()
  }
  c.restore()
}

const ease = (v: number) => 1 - (1 - clamp(v)) ** 3

/** 三幅立绘依次斜切入场，合击名落在下方。 */
export function drawTrioCutin(
  c: Pen,
  cue: TrioCue,
  t: number,
  w: number,
  h: number,
  images: ReadonlyMap<string, HTMLImageElement>,
) {
  const p = (t - cue.at) / (cue.cut - cue.at)
  const [tint, dark] = TINT[cue.trio.id]
  const exit = clamp((p - 0.88) / 0.12) ** 2
  const top = Math.max(18, h * 0.5 - w * 0.62)
  const tall = w * 0.92
  const slant = w * 0.07
  c.save()
  c.globalAlpha *= clamp(p * 14) * (1 - exit)
  c.fillStyle = '#080916f4'
  c.fillRect(0, 0, w, h)
  const sky = c.createRadialGradient(w / 2, top + tall * 0.5, 0, w / 2, top + tall * 0.5, w * 0.95)
  sky.addColorStop(0, dark)
  sky.addColorStop(1, '#08091600')
  c.fillStyle = sky
  c.fillRect(0, 0, w, h)
  const titleY = top + tall + w * 0.16
  const arrive = ease((p - 0.34) / 0.3)
  if (arrive > 0) {
    // 纹样垫在立绘下面，不挡名字
    c.save()
    c.translate(w / 2, titleY)
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha *= 0.55 * arrive
    MOTIF[cue.trio.id](c, arrive * 0.8 + p * 0.2, w * 0.42, tint, true)
    c.restore()
  }
  // 中间的人最后入场，压在两侧之上
  ;[0, 2, 1].forEach((side, order) => {
    const src = GATE_ULTIMATE_ART[cue.keys[side]]
    const image = images.get(src.path)
    const show = ease((p - 0.02 - order * 0.09) / 0.17)
    if (!image || show <= 0) return
    const [light, deep] = accents[cue.keys[side]]
    const width = w * 0.36
    const cx = w * (0.18 + 0.32 * side)
    const slide = (1 - show) * tall * (side === 1 ? 1 : -1) * 0.75
    c.save()
    c.globalAlpha *= clamp(show * 2)
    c.translate(cx, top + slide)
    const outline = () => {
      c.beginPath()
      c.moveTo(-width / 2 + slant, 0)
      c.lineTo(width / 2 + slant, 0)
      c.lineTo(width / 2 - slant, tall)
      c.lineTo(-width / 2 - slant, tall)
      c.closePath()
    }
    outline()
    c.save()
    c.clip()
    const back = c.createLinearGradient(0, 0, 0, tall)
    back.addColorStop(0, light)
    back.addColorStop(0.5, deep)
    back.addColorStop(1, '#0b0a16')
    c.fillStyle = back
    c.fillRect(-w, 0, 2 * w, tall)
    // 框是斜的，脸的高度上框的中线偏右一点
    const drawn = w * (0.86 + 0.05 * p)
    c.imageSmoothingEnabled = true
    c.drawImage(
      image, src.x, 0, src.width, src.height,
      slant * 0.4 - drawn * (GATE_FACE_X[cue.keys[side]] ?? 0.5), -w * 0.03, drawn, (drawn * src.height) / src.width,
    )
    const fade = c.createLinearGradient(0, tall * 0.62, 0, tall)
    fade.addColorStop(0, '#0b0a1600')
    fade.addColorStop(1, '#0b0a16f2')
    c.fillStyle = fade
    c.fillRect(-w, tall * 0.62, 2 * w, tall)
    c.restore()
    outline()
    c.lineWidth = 2.2
    c.strokeStyle = '#ffe2a0'
    c.stroke()
    const name = cue.actors[side].name
    label(c, name, -slant * 0.7, tall * 0.88, '#fff0bc', Math.min(w * 0.05, (width * 0.76) / name.length))
    c.restore()
  })
  // 书法题字沿用终结技那一套，晚于三人入场
  if (arrive > 0) {
    c.translate(w / 2, titleY)
    lettering(c, w * 0.92, { accent: tint, over: '群英合击', title: cue.trio.name, seal: '合击' }, (p - 0.3) * 1.1)
  }
  c.restore()
}

/** 六组各有纹样，题字背后和收尾时共用。p 走完时铺开到半径 r，title 表示垫在题字下面。 */
const MOTIF: Record<TrioId, (c: Pen, p: number, r: number, tint: string, title?: boolean) => void> = {
  // 席间双剑交锋
  hongmen(c, p, r, tint) {
    for (const side of [-1, 1]) {
      c.save()
      c.rotate(side * (1.25 - 0.5 * p))
      ray(c, 0, r * 1.25 * p, 0, -r * 1.5 * p, 8, tint)
      ray(c, 0, r * 1.1 * p, 0, -r * 1.42 * p, 2.6, '#fffaf0')
      c.fillStyle = '#ffd98c'
      c.fillRect(-r * 0.16, r * 0.62 * p, r * 0.32, 4)
      c.restore()
    }
    ring(c, 0, -r * 0.1, r * 0.34 * p, r * 0.34 * p, '#fff3d2', 2.4)
  },
  // 连片的火舌往上窜。题字会盖住高火，那里只留一排矮火
  chibi(c, p, r, tint, title) {
    const flame = (x: number, height: number, half: number, sway: number, color: string) => {
      const base = r * 0.78
      c.fillStyle = color
      c.beginPath()
      c.moveTo(x, base)
      c.bezierCurveTo(x - half * 2, base, x - half * 1.1, base - height * 0.4, x + sway, base - height)
      c.bezierCurveTo(x + sway * 0.2, base - height * 0.5, x + half * 2.1, base - height * 0.2, x, base)
      c.fill()
    }
    const row = title ? 7 : 4
    for (let i = -row; i <= row; i++) {
      const x = (i / row) * r * 1.15
      const height = r * (title ? 0.28 : 1) * (0.9 + 0.7 * Math.abs(Math.sin(i * 2.1 + p * 5))) * p
      const sway = Math.sin(i * 1.7 + p * 6) * height * 0.22
      const half = height * 0.17
      flame(x, height, half, sway, i % 2 ? '#ff6a2c' : tint)
      flame(x, height * 0.5, half * 0.5, sway * 0.4, '#fff2b0')
    }
  },
  // 风沙里的箭队
  mobei(c, p, r, tint) {
    for (let i = 0; i < 9; i++) {
      const y = ((i - 4) / 4) * r * 0.72
      const x = r * (1.7 * p - 0.9 + 0.3 * Math.sin(i * 2.7))
      ray(c, x, y, x - r * (0.9 + (i % 3) * 0.3), y + r * 0.1, i % 3 ? 2 : 5, i % 2 ? '#fff3cf' : tint)
      if (i % 3) continue
      c.fillStyle = '#fff8df'
      c.beginPath()
      c.moveTo(x + 12, y)
      c.lineTo(x - 3, y - 6)
      c.lineTo(x - 3, y + 6)
      c.fill()
    }
  },
  // 三道刀光叠成一处
  shuhan(c, p, r, tint) {
    for (let i = 0; i < 3; i++) {
      const q = clamp(p * 1.7 - i * 0.28)
      if (!q) continue
      c.save()
      c.rotate(-0.95 + i * 0.95)
      ray(c, -r * 1.35, r * 0.12, -r * 1.35 + r * 2.7 * q, -r * 0.12, 11 * (1.2 - 0.4 * q), tint)
      ray(c, -r * 1.2, r * 0.1, -r * 1.2 + r * 2.4 * q, -r * 0.1, 4, '#f6fff2')
      c.restore()
    }
  },
  // 柱廊与天光
  xila(c, p, r, tint) {
    for (let i = 0; i < 5; i++) {
      const x = ((i - 2) / 2) * r * 0.95
      const height = r * 1.15 * clamp(p * 1.5 - Math.abs(i - 2) * 0.16)
      c.fillStyle = tint
      c.fillRect(x - 7, r * 0.5 - height, 14, height)
      c.fillStyle = '#ffffff'
      c.fillRect(x - 1, r * 0.5 - height, 2, height)
      c.fillRect(x - 11, r * 0.5 - height - 4, 22, 4)
    }
    for (let i = 0; i < 7; i++) ray(c, 0, -r * 0.9, ((i - 3) / 3) * r * 1.3, r * 0.7 * p, 2.6, '#fff4c4')
  },
  // 星盘与连线
  tianwen(c, p, r, tint) {
    const star = (i: number) => {
      const a = (TAU * i) / 7 + p * 0.9
      const d = r * (i % 2 ? 0.62 : 1.02) * p
      return [Math.cos(a) * d, Math.sin(a) * d * 0.72] as const
    }
    for (const k of [0.5, 0.82, 1.12]) ring(c, 0, 0, r * k * p, r * k * p * 0.72, tint, k > 1 ? 2.4 : 1.2)
    c.beginPath()
    for (let i = 0; i < 7; i++) c.lineTo(...star(i))
    c.strokeStyle = '#fff1c0'
    c.lineWidth = 1.4
    c.stroke()
    for (let i = 0; i < 7; i++) glow(c, ...star(i), 13, '#fff6d0', 0.95)
  },
}
