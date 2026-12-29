import type { ArchetypeId, BattleLogEntry, BattleUnitRosterEntry, CloseupMode } from '../../core/model/types.ts'
import {
  gateSprite,
  gateWeapon,
  gateTechnique,
  gateUltimateArt,
  isSignature,
  hasGateScene,
  type BattleStageId,
  type GateStyle,
  type GateTechnique,
} from '../../core/config/art.ts'
import {
  projectState,
  startedCount,
  type BattleState,
  type BattleTimeline,
  type TimelineEvent,
} from './battle-timeline.ts'
import { planLeap, type Leap } from './gate-melee.ts'
import { duetAt, fullDuet, planArrival, planDuets, type PartnerCue } from './gate-ensemble.ts'
import { planBoss, type BossPlan, type summonRanks } from './gate-boss.ts'
import { planBlasts } from './gate-detonate.ts'
import { fullTrio, planTrios, trioAt, TRIO_FACTOR, type TrioCue } from './gate-trio.ts'

export function canShowGate(stage: BattleStageId | undefined, roster: BattleUnitRosterEntry[]) {
  return hasGateScene(stage) && roster.length > 0 && roster.every((unit) => !!gateSprite(unit))
}

export interface Cast {
  at: number
  end: number
  contact: number
  slow?: { at: number; hit: number; end: number }
  entry: BattleLogEntry
  first: boolean
  targets: TimelineEvent[]
  responses?: TimelineEvent[]
  leap?: Leap
  weapon?: NonNullable<ReturnType<typeof gateWeapon>>
  ultimate?: {
    style: GateStyle
    technique?: GateTechnique
    motion?: GateTechnique | GateStyle
    effects: TimelineEvent[]
    actor: BattleUnitRosterEntry
    name: string
    wide: boolean
    art: ReturnType<typeof gateUltimateArt>
  }
}
export type GatePlan = ReturnType<typeof directGate>

/** 每个施法只有一次起势，命中、回血、援护等仍在各自日志时刻播放。 */
export function directGate(tl: BattleTimeline) {
  const battleEnd = tl.duel?.outro ?? tl.victoryAt ?? tl.duration
  const casts: Cast[] = []
  const spent = new Set<string>()
  const statuses = new Map<Cast, TimelineEvent[]>()
  let response: BattleLogEntry | undefined
  let cast: Cast | undefined
  for (const ev of tl.events) {
    const e = ev.entry
    if (e.kind === 'skill' || e.kind === 'round' || e.kind === 'end') {
      if (cast) {
        cast.end = Math.min(cast.end, ev.at)
      }
      cast = undefined
      response = undefined
    }
    if (e.kind === 'skill') {
      const ultimate = !!e.charge?.spent
      cast = {
        at: ev.at,
        end: Math.min(battleEnd, ev.at + (ultimate ? 1180 : 680)),
        contact: ev.at + 300,
        entry: e,
        first: ultimate && !spent.has(e.actorId),
        targets: [],
      }
      casts.push(cast)
      if (ultimate) spent.add(e.actorId)
    } else if (cast && e.actionId !== undefined && e.actionId === cast.entry.actionId && e.targetId) {
      // 仅终结技的齐射与追击走独立特效。普攻的破盾追击、转击仍归入原出手者的 targets。
      if (e.kind === 'followup' && cast.entry.charge?.spent) {
        response = e
        continue
      }
      if (
        response &&
        e.kind === 'damage' &&
        e.actorId === response.actorId &&
        e.targetId === response.targetId
      ) {
        if (e.amount > 0) {
          ;(cast.responses ??= []).push(ev)
          cast.end = Math.min(battleEnd, Math.max(cast.end, ev.at + 150))
        }
        if (!e.absorbed) response = undefined
        continue
      }
      if (e.actorId !== cast.entry.actorId) continue
      // 对纯增减益、控制和持续效果，零伤害也有真实落点。回合末的持续扣血不属于出手。
      if (
        e.kind === 'buff' ||
        e.kind === 'debuff' ||
        e.kind === 'control' ||
        (e.kind === 'tactic' && e.skillStatus !== undefined) ||
        (e.kind === 'dot' && !e.amount)
      ) {
        if (!statuses.has(cast)) statuses.set(cast, [])
        statuses.get(cast)!.push(ev)
        cast.end = Math.min(battleEnd, Math.max(cast.end, ev.at + 150))
        continue
      }
      if (!['damage', 'shield', 'heal'].includes(e.kind)) continue
      if (e.amount <= 0) continue
      cast.targets.push(ev)
      // 群攻按实际受击者依次落点。最后一击也要留在同一次施法内。
      cast.end = Math.min(battleEnd, Math.max(cast.end, ev.at + 150))
      if (cast.targets.length === 1) cast.contact = Math.min(cast.end - 100, ev.at)
    }
  }
  const roster = new Map(tl.roster.map((u) => [u.id, u]))
  for (const action of casts) {
    const actor = roster.get(action.entry.actorId)
    if (!actor) continue
    const sprite = gateSprite(actor)
    if (!sprite) continue
    const { skill, charge } = action.entry
    const marks = statuses.get(action)
    if (!action.targets.length && marks) {
      action.targets = marks
      action.contact = marks[0].at
    }
    if ((actor.side === 'ally' || actor.mirror) && charge?.spent && skill?.kind === 'ultimate' && action.targets.length) {
      const wide = Object.values(projectState(tl, action.at).units).some((unit) => unit.warning)
      const technique = gateTechnique(sprite)
      const effects = [...action.targets, ...(action.responses ?? [])]
      if (technique && isSignature(technique) && marks && marks !== action.targets) effects.push(...marks)
      effects.sort((a, b) => a.at - b.at)
      action.ultimate = {
        style: sprite.style,
        technique,
        motion: sprite.splash,
        effects,
        actor,
        name: skill.name,
        wide,
        art: gateUltimateArt(actor.defId),
      }
    }
    if (!charge?.spent && action.targets.length && (actor.side === 'ally' || actor.mirror)) {
      action.weapon = gateWeapon(sprite)
    }
    const style = sprite.melee
    if (!style || (action.ultimate && sprite.rangedUltimate)) continue
    const hit = action.targets.find((ev) => {
      const target = roster.get(ev.entry.targetId)
      return ev.entry.kind === 'damage' && target && target.side !== actor.side
    })
    if (hit) action.leap = planLeap(action, hit, style)
  }
  const ultimates = casts.filter((c): c is Cast & { ultimate: NonNullable<Cast['ultimate']> } => !!c.ultimate)
  const boss = planBoss(tl, casts)
  const contacts = planContacts(tl, casts)
  const arrival = planArrival(tl)
  const duets = planDuets(tl)
  const trios = planTrios(tl)
  for (const cue of duets) {
    cue.wide = Object.values(projectState(tl, cue.at).units).some((unit) => unit.warning)
  }
  return {
    casts,
    tl,
    ultimates,
    boss,
    contacts,
    strikes: [...contacts.values()],
    arrival,
    duets,
    trios,
    blasts: planBlasts(tl),
    pace: planPace(ultimates, contacts, duets, trios, arrival, boss),
  }
}

