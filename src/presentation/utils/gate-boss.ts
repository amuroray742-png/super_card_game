import {
  EVENT_DURATION,
  type BattleState,
  type BattleTimeline,
  type TimelineEvent,
} from './battle-timeline.ts'
import type { Cast } from './gate-director.ts'

type CueKind = 'arrival' | 'guard' | 'break' | 'charge' | 'release' | 'interrupt' | 'enrage' | 'fall'
interface Cue {
  kind: CueKind
  at: number
  end: number
  factor: number
  event: TimelineEvent
}
export type BossPlan = NonNullable<ReturnType<typeof planBoss>>

/** 每段慢镜头限于对应战报事件内部。回合标记、战报时刻和结算仍使用原时间。 */
export function planBoss(tl: BattleTimeline, casts: Cast[]) {
  const actor = tl.roster.find((u) => u.side === 'enemy' && u.mechanic)
  if (!actor) return
  const cues: Cue[] = []
  const add = (kind: CueKind, event: TimelineEvent, ms: number) => {
    const duration = EVENT_DURATION[event.entry.kind]
    cues.push({ kind, at: event.at, end: event.at + duration, factor: ms / duration, event })
  }
  for (const ev of tl.events) {
    const e = ev.entry
    if (e.kind === 'round' && e.round === actor.appearRound) add('arrival', ev, 1340)
    if (e.actorId === actor.id) {
      if (e.kind === 'telegraph') add('charge', ev, 750)
      if (e.bossCue === 'enrage') add('enrage', ev, 1180)
      if (e.bossCue === 'release') add('release', ev, 620)
    }
    if (e.targetId !== actor.id) continue
    if (e.shieldState?.broken) add('break', ev, 690)
    else if (e.shieldState?.raised) add('guard', ev, 420)
    if (e.kind === 'interrupt') add('interrupt', ev, 460)
    if (e.kind === 'death') add('fall', ev, 1500)
  }
  const releases = casts.filter((c) => c.entry.actorId === actor.id && c.entry.bossCue === 'release')
  const impacts = releases.flatMap((c) => c.targets.filter((e) => e.entry.kind === 'damage'))
  return { actor, cues, impacts, enrage: cues.find((c) => c.kind === 'enrage') }
}

export type BossMoment = NonNullable<ReturnType<typeof bossMoment>>

/** 蓄力由 projectState 负责解除。仅实际发动的行动有落雷，打断后不会假命中。 */
export function bossMoment(plan: BossPlan | undefined, state: BattleState, t: number) {
  if (!plan) return
  const unit = state.units[plan.actor.id]
  if (!unit?.visible || (unit.deathAt !== undefined && t >= unit.deathAt + EVENT_DURATION.death)) return
  const cue = plan.cues.find((c) => t >= c.at && t < c.end)
  const p = cue ? (t - cue.at) / (cue.end - cue.at) : 0
  const phase = cue?.kind ?? (unit.warning ? 'charge' : unit.shield ? 'guard' : 'idle')
  const warning = unit.warning?.telegraph
  const enraged = !!plan.enrage && t >= plan.enrage.at
  const impacts = plan.impacts.filter((e) => t >= e.at && t < e.at + 350)
  return { phase, p, cue, warning, enraged, impacts, actor: plan.actor, shield: unit.shield }
}

/** 双形态图集第二组四帧为狂暴。巨影的补帧可独立降级。 */
export function bossPose(moment: BossMoment, base: number, fracture: boolean) {
  const { phase, p, cue, enraged } = moment
  if (fracture && moment.actor.mechanic === 'shieldPhase') {
    if (phase === 'arrival' && p < 0.52) return { extra: true, frame: 0 }
    if (phase === 'guard' && (cue || base === 3)) return { extra: true, frame: 1 }
    if (phase === 'break') return { extra: true, frame: 2 }
    if (phase === 'fall') return { extra: true, frame: 3 }
  }
  const row = enraged && (phase !== 'enrage' || p >= 0.34) ? 4 : 0
  const frame =
    phase === 'fall' || phase === 'interrupt' || (phase === 'arrival' && p < 0.48)
      ? 3
      : phase === 'charge' || phase === 'enrage'
        ? 1
        : phase === 'release'
          ? p < 0.63
            ? 1
            : 2
          : base
  return { extra: false, frame: row + frame }
}
