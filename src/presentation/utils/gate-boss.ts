import { gateSprite } from '../../core/config/art.ts'
import {
  EVENT_DURATION,
  startedCount,
  type BattleState,
  type BattleTimeline,
  type TimelineEvent,
} from './battle-timeline.ts'
import type { Cast } from './gate-director.ts'

export const BOSS_IMPACT_MS = 350
type CueKind =
  | 'arrival'
  | 'guard'
  | 'break'
  | 'charge'
  | 'release'
  | 'interrupt'
  | 'enrage'
  | 'summon'
  | 'regen'
  | 'thorns'
  | 'armor'
  | 'eased'
  | 'restored'
  | 'fall'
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
  const atlas = gateSprite(actor)?.atlas
  const astral = atlas === 'empyrean'
  const absorptions: TimelineEvent[] = []
  let shieldCapacity = 0
  const cues: Cue[] = []
  let firstArrival: number | undefined
  let rearAt: number | undefined
  let firstThorns = true
  let firstArmor = true
  const eased: { at: number; end: number }[] = []
  const add = (kind: CueKind, event: TimelineEvent, ms: number) => {
    const duration = EVENT_DURATION[event.entry.kind]
    cues.push({ kind, at: event.at, end: event.at + duration, factor: ms / duration, event })
  }
  for (const ev of tl.events) {
    const e = ev.entry
    if (e.kind === 'round' && e.round === actor.appearRound) add('arrival', ev, astral ? 1760 : 1340)
    if (e.actorId === actor.id) {
      if (e.kind === 'telegraph') add('charge', ev, 750)
      if (e.bossCue === 'enrage') add('enrage', ev, 1180)
      if (e.bossCue === 'release') add('release', ev, 620)
      if (e.kind === 'summon') {
        const summon = tl.roster.find((u) => u.id === e.targetId && u.side === actor.side)
        if (summon) {
          firstArrival ??= ev.at
          if (summon.slot >= 3) rearAt ??= ev.at
          add('summon', ev, atlas === 'weaver' ? 880 : 695)
        }
      }
      if (e.bossCue === 'regen' && e.kind === 'heal' && e.targetId === actor.id && e.amount > 0)
        add('regen', ev, 820)
      if (
        e.bossCue === 'thorns' &&
        e.kind === 'damage' &&
        e.amount > 0 &&
        !e.absorbed &&
        tl.roster.some((u) => u.id === e.targetId && u.side !== actor.side)
      ) {
        add('thorns', ev, firstThorns ? 680 : 245)
        firstThorns = false
      }
    }
    if (e.targetId !== actor.id) continue
    // 减伤只在第一次命中时亮给玩家看，之后由名牌和战报说明
    if (e.guarded && e.kind === 'damage' && firstArmor) {
      add('armor', ev, 780)
      firstArmor = false
    }
    if (e.bossCue === 'eased') {
      add('eased', ev, eased.length ? 520 : 1000)
      eased.push({ at: ev.at, end: Infinity })
    }
    if (e.bossCue === 'restored') {
      add('restored', ev, 420)
      if (eased.length) eased[eased.length - 1].end = ev.at
    }
    if (e.shieldState?.absorbed) absorptions.push(ev)
    if (e.shieldState?.raised) shieldCapacity = e.shieldState.remaining + (e.shieldState.absorbed ?? 0)
    if (e.shieldState?.broken) add('break', ev, astral ? 1040 : 690)
    else if (e.shieldState?.raised) add('guard', ev, astral ? 940 : 420)
    if (e.kind === 'interrupt') add('interrupt', ev, 460)
    if (e.kind === 'death') add('fall', ev, astral ? 2480 : 1800)
  }
  const releases = casts.filter((c) => c.entry.actorId === actor.id && c.entry.bossCue === 'release')
  // 只认正式发动这次行动的实际伤害事件，不能把预告范围或计划目标当成受击者。
  const impacts = releases.flatMap((c) =>
    c.targets.filter((e) => e.entry.kind === 'damage' && e.entry.amount > 0),
  )
  const fall = cues.find((c) => c.kind === 'fall')
  const finisher = fall && tl.roster.find((u) => u.side !== actor.side && u.id === fall.event.entry.actorId)
  return {
    actor,
    atlas,
    shieldCapacity,
    absorptions,
    cues,
    impacts,
    eased,
    enrage: cues.find((c) => c.kind === 'enrage'),
    firstArrival,
    rearAt,
    finisher,
  }
}