// 普通伤害、反伤、暴击均以实际扣血事件为准。群体大招只在第一处有效命中时产生重震。
function planContacts(tl: BattleTimeline, casts: Cast[]) {
  const roster = new Map(tl.roster.map((u) => [u.id, u]))
  const heavy = new Set<TimelineEvent>()
  const damaging = ({ entry: e }: TimelineEvent) => e.kind === 'damage' && !e.absorbed && e.amount > 0
  for (const cast of casts) {
    if (!cast.entry.charge?.spent && cast.entry.bossCue !== 'release') continue
    const hit = (cast.ultimate?.effects ?? cast.targets).find(damaging)
    if (hit) heavy.add(hit)
  }
  const hits = new Map<number, Contact>()
  // 连击只认同一回合、同一行动对同一目标的实伤。群攻、回合末扣血和反伤不累计。
  const counts = new Map<string, number>()
  let action: number | undefined
  let round: number | undefined
  for (const ev of tl.events) {
    const e = ev.entry
    // 引爆打在护盾上照样有重击的手感，只是不计入连击
    if (!damaging(ev) && !(e.detonate && e.absorbed)) continue
    const actor = roster.get(e.actorId)
    const target = roster.get(e.targetId)
    if (!actor || !target) continue
    // 波及只算普通命中，免得一次引爆连停好几下
    const blast = e.detonate && !e.detonate.splash ? e.detonate.archetype : undefined
    const kind = e.bossCue === 'thorns' ? 'thorns' : e.crit ? 'crit' : heavy.has(ev) || blast || e.trio ? 'heavy' : 'normal'
    let combo = 1
    if (actor.side === 'ally' && target.side === 'enemy' && kind !== 'thorns' && !e.absorbed && e.actionId !== undefined) {
      if (round !== e.round || action !== e.actionId) counts.clear()
      action = e.actionId
      round = e.round
      combo += counts.get(target.id) ?? 0
      counts.set(target.id, combo)
    }
    hits.set(ev.at, {
      at: ev.at,
      actor,
      target,
      kind,
      combo,
      finisher: (actor.side === 'ally' || actor.mirror === true) && heavy.has(ev),
      ...(blast ? { blast } : {}),
      ...(e.trio ? { trio: true } : {}),
    })
  }
  return hits
}

