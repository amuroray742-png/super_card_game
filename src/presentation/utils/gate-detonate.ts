import { ARCHETYPES } from '../../core/config/archetypes.ts'
import type { ArchetypeId, BattleUnitRosterEntry } from '../../core/model/types.ts'
import { EVENT_DURATION, startedCount, type BattleTimeline } from './battle-timeline.ts'
import { clamp, glow, ring, TAU } from './gate-effects.ts'
import { ray } from './gate-ultimate.ts'

type Pen = CanvasRenderingContext2D
type Point = { x: number; y: number }

export interface BlastCue {
  at: number
  /** 重击落下的时刻。免疫时没有 */
  hit?: number
  end: number
  archetype: ArchetypeId
  /** 顶部字幕，例如“标定引爆 · 苏秦 × 张飞” */
  caption: string
  actor: BattleUnitRosterEntry
  maker: BattleUnitRosterEntry
  target: BattleUnitRosterEntry
  /** 灼毒波及的敌人 */
  splash: { at: number; target: BattleUnitRosterEntry }[]
}

const AFTERGLOW = 520
export const BLAST_TINT: Record<ArchetypeId, string> = {
  designate: '#ff6f91',
  dot: '#b9ef4f',
  stun: '#ffc24d',
  shield: '#74c8ff',
}

/** 战报里的宣告条目与随后那一击组成一次引爆。 */
export function planBlasts(tl: BattleTimeline): BlastCue[] {
  const roster = new Map(tl.roster.map((u) => [u.id, u]))
  const cues: BlastCue[] = []
  let open: BlastCue | undefined
  for (const { entry: e, at } of tl.events) {
    if (!e.detonate) continue
    if (e.detonate.splash) {
      const target = roster.get(e.targetId)
      if (target) cues[cues.length - 1]?.splash.push({ at, target })
    } else if (e.kind === 'tactic') {
      open = undefined
      const actor = roster.get(e.actorId)
      const maker = roster.get(e.detonate.maker)
      const target = roster.get(e.targetId)
      if (!actor || !maker || !target) continue
      open = {
        at,
        end: at + EVENT_DURATION.tactic,
        archetype: e.detonate.archetype,
        caption: `${ARCHETYPES[e.detonate.archetype].name}引爆 · ${maker.name} × ${actor.name}`,
        actor,
        maker,
        target,
        splash: [],
      }
      cues.push(open)
    } else if (open && !e.immuneElement && e.amount > 0) {
      open.hit = at
      open.end = at + AFTERGLOW
      open = undefined
    }
  }
  return cues
}

export function blastAt(cues: readonly BlastCue[], t: number) {
  const cue = cues[startedCount(cues, t) - 1]
  return cue && t < cue.end ? cue : undefined
}