/** 第一批援军到场后固定两侧空位。只有后排实际入场才下移本体，后续复用空槽不跳位。 */
export function summonRanks(plan: BossPlan | undefined, t: number) {
  if (plan?.actor.mechanic !== 'summon') return
  const open = (at?: number) =>
    at === undefined ? 0 : 1 - (1 - Math.min(1, Math.max(0, (t - at) / (EVENT_DURATION.summon * 0.54)))) ** 3
  return { flanks: open(plan.firstArrival), rear: open(plan.rearAt) }
}

export type BossMoment = NonNullable<ReturnType<typeof bossMoment>>

/** 蓄力由 projectState 负责解除。落雷与凝视仅跟随实际发动的行动。 */
export function bossMoment(plan: BossPlan | undefined, state: BattleState, t: number) {
  if (!plan) return
  const unit = state.units[plan.actor.id]
  if (!unit?.visible || (unit.deathAt !== undefined && t >= unit.deathAt + EVENT_DURATION.death)) return
  const latest = plan.cues[startedCount(plan.cues, t) - 1]
  const cue = latest && t < latest.end ? latest : undefined
  const absorbed = plan.absorptions[startedCount(plan.absorptions, t) - 1]
  const impacts = plan.impacts.filter((e) => t >= e.at && t < e.at + BOSS_IMPACT_MS)
  const gaze = plan.atlas === 'watcher' && impacts[0]
  const p = cue ? (t - cue.at) / (cue.end - cue.at) : gaze ? (t - gaze.at) / BOSS_IMPACT_MS : 0
  const phase = cue?.kind ?? (gaze ? 'gaze' : unit.warning ? 'charge' : unit.shield ? 'guard' : 'idle')
  const warning = unit.warning?.telegraph
  const eased = plan.eased.some((e) => t >= e.at && t < e.end)
  // 狂暴被压住时先退回平常形态
  const enraged = !!plan.enrage && t >= plan.enrage.at && !eased
  return {
    phase,
    p,
    cue,
    warning,
    enraged,
    eased,
    impacts,
    actor: plan.actor,
    atlas: plan.atlas,
    shield: unit.shield,
    shieldRatio: plan.shieldCapacity ? (unit.shield ?? 0) / plan.shieldCapacity : 0,
    absorption: absorbed && unit.shield ? Math.max(0, 1 - (t - absorbed.at) / EVENT_DURATION.damage) : 0,
    finisher: phase === 'fall' ? plan.finisher : undefined,
  }
}

/** 双形态图集第二组四帧为狂暴。巨影的补帧可独立降级。 */
export function bossPose(moment: BossMoment, base: number, fracture: boolean) {
  const { phase, p, cue, enraged } = moment
  if (moment.atlas === 'empyrean') {
    if (phase === 'fall') return { extra: false, frame: 7 }
    if (phase === 'break') return { extra: false, frame: 6 }
    if (phase === 'guard' && base !== 2 && base !== 1)
      return { extra: false, frame: !cue && moment.absorption ? 5 : 4 }
    return { extra: false, frame: phase === 'arrival' && p < 0.5 ? 1 : base }
  }
  if (phase === 'summon' || phase === 'regen' || phase === 'thorns' || phase === 'armor')
    return { extra: false, frame: 4 }
  if (
    phase === 'fall' &&
    (moment.actor.mechanic === 'regen' ||
      moment.actor.mechanic === 'summon' ||
      moment.actor.mechanic === 'thorns' ||
      moment.actor.mechanic === 'armor')
  )
    return { extra: false, frame: 5 }
  if (fracture && moment.actor.mechanic === 'shieldPhase') {
    if (phase === 'arrival' && p < 0.52) return { extra: true, frame: 0 }
    if (phase === 'guard' && (cue || base === 3)) return { extra: true, frame: 1 }
    if (phase === 'break') return { extra: true, frame: 2 }
    if (phase === 'fall') return { extra: true, frame: 3 }
  }
  const row = enraged && (phase !== 'enrage' || p >= 0.34) ? 4 : 0
  if (phase === 'gaze') return { extra: false, frame: row + 2 }
  const frame =
    phase === 'fall' || phase === 'interrupt' || phase === 'eased' || (phase === 'arrival' && p < 0.48)
      ? 3
      : phase === 'charge' || phase === 'enrage' || phase === 'restored'
        ? 1
        : phase === 'release'
          ? p < 0.63
            ? 1
            : 2
          : base
  return { extra: false, frame: row + frame }
}

/** 被克制时的两字题名，战斗画面的题字和名牌共用 */
export const EASED_TITLES: Partial<Record<NonNullable<BossPlan['actor']['mechanic']>, string>> = {
  armor: '破甲',
  summon: '断援',
  regen: '止愈',
  enrage: '镇怒',
  thorns: '折棘',
}