export interface Contact {
  at: number
  actor: BattleUnitRosterEntry
  target: BattleUnitRosterEntry
  kind: 'normal' | 'heavy' | 'crit' | 'thorns'
  combo: number
  finisher: boolean
  /** 引爆的是哪个流派 */
  blast?: ArchetypeId
  /** 群英合击里的一击 */
  trio?: boolean
}

// 在起跳前的 40ms 里展开立绘，战报仍只有一个时钟。命中窗口略微放慢，留出余光。
const INTRO_MS = 40
const INTRO_AT_1X = 1060
export function fullCut(c: Cast | undefined, mode: CloseupMode, speed: number) {
  return !!c?.ultimate && !c.ultimate.wide && speed <= 2 && (mode === 'all' || (mode === 'first' && c.first))
}

/** 首领窗口与终结技命中重叠时取较慢者，预先切片避免按帧重复减速。 */
function planPace(
  ultimates: Cast[],
  contacts: Map<number, Contact>,
  duets: PartnerCue[],
  trios: TrioCue[],
  arrival: ReturnType<typeof planArrival>,
  boss?: BossPlan,
) {
  const shots = ultimates.flatMap((cast) => {
    const strike = cast.ultimate?.effects.find((ev) => contacts.get(ev.at)?.finisher)?.at
    const focus = strike ?? cast.contact
    // 只为首次造成实伤的落点安排慢动作。护盾吸收、援护和持续扣血没有重击。
    const slow =
      strike === undefined
        ? undefined
        : {
            at: Math.max(cast.at + INTRO_MS, strike - 80),
            hit: strike,
            end: Math.min(cast.end, strike + 90),
          }
    cast.slow = slow
    return [
      { at: cast.at, end: cast.at + INTRO_MS, factor: INTRO_AT_1X / INTRO_MS, cast },
      ...(slow
        ? [
            { at: slow.at, end: slow.hit, factor: 2.8, cast },
            { at: slow.hit, end: slow.hit + 12, factor: 5, cast },
            { at: slow.hit + 12, end: slow.end, factor: 3.3, cast },
          ]
        : []),
      { at: focus - 140, end: Math.min(cast.end, focus + 150), factor: 1.8, cast },
    ]
  })
  // 将暴击、引爆和合击后的 12ms 展开成 84ms。与首领阶段互斥的伤害事件共享同一条时间轴。
  const pauses = [...contacts.values()]
    .filter((c) => c.kind === 'crit' || c.blast || c.trio)
    .map((c) => ({ at: c.at, end: c.at + 12, factor: 7 }))
  const cues = [...(boss?.cues ?? []), ...pauses, ...(arrival ? [arrival] : [])]
  const points = [...new Set([...shots, ...cues, ...duets, ...trios.map(({ at, cut }) => ({ at, end: cut }))].flatMap((w) => [w.at, w.end]))].sort(
    (a, b) => a - b,
  )
  return points.slice(1).flatMap((end, i) => {
    const at = points[i]
    const shot = shots.find((s) => s.at <= at && s.end > at)
    const factor = cues.reduce((f, c) => (c.at <= at && c.end > at ? Math.max(f, c.factor) : f), 1)
    const duet = duetAt(duets, at)?.cue
    const cue = trioAt(trios, at)
    const trio = cue && at < cue.cut ? cue : undefined
    return shot || duet || trio || factor > 1 ? [{ at, end, shot, duet, trio, baseFactor: factor }] : []
  })
}

/** 分段换算播放时间，跨过边界的余量继续消费，低帧率下也不会跳过整段特写。 */
export function advanceGateTime(
  plan: GatePlan,
  from: number,
  elapsed: number,
  mode: CloseupMode,
  speed: number,
) {
  let t = from
  let left = elapsed * speed
  if (speed > 2) return Math.min(plan.tl.duration, t + left)
  for (let i = Math.max(0, startedCount(plan.pace, from) - 1); i < plan.pace.length; i++) {
    const { at, end, shot, duet, trio, baseFactor } = plan.pace[i]
    if (at >= t + left) break
    if (end <= t) continue
    const factor = Math.max(
      baseFactor,
      shot && fullCut(shot.cast, mode, speed) ? shot.factor : 1,
      duet && fullDuet(duet, mode, speed) ? 2.8 : 1,
      trio && fullTrio(trio, mode, speed) ? TRIO_FACTOR : 1,
    )
    if (factor === 1) continue
    if (t < at) {
      left -= at - t
      t = at
    }
    const cost = (end - t) * factor
    if (left <= cost) return t + left / factor
    t = end
    left -= cost
  }
  return Math.min(plan.tl.duration, t + left)
}