/** 先由制造者牵出一线，各流派在目标身上蓄势，重击落下时炸开。 */
export function drawBlast(
  c: Pen,
  cue: BlastCue,
  t: number,
  centers: ReadonlyMap<string, Point>,
  size: number,
  fast: boolean,
) {
  const target = centers.get(cue.target.id)
  if (!target) return
  const tint = BLAST_TINT[cue.archetype]
  const r = Math.max(46, Math.min(92, size * 0.34))
  const style = STYLES[cue.archetype]
  c.save()
  c.globalCompositeOperation = 'lighter'
  const strike = cue.hit ?? cue.at + EVENT_DURATION.tactic
  if (t < strike) {
    const p = clamp((t - cue.at) / (strike - cue.at))
    const from = centers.get(cue.maker.id)
    // 护盾在出手者自己身上，先聚到他那里再打出去
    const holder = cue.archetype === 'shield' ? centers.get(cue.actor.id) : undefined
    if (from && !fast) {
      if (holder) {
        if (p < 0.5) link(c, from, holder, clamp(p / 0.4), t, tint, 1)
        else link(c, holder, target, clamp((p - 0.5) / 0.4), t, tint, clamp((1 - p) * 4))
      } else link(c, from, target, clamp(p / 0.45), t, tint, clamp((1 - p) * 4))
    }
    if (holder && p < 0.62) {
      c.save()
      c.translate(holder.x, holder.y)
      c.globalAlpha *= clamp((0.62 - p) * 6)
      hexagon(c, r * (1.05 - 0.6 * p), tint, 4)
      glow(c, 0, 0, r, tint, 0.6)
      c.restore()
    }
    c.translate(target.x, target.y)
    c.globalAlpha *= clamp(p * 5)
    glow(c, 0, 0, r * 0.9, tint, 0.25 + 0.4 * p)
    style.gather(c, p, r, tint)
  } else if (cue.hit !== undefined) {
    const p = clamp((t - strike) / AFTERGLOW)
    const k = 1 - (1 - p) ** 3
    for (const { at, target: near } of cue.splash) {
      const to = centers.get(near.id)
      const q = clamp((t - at) / (AFTERGLOW * 0.7))
      if (!to || t < at || q >= 1) continue
      c.save()
      c.globalAlpha *= 1 - q
      if (!fast) ray(c, target.x, target.y, to.x, to.y, 7 * (1 - q), tint)
      glow(c, to.x, to.y, r * (0.4 + 0.5 * q), tint, 0.8)
      ring(c, to.x, to.y, r * (0.2 + 0.6 * q), r * (0.2 + 0.6 * q), '#ffe9cf', 3 * (1 - q))
      c.restore()
    }
    c.translate(target.x, target.y)
    c.globalAlpha *= (1 - p) ** 1.4
    glow(c, 0, 0, r * (0.9 + k), tint, 0.95)
    glow(c, 0, 0, r * 0.62 * (1 - p * 0.6), '#fff6e0', 1 - p)
    ring(c, 0, 0, r * (0.3 + 1.25 * k), r * (0.3 + 1.25 * k), '#ffe9cf', 5 * (1 - p))
    if (!fast) style.burst(c, p, k, r, tint)
    const n = fast ? 6 : 16
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n + 0.2
      const d = r * (0.35 + k * (0.85 + (i % 4) * 0.28))
      const s = (i % 3 ? 4 : 7) * (1 - p)
      c.fillStyle = i % 2 ? '#ffe3b8' : tint
      c.fillRect(Math.cos(a) * d - s / 2, Math.sin(a) * d - s / 2 + 26 * p * p, s, s)
    }
  }
  c.restore()
}

/** 流动的虚线，头上带一点光 */
function link(c: Pen, from: Point, to: Point, reach: number, t: number, tint: string, alpha: number) {
  const x = from.x + (to.x - from.x) * reach
  const y = from.y + (to.y - from.y) * reach
  c.save()
  c.globalAlpha *= 0.85 * alpha
  ring(c, from.x, from.y + 12, 22, 9, tint, 2)
  c.setLineDash([9, 6])
  c.lineDashOffset = -t * 0.09
  c.beginPath()
  c.moveTo(from.x, from.y)
  c.lineTo(x, y)
  c.lineWidth = 2.4
  c.strokeStyle = tint
  c.stroke()
  glow(c, x, y, 15, tint, 0.9)
  c.restore()
}

function hexagon(c: Pen, r: number, tint: string, line: number) {
  c.beginPath()
  for (let i = 0; i < 6; i++) c.lineTo(Math.cos((TAU * i) / 6) * r, Math.sin((TAU * i) / 6) * r)
  c.closePath()
  c.strokeStyle = tint
  c.lineWidth = line
  c.stroke()
}

/** 一道折线裂纹，沿 x 轴向外 */
function crack(c: Pen, from: number, to: number, seed: number, line: number, tint: string) {
  c.beginPath()
  c.moveTo(from, 0)
  for (let i = 1; i <= 4; i++) {
    c.lineTo(from + ((to - from) * i) / 4, i === 4 ? 0 : (((seed + i) % 2) * 2 - 1) * (to - from) * 0.1)
  }
  c.strokeStyle = tint
  c.lineWidth = line
  c.stroke()
}

interface BlastStyle {
  /** 重击前的蓄势，p 走完时落下 */
  gather(c: Pen, p: number, r: number, tint: string): void
  /** 炸开。k 是放缓后的进度 */
  burst(c: Pen, p: number, k: number, r: number, tint: string): void
}

