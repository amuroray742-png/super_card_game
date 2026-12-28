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
  maker: BattleUnitRosterEntry
  target: BattleUnitRosterEntry
}

const AFTERGLOW = 520
export const BLAST_TINT: Record<ArchetypeId, string> = { designate: '#ff6f91' }

/** 战报里的宣告条目与随后那一击组成一次引爆。 */
export function planBlasts(tl: BattleTimeline): BlastCue[] {
  const roster = new Map(tl.roster.map((u) => [u.id, u]))
  const cues: BlastCue[] = []
  let open: BlastCue | undefined
  for (const { entry: e, at } of tl.events) {
    if (!e.detonate) continue
    if (e.kind === 'tactic') {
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
        maker,
        target,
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

/** 先由制造者牵出一线，准星收拢锁死，重击落下时炸开。 */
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
  c.save()
  c.globalCompositeOperation = 'lighter'
  const strike = cue.hit ?? cue.at + EVENT_DURATION.tactic
  if (t < strike) {
    const p = clamp((t - cue.at) / (strike - cue.at))
    const from = centers.get(cue.maker.id)
    if (from && !fast) {
      const reach = clamp(p / 0.45)
      const x = from.x + (target.x - from.x) * reach
      const y = from.y + (target.y - from.y) * reach
      c.save()
      c.globalAlpha *= 0.85 * clamp((1 - p) * 4)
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
    c.translate(target.x, target.y)
    c.globalAlpha *= clamp(p * 5)
    c.rotate((1 - p) ** 2 * 1.5 + Math.PI / 4)
    const d = r * (1.55 - 0.95 * (1 - (1 - p) ** 3))
    glow(c, 0, 0, r * 0.9, tint, 0.25 + 0.4 * p)
    for (let i = 0; i < 4; i++) {
      c.rotate(TAU / 4)
      ray(c, d * 1.55, 0, d * 0.72, 0, 5, tint)
      ray(c, d * 1.4, 0, d * 0.72, 0, 1.8, '#fff3e2')
    }
    ring(c, 0, 0, d, d, '#fff0dd', 2)
    ring(c, 0, 0, d * 1.16, d * 1.16, tint, 1.2)
  } else if (cue.hit !== undefined) {
    const p = clamp((t - strike) / AFTERGLOW)
    const k = 1 - (1 - p) ** 3
    c.translate(target.x, target.y)
    c.globalAlpha *= (1 - p) ** 1.4
    glow(c, 0, 0, r * (0.9 + k), tint, 0.95)
    glow(c, 0, 0, r * 0.62 * (1 - p * 0.6), '#fff6e0', 1 - p)
    ring(c, 0, 0, r * (0.3 + 1.25 * k), r * (0.3 + 1.25 * k), '#ffe9cf', 5 * (1 - p))
    if (!fast) {
      ring(c, 0, 0, r * (0.2 + 0.86 * k), r * (0.2 + 0.86 * k), tint, 9 * (1 - p))
      c.rotate(Math.PI / 4)
      for (let i = 0; i < 4; i++) {
        c.rotate(TAU / 4)
        ray(c, r * 0.3, 0, r * (1.1 + 0.9 * k), 0, 11 * (1 - p), tint)
        ray(c, r * 0.2, 0, r * (0.95 + 0.7 * k), 0, 4.5 * (1 - p), '#fff8dd')
      }
    }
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
