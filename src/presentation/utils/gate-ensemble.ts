import { gateSprite, type GateStyle, type GateTechnique } from '../../core/config/art.ts'
import { PARTNER_BY_HERO, type PartnerMotif } from '../../core/config/partners.ts'
import type { BattleUnitRosterEntry, CloseupMode } from '../../core/model/types.ts'
import { EVENT_DURATION, startedCount, type BattleTimeline } from './battle-timeline.ts'

/** 限定在第一回合的开场空档内，绝不顺延第一个出手。 */
export function planArrival(tl: BattleTimeline) {
  const first = tl.events[0]
  if (first?.entry.kind !== 'round' || first.entry.round !== 1) return undefined
  const duration = Math.min(EVENT_DURATION.round, tl.events[1]?.at ?? tl.duration)
  if (duration <= 0) return undefined
  return { at: first.at, end: first.at + duration, factor: (tl.duel ? 2050 : 940) / duration }
}

const gait = {
  quake: { period: 1730, arc: 0.26, sway: 0.046 },
  standard: { period: 1540, arc: 0.14, sway: 0.068 },
  ink: { period: 1180, arc: 0.28, sway: 0.19 },
  coil: { period: 1360, arc: 0.16, sway: 0.099 },
  leaf: { period: 1890, arc: 0.093, sway: 0.13 },
  scroll: { period: 1640, arc: 0.11, sway: 0.17 },
}
const clamp = (x: number) => Math.min(1, Math.max(0, x))
export function ensemblePose(
  slot: number,
  style: GateStyle,
  t: number,
  arrival: ReturnType<typeof planArrival>,
  speed: number,
  link?: number,
) {
  const { period, arc, sway } = gait[style]
  const side = slot % 3 === 0 ? -1 : slot % 3 === 2 ? 1 : 0
  const cycle = t / (period + 31 * slot) + slot * 0.367
  const phase = cycle - Math.floor(cycle)
  if (speed <= 2 && arrival && t >= arrival.at && t < arrival.end) {
    const stagger = Math.floor(slot / 3) * 0.13 + Math.abs(side) * 0.074
    const p = clamp(((t - arrival.at) / (arrival.end - arrival.at) - stagger) / 0.79)
    const approach = clamp(p / 0.47)
    const settle = clamp((p - 0.47) / 0.53)
    return {
      frame: p < 0.34 ? 1 : p < 0.62 ? 0 : p < 0.86 ? 1 : 2,
      x: side * (1 - approach) ** 2 * sway,
      lift: 4 * approach * (1 - approach) * arc,
      alpha: clamp(p * 6),
      land: settle,
      breath: 0,
    }
  }
  const breathe = Math.sin(phase * Math.PI * 2)
  return {
    frame: link !== undefined && speed <= 2 ? (link < 0.33 ? 0 : 1) : speed > 2 || phase < 0.66 ? 2 : 3,
    x: 0,
    lift: 0,
    alpha: 1,
    land: 1,
    breath: speed > 2 ? 0 : breathe,
  }
}

export type PartnerCue = {
  at: number
  end: number
  first: boolean
  name: string
  actor: BattleUnitRosterEntry
  partner: BattleUnitRosterEntry
  target: BattleUnitRosterEntry
  motif: PartnerMotif
  wide: boolean
  keys: [GateStyle | GateTechnique, GateStyle | GateTechnique]
}

export function fullDuet(cue: PartnerCue, mode: CloseupMode, speed: number) {
  return !cue.wide && speed <= 2 && (mode === 'all' || (mode === 'first' && cue.first))
}

/** 战报是唯一的触发源。配置仅选取纹样，同队或同时命中不构成一次触发。 */
export function planDuets(tl: BattleTimeline) {
  const roster = new Map(tl.roster.map((u) => [u.id, u]))
  const seen = new Set<string>()
  const cues: PartnerCue[] = []
  for (const { entry, at } of tl.events) {
    if (!entry.bond) continue
    const { initiator, partner: id, name } = entry.bond
    const actor = roster.get(initiator),
      partner = roster.get(id),
      target = roster.get(entry.targetId)
    if (
      !actor ||
      !partner ||
      !target ||
      actor.side !== 'ally' ||
      partner.side !== 'ally' ||
      actor === partner
    )
      continue
    const pair = PARTNER_BY_HERO.get(actor.defId)
    if (!pair || !pair.members.includes(partner.defId)) continue
    const left = gateSprite(actor)?.splash,
      right = gateSprite(partner)?.splash
    if (!left || !right) continue
    cues.push({
      at,
      end: at + EVENT_DURATION[entry.kind],
      first: !seen.has(pair.id),
      actor,
      partner,
      target,
      motif: pair.motif,
      name,
      wide: false,
      keys: [left, right],
    })
    seen.add(pair.id)
  }
  return cues
}

export function duetAt(cues: PartnerCue[], t: number) {
  const cue = cues[startedCount(cues, t) - 1]
  if (!cue || t >= cue.end) return
  return { cue, p: (t - cue.at) / (cue.end - cue.at) }
}