const STYLES: Record<ArchetypeId, BlastStyle> = {
  // 准星收拢锁死，炸成十字
  designate: {
    gather(c, p, r, tint) {
      c.rotate((1 - p) ** 2 * 1.5 + Math.PI / 4)
      const d = r * (1.55 - 0.95 * (1 - (1 - p) ** 3))
      for (let i = 0; i < 4; i++) {
        c.rotate(TAU / 4)
        ray(c, d * 1.55, 0, d * 0.72, 0, 5, tint)
        ray(c, d * 1.4, 0, d * 0.72, 0, 1.8, '#fff3e2')
      }
      ring(c, 0, 0, d, d, '#fff0dd', 2)
      ring(c, 0, 0, d * 1.16, d * 1.16, tint, 1.2)
    },
    burst(c, p, k, r, tint) {
      ring(c, 0, 0, r * (0.2 + 0.86 * k), r * (0.2 + 0.86 * k), tint, 9 * (1 - p))
      c.rotate(Math.PI / 4)
      for (let i = 0; i < 4; i++) {
        c.rotate(TAU / 4)
        ray(c, r * 0.3, 0, r * (1.1 + 0.9 * k), 0, 11 * (1 - p), tint)
        ray(c, r * 0.2, 0, r * (0.95 + 0.7 * k), 0, 4.5 * (1 - p), '#fff8dd')
      }
    },
  },
  // 毒泡与火星旋进来，炸成向上的火舌
  dot: {
    gather(c, p, r, tint) {
      for (let i = 0; i < 12; i++) {
        const a = (TAU * i) / 12 + p * 3.4
        const d = r * (1.5 - 1.25 * p) * (i % 2 ? 1 : 0.78)
        const color = i % 3 ? tint : '#ff9a4d'
        ring(c, Math.cos(a) * d, Math.sin(a) * d * 0.8, 3 + (i % 3) * 2, 3 + (i % 3) * 2, color, 2.4)
      }
      ring(c, 0, r * 0.42, r * (1.1 - 0.5 * p), r * 0.3 * (1.1 - 0.5 * p), tint, 3)
    },
    burst(c, p, k, r, tint) {
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * r * 0.24
        const height = r * (1.7 - Math.abs(i - 3) * 0.3) * (0.4 + 0.8 * k)
        ray(c, x * 0.6, r * 0.5, x * (1 + 0.5 * k), r * 0.5 - height, 15 * (1 - p), i % 2 ? '#ff8a3c' : tint)
        ray(c, x * 0.5, r * 0.46, x, r * 0.46 - height * 0.6, 5 * (1 - p), '#fffbd0')
      }
      ring(c, 0, r * 0.5, r * (0.4 + 1.3 * k), r * (0.12 + 0.34 * k), tint, 6 * (1 - p))
    },
  },
  // 破绽先裂开，再整片崩碎
  stun: {
    gather(c, p, r, tint) {
      for (let i = 0; i < 7; i++) {
        c.rotate(TAU / 7)
        crack(c, r * 0.12, r * (0.2 + 0.85 * p) * (i % 2 ? 1 : 0.7), i, 3.4, tint)
        crack(c, r * 0.12, r * (0.2 + 0.7 * p) * (i % 2 ? 1 : 0.7), i, 1.2, '#fffbe6')
      }
    },
    burst(c, p, k, r, tint) {
      for (let i = 0; i < 9; i++) {
        c.rotate(TAU / 9)
        crack(c, r * 0.2, r * (0.9 + 0.8 * k), i, 6 * (1 - p), tint)
        c.fillStyle = i % 2 ? '#fff4c8' : tint
        const d = r * (0.4 + 1.2 * k)
        const s = r * 0.2 * (1 - p)
        c.beginPath()
        c.moveTo(d + s, 0)
        c.lineTo(d - s * 0.6, s * 0.7)
        c.lineTo(d - s * 0.3, -s * 0.8)
        c.closePath()
        c.fill()
      }
    },
  },
  // 盾面压过去，碎成六角
  shield: {
    gather(c, p, r, tint) {
      if (p < 0.5) return
      const q = (p - 0.5) * 2
      c.rotate(TAU / 12)
      hexagon(c, r * (1.7 - 1.1 * q), tint, 4)
      hexagon(c, r * (1.45 - 0.95 * q), '#eefaff', 1.6)
    },
    burst(c, p, k, r, tint) {
      c.rotate(TAU / 12)
      hexagon(c, r * (0.4 + 1.1 * k), tint, 9 * (1 - p))
      hexagon(c, r * (0.3 + 0.75 * k), '#eefaff', 4 * (1 - p))
      for (let i = 0; i < 6; i++) {
        c.save()
        c.rotate((TAU * i) / 6)
        c.translate(r * (0.35 + 1.1 * k), 0)
        c.rotate(p * 2.6)
        hexagon(c, r * 0.24 * (1 - p * 0.7), i % 2 ? '#eefaff' : tint, 3)
        c.restore()
      }
    },
  },
}
