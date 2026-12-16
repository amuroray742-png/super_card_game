import type { BattleLogEntry, BattleUnitRosterEntry, CloseupMode } from '../../core/model/types.ts'
import { gateSprite, hasGateScene } from '../../core/config/art.ts'
import type { BattleState, BattleTimeline, TimelineEvent } from './battle-timeline.ts'
import { planLeap, type Leap } from './gate-melee.ts'

export function canShowGate(stage: number | undefined, roster: BattleUnitRosterEntry[]) {
  return hasGateScene(stage) && roster.length > 0 && roster.every((unit) => !!gateSprite(unit))
}

export interface Cast {
  at: number
  end: number
  contact: number
  entry: BattleLogEntry
  first: boolean
  targets: TimelineEvent[]
  leap?: Leap
}
export type GatePlan = ReturnType<typeof directGate>

/** 每个施法只有一次起势，命中、回血、援护等仍在各自日志时刻播放。 */
export function directGate(tl: BattleTimeline) {
  const casts: Cast[] = []
  const spent = new Set<string>()
  let cast: Cast | undefined
  for (const ev of tl.events) {
    const e = ev.entry
    if (e.kind === 'skill' || e.kind === 'round' || e.kind === 'end') {
      if (cast) cast.end = Math.min(cast.end, ev.at)
      cast = undefined
    }
    if (e.kind === 'skill') {
      const ultimate = !!e.charge?.spent
      cast = {
        at: ev.at,
        end: Math.min(tl.duration, ev.at + (ultimate ? 1180 : 680)),
        contact: ev.at + 300,
        entry: e,
        first: ultimate && !spent.has(e.actorId),
        targets: [],
      }
      casts.push(cast)
      if (ultimate) spent.add(e.actorId)
    } else if (
      cast &&
      e.actionId !== undefined &&
      e.actionId === cast.entry.actionId &&
      e.actorId === cast.entry.actorId &&
      ['damage', 'shield', 'heal'].includes(e.kind) &&
      e.amount > 0
    ) {
      cast.targets.push(ev)
      // 群攻按实际受击者依次落点。最后一击也要留在同一次施法内。
      cast.end = Math.min(tl.duration, Math.max(cast.end, ev.at + 150))
      if (cast.targets.length === 1) cast.contact = Math.min(cast.end - 100, ev.at)
    }
  }
  const roster = new Map(tl.roster.map((u) => [u.id, u]))
  for (const action of casts) {
    const actor = roster.get(action.entry.actorId)
    const style = actor && gateSprite(actor)?.melee
    if (!actor || !style) continue
    const hit = action.targets.find((ev) => {
      const target = roster.get(ev.entry.targetId)
      return ev.entry.kind === 'damage' && target && target.side !== actor.side
    })
    if (hit) action.leap = planLeap(action, hit, style)
  }
  return { casts, tl }
}

export function gateMoment(plan: GatePlan, state: BattleState, t: number, mode: CloseupMode, speed: number) {
  const index = plan.casts.findIndex((c) => c.at <= t && t < c.end)
  const cast = plan.casts[index]
  const warning = Object.values(state.units).find((u) => u.warning)?.warning
  const eligible = (c?: Cast) =>
    !!c?.entry.charge?.spent && !warning && speed <= 2 && (mode === 'all' || (mode === 'first' && c.first))
  const cinematic = eligible(cast)
  const phase = cast ? (t - cast.at) / (cast.end - cast.at) : 0
  const focus = cinematic ? Math.sin(Math.PI * phase) ** 2 : 0
  // 连续终结技之间保持推近，焦点沿各自动作起落，群攻与预告仍回到全景。
  const adjacent = plan.casts[index + (phase < 0.5 ? -1 : 1)]
  const joined =
    cinematic && eligible(adjacent) && (phase < 0.5 ? adjacent.end === cast.at : cast.end === adjacent.at)
  const zoom = joined ? 0.7 + 0.3 * focus : focus
  const recent: TimelineEvent[] = []
  for (let i = state.eventIndex - 1; i >= 0; i--) {
    const ev = plan.tl.events[i]
    if (ev.at < t - 880) break
    recent.push(ev)
  }
  return { cast, warning, cinematic, focus, zoom, recent }
}
export type GateMoment = ReturnType<typeof gateMoment>

/** 所有坐标为逻辑像素。队员下方预留血条、蓄力点、名牌，移动时名牌仍留在阵位。 */
export function gatePosition(u: BattleUnitRosterEntry, w: number, h: number) {
  const ally = u.side === 'ally'
  const boss = !!u.mechanic
  const rank = Math.floor(u.slot / 3)
  const col = u.slot % 3
  const spacing = Math.min(h * 0.222, w * 0.44)
  const feet = h - 47
  const y = boss ? h * 0.46 : ally ? feet - (1 - rank) * spacing : h * (0.393 - rank * 0.135)
  const x = boss ? w / 2 : w * (0.5 + (col - 1) * (ally ? 0.306 : 0.259))
  const size = boss
    ? Math.min(w * 0.97, (y - 55) * 1.5)
    : ally
      ? Math.min(w * 0.296, spacing - 38)
      : Math.min(w * 0.38, h * 0.222)
  return { x, y, size, height: boss ? (size * 2) / 3 : size }
}