export function gateMoment(plan: GatePlan, state: BattleState, t: number, mode: CloseupMode, speed: number) {
  // 全部敌人退场后，本回合仍可能有无目标施法。战报保留，画面只演仍有受益者的行动。
  // 上一次施法在下一次起手前结束，只需检查离 t 最近的一条。
  const index = startedCount(plan.casts, t) - 1
  const candidate = plan.casts[index]
  const empty =
    candidate &&
    !candidate.targets.length &&
    plan.boss &&
    state.units[plan.boss.actor.id].deathAt !== undefined &&
    !plan.tl.roster.some(
      (u) => u.side === 'enemy' && state.units[u.id].visible && state.units[u.id].deathAt === undefined,
    )
  const cast = candidate && t < candidate.end && !empty ? candidate : undefined
  const warning = Object.values(state.units).find((u) => u.warning)?.warning
  const eligible = (c?: Cast) => !warning && fullCut(c, mode, speed)
  const cinematic = eligible(cast)
  const slow = cinematic && cast?.slow && t >= cast.slow.at && t < cast.slow.end ? cast.slow : undefined
  const intro = cinematic && cast && t < cast.at + INTRO_MS ? (t - cast.at) / INTRO_MS : undefined
  const phase = cast ? (t - cast.at) / (cast.end - cast.at) : 0
  const focus = cinematic ? Math.sin(Math.PI * phase) ** 2 : 0
  // 连续终结技之间保持推近，焦点沿各自动作起落，群攻与预告仍回到全景。
  const adjacent = plan.casts[index + (phase < 0.5 ? -1 : 1)]
  const joined =
    cinematic &&
    cast &&
    eligible(adjacent) &&
    (phase < 0.5 ? adjacent.end === cast.at : cast.end === adjacent.at)
  const zoom = joined ? 0.7 + 0.3 * focus : focus
  const recent: TimelineEvent[] = []
  for (let i = state.eventIndex - 1; i >= 0; i--) {
    const ev = plan.tl.events[i]
    if (ev.at < t - 880) break
    recent.push(ev)
  }
  const contact = recent.length && t - recent[0].at < 185 ? plan.contacts.get(recent[0].at) : undefined
  const combo = recent.find((ev) => t - ev.at < 600 && (plan.contacts.get(ev.at)?.combo ?? 0) > 1)
  return {
    cast,
    warning,
    cinematic,
    intro,
    slow,
    focus,
    zoom,
    recent,
    contact,
    combo: combo && plan.contacts.get(combo.at),
  }
}
export type GateMoment = ReturnType<typeof gateMoment>

/** 所有坐标为逻辑像素。队员下方预留血条、蓄力点、名牌，移动时名牌仍留在阵位。 */
export function gatePosition(
  u: BattleUnitRosterEntry,
  w: number,
  h: number,
  enemyRear = false,
  ranks?: ReturnType<typeof summonRanks>,
) {
  const ally = u.side === 'ally'
  const boss = !!u.mechanic
  const rank = Math.floor(u.slot / 3)
  const col = u.slot % 3
  const spacing = Math.min(h * 0.222, w * 0.44)
  const feet = h - 47
  if (!ally && ranks) {
    // 前排居两翼，后排仍按真实列号排列。名牌和血条在单位脚底以下 38px。
    const top = 94
    const label = 38
    const size = Math.max(1, Math.min(w * 0.205, (h * 0.5 - top - label * 2) / 2))
    if (!boss) {
      const x = w * (0.5 + (col - 1) * 0.358)
      const y = rank === 0 ? h * 0.5 - label : top + size
      return { x, y, size, height: size, minTop: y - size - 1 }
    }
    const y = h * (0.46 - 0.046 * ranks.flanks + 0.062 * ranks.rear)
    const available = y - top - (size + label) * ranks.rear
    const width = Math.max(1, Math.min(w * (0.97 - 0.495 * ranks.flanks), available * 1.5))
    return { x: w / 2, y, size: width, height: (width * 2) / 3, minTop: 0 }
  }
  if (enemyRear && !ally && !boss) {
    // 第三关的两只怪同列。给后排名牌留出 42px，蓄力时也不遮住前排。
    const size = Math.max(1, Math.min(w * 0.29, (h * 0.44 - 88 - 42) / 2))
    const y = h * 0.44 - rank * (size + 42)
    return { x: w * (0.5 + (col - 1) * 0.259), y, size, height: size, minTop: y - size - 1 }
  }
  const y = boss ? h * 0.46 : ally ? feet - (1 - rank) * spacing : h * (0.393 - rank * 0.135)
  const x = boss ? w / 2 : w * (0.5 + (col - 1) * (ally ? 0.306 : 0.259))
  const size = boss
    ? Math.max(1, Math.min(w * 0.97, (y - 94) * 1.5))
    : ally
      ? Math.min(w * 0.296, spacing - 38)
      : Math.min(w * 0.38, h * 0.222)
  const minTop = ally && rank === 1 ? y - spacing + 36 : 0
  return { x, y, size, height: boss ? (size * 2) / 3 : size, minTop }
}
