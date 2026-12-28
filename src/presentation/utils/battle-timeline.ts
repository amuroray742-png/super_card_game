/**
 * 战斗回放时间轴（§6.3 战斗演出）。
 *
 * 设计要点：**画面是时间的纯函数 f(t)**，不做增量状态累积。
 *   - 倍速 = `t += dt × speed`
 *   - 跳回合 = 直接把 t 设为该回合锚点
 *   - 重播 = t = 0
 * 三者都不需要额外状态，也就不会出现「快进后血条对不上」。
 *
 * ⚠ 本模块**零 DOM 依赖**，因此可以直接在 Node 下单测：
 *   渲染器（BattleCanvas.vue）只负责把 `projectState` / `collectEffects`
 *   的结果画出来，不做任何战斗判定。
 *
 * ⚠ 表现层**不得自行推导战斗事实**（AGENTS.md 铁律 #16）：
 *   死亡、职业、五行、是否 BOSS、出场回合全部来自 core 的事件流与名册。
 */
import type { BattleCondition, BattleLogEntry, BattleLogKind, BattleResult, BattleUnitRosterEntry } from '../../core/model/types.ts'
import type { DuelField } from '../../core/config/art.ts'

/**
 * 每类事件的**基础时长**（毫秒，1× 速度）。
 *
 * 这些是演出节奏，不是游戏数值：伤害要快、死亡要留白、回合要顿一下。
 * 1× 速度下整场战斗落在 25~40 秒。
 */
export const EVENT_DURATION: Record<BattleLogKind, number> = {
  round: 260,
  skill: 300,
  damage: 190,
  heal: 190,
  shield: 190,
  buff: 200,
  debuff: 200,
  control: 240,
  dot: 190,
  death: 320,
  summon: 380,
  end: 400,
  /** 蓄力预告：要让玩家看清「要来了什么、什么时候来」 ⇒ 留白长一点 */
  telegraph: 420,
  /** 打断：短促有力 */
  interrupt: 260,
  /** 战术决策（保留满格 / 放弃治疗）：略长，便于读懂原因 */
  tactic: 320,
  /** 追击 / 转击 */
  followup: 220,
  /** 援护改判 */
  guard: 240,
}

/** 血条补间时长（毫秒）：血量不是瞬跳，而是滑过去 */
export const HP_TWEEN_MS = 180
/** 技能闪光时长（施法者头像脉冲） */
export const FLASH_MS = 220
/** 受击红闪时长 */
export const HIT_FLASH_MS = 140
/** 飘字存活时长 */
export const FLOAT_MS = 900
/** 同目标飘字合并窗口：窗口内的伤害数字累加，不刷屏 */
export const FLOAT_MERGE_MS = 300

/** 时间轴上的一个事件 */
export interface TimelineEvent {
  entry: BattleLogEntry
  /** 事件开始时刻（毫秒，1× 速度） */
  at: number
}

/** 战斗时间轴 */
export interface BattleTimeline {
  events: TimelineEvent[]
  /** 总时长（毫秒，1× 速度） */
  duration: number
  /** 仅胜利的像素回放有尾声，战报和回合锚点保持原时间。 */
  victoryAt?: number
  /** 双方对峙复用首回合空档，退场与个人特写在战报结束后播放。 */
  duel?: {
    field: DuelField
    outro: number
    mvp?: { at: number; actor: BattleUnitRosterEntry; damage: number; heal: number }
  }
  /** 回合锚点：进度条分段与跳转用 */
  rounds: { round: number; at: number }[]
  /** 名册快照（初始血量、出场回合等） */
  roster: BattleUnitRosterEntry[]
  /** 只在编排时生成。按固定事件间隔保存起点，查询顺序不影响结果。 */
  checkpoints: BattleState[]
  effects: BattleEffect[][]
}

/** 某个单位在某一时刻的状态 */
export interface UnitState {
  id: string
  /** 目标血量（事件发生后的值） */
  hp: number
  maxHp: number
  alive: boolean
  /** 援军未出场时为 false（出场回合由 core 的 `appearRound` 给出） */
  visible: boolean
  /** 本次血量变化前的血量（补间起点） */
  hpFrom: number
  /** 本次血量变化发生的时刻 */
  hpChangedAt: number
  /**
   * **当前蓄力格数**（core 的技能条目给出）。
   *
   * ⚠ 蓄力是**每场战斗内**的状态：开场 0 格，由普攻 / 战技逐次累积。
   */
  charge: number
  /**
   * **蓄力上限**（core 的技能条目给出）。
   *
   * ⚠ 开局是 0 —— 单位还没出手时，core 尚未把这个数告诉我们
   *   ⇒ 表现层不许自己填一个（那会变成第二份口径）。
   */
  chargeMax: number
  shield?: number
  conditions?: readonly BattleCondition[]
  warning?: BattleLogEntry
  deathAt?: number
}

/** 某一时刻的战场状态 */
export interface BattleState {
  units: Record<string, UnitState>
  /** 当前回合 */
  round: number
  /** 已经发生的事件数 */
  eventIndex: number
}

/** 特效类型 */
export type BattleEffectKind =
  | 'float-damage'
  | 'float-crit'
  /** 引爆流派状态的重击，单独显示 */
  | 'float-blast'
  /** 流派连携跟上的一击 */
  | 'float-chain'
  /** 引爆的重击被护盾全部吸收 */
  | 'float-blast-absorb'
  | 'float-absorb'
  | 'float-heal'
  | 'float-shield'
  | 'flash'
  | 'hit'
  | 'death'
  | 'summon'

/** 一个瞬时特效 */
export interface BattleEffect {
  kind: BattleEffectKind
  /** 承受者 id */
  targetId: string
  /** 施法者 id（闪光用） */
  actorId: string
  /** 数值（飘字内容） */
  value: number
  /** 效果起始时刻 */
  at: number
  /** 效果总时长 */
  duration: number
  /** 归一化进度 0~1（渲染时算，避免各处重复算） */
  progress: number
}

/**
 * 由战报构建时间轴。
 *
 * @param log    core 产出的战斗事件流
 * @param roster core 产出的参战名册（初始血量 / 出场回合 / 职业 / 五行 / BOSS 机制）
 */
export function buildTimeline(log: BattleLogEntry[], roster: BattleUnitRosterEntry[], victory = false): BattleTimeline {
  const events: TimelineEvent[] = []
  const rounds: { round: number; at: number }[] = []
  let at = 0
  for (const entry of log) {
    events.push({ entry, at })
    if (entry.kind === 'round') rounds.push({ round: entry.round, at })
    at += EVENT_DURATION[entry.kind] ?? 200
  }
  const checkpoints = [initialState(roster)]
  for (let end = BLOCK; end <= events.length; end += BLOCK) {
    checkpoints.push(readBlock(events, roster, checkpoints[checkpoints.length - 1], end))
  }
  const curtain = victory && events.length ? { victoryAt: at, duration: at + 1680 } : { duration: at }
  return { events, ...curtain, rounds, roster, checkpoints, effects: indexEffects(events) }
}

const BLOCK = 16

export function gateTimeline(battle: BattleResult, field?: DuelField): BattleTimeline {
  const tl = buildTimeline(battle.log, battle.roster, battle.win)
  if (!field || !tl.events.length) return tl
  const outro = tl.victoryAt ?? tl.duration
  const actor = tl.roster.find(u => u.side === 'ally' && u.id === battle.allyMvpId)
  const at = battle.win ? tl.duration : outro + 1450
  const mvp = actor && {
    at, actor, damage: battle.damageById[actor.id] ?? 0, heal: battle.healById[actor.id] ?? 0,
  }
  return { ...tl, duel: { field, outro, mvp }, duration: at + (mvp ? 2020 : 0) }
}

/** 返回 t 时已经开始的事件数。与二分查找配套的区间是 [at, next.at)。 */
export function startedCount(events: readonly { at: number }[], t: number) {
  let lo = 0
  let hi = events.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (events[mid].at <= t) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * 时刻 t **已经发生**的战报条目（文字战报列表用）。
 *
 * ⚠ 与画面同源：条目范围由时间推导，表现层不自行判断「哪些事件算发生了」，
 *   也不自行拼装战报文字——文案一律取 core 产出的 `entry.text`。
 *   与 `projectState(t).eventIndex` 等价（`timeline.events` 与 `log` 一一对应）。
 */
export function visibleLogEntries(timeline: BattleTimeline, t: number): BattleLogEntry[] {
  const out: BattleLogEntry[] = []
  for (const ev of timeline.events) {
    if (ev.at > t) break
    out.push(ev.entry)
  }
  return out
}

/**
 * 时刻 t 的战场状态。
 *
 * 血量按事件累加；「本次变化前 / 变化后 / 变化时刻」一并返回，
 * 由渲染层用 `tweenedHp` 插值出平滑血条。
 */
export function projectState(timeline: BattleTimeline, t: number): BattleState {
  const end = startedCount(timeline.events, t)
  return readBlock(timeline.events, timeline.roster, timeline.checkpoints[Math.floor(end / BLOCK)], end)
}

function initialState(roster: BattleUnitRosterEntry[]): BattleState {
  const units: Record<string, UnitState> = {}
  for (const u of roster) {
    units[u.id] = {
      id: u.id,
      hp: u.maxHp,
      maxHp: u.maxHp,
      alive: true,
      visible: u.appearRound <= 1,
      hpFrom: u.maxHp,
      hpChangedAt: 0,
      charge: 0,
      chargeMax: 0,
    }
  }

  return { units, round: 0, eventIndex: 0 }
}

function readBlock(events: TimelineEvent[], roster: BattleUnitRosterEntry[], base: BattleState, end: number) {
  const units: Record<string, UnitState> = {}
  for (const u of roster) units[u.id] = { ...base.units[u.id] }
  let round = base.round
  for (let i = base.eventIndex; i < end; i++) {
    const ev = events[i]
    const e = ev.entry
    for (const { id, active } of e.conditionChanges ?? []) {
      if (units[id]) units[id].conditions = active.length ? active : undefined
    }
    if (e.kind === 'round') {
      round = e.round
      // 兜底：援军若因战报截断而没有出场事件，最迟下一回合也要出现，
      // 否则画面上会永远少一个人。正常情况下由 summon 事件精确控制。
      for (const u of roster) {
        if (u.appearRound < e.round && units[u.id].alive) units[u.id].visible = true
      }
      continue
    }
    // 蓄力进度：**技能条目**带「行动后的蓄力状态」（core 给的战斗事实）
    //
    // ⚠ 必须放在 `targetId` 查找**之前**：增益类技能可能没有目标
    //   （`targetId` 为空）⇒ 放后面会被 `continue` 跳过，蓄力就不动了。
    const source = units[e.actorId]
    if (source && e.kind === 'telegraph') source.warning = e
    // 引爆护盾时，用掉的是出手者自己的盾
    if (source && e.detonate?.shieldLeft !== undefined) source.shield = e.detonate.shieldLeft
    if (e.chargeGain && units[e.chargeGain.id]) {
      units[e.chargeGain.id].charge = e.chargeGain.cur
      units[e.chargeGain.id].chargeMax = e.chargeGain.max
    }
    if (source && e.kind === 'skill') source.warning = undefined
    if (e.kind === 'skill' && e.charge) {
      const actor = units[e.actorId]
      if (actor) {
        actor.charge = e.charge.cur
        actor.chargeMax = e.charge.max
      }
    }
    const target = units[e.targetId]
    if (!target) continue
    if (e.shieldState) target.shield = e.shieldState.remaining
    if (e.kind === 'interrupt' || e.kind === 'death') target.warning = undefined
    switch (e.kind) {
      case 'damage':
      case 'dot': {
        if (e.absorbed || e.amount <= 0) break
        setHp(target, Math.max(0, target.hp - e.amount), ev.at)
        // 镜像试炼在回合末才统一发出 death，零血量期间仍可能有合法出手。
        break
      }
      case 'heal': {
        setHp(target, Math.min(target.maxHp, target.hp + e.amount), ev.at)
        break
      }
      case 'death': {
        target.deathAt = ev.at
        target.conditions = undefined
        setHp(target, 0, ev.at)
        target.alive = false
        break
      }
      case 'summon': {
        const arrival = roster.find(u => u.id === e.targetId)
        if (arrival) for (const old of roster) {
          if (old.side === arrival.side && old.slot === arrival.slot && !units[old.id].alive) units[old.id].visible = false
        }
        target.visible = true
        break
      }
      default:
        break
    }
  }
  return { units, round, eventIndex: end }
}

function setHp(unit: UnitState, hp: number, at: number) {
  if (hp === unit.hp) return
  unit.hpFrom = unit.hp
  unit.hp = hp
  unit.hpChangedAt = at
}

/**
 * 补间后的显示血量（血条用）。
 *
 * 变化发生后按 easeOut 滑向新值，避免血条瞬跳。
 */
export function tweenedHp(unit: UnitState, t: number): number {
  if (unit.hpChangedAt >= t) return unit.hpFrom
  const p = Math.min(1, (t - unit.hpChangedAt) / HP_TWEEN_MS)
  const eased = 1 - (1 - p) * (1 - p)
  return unit.hpFrom + (unit.hp - unit.hpFrom) * eased
}

/**
 * 时刻 t 的瞬时特效（飘字 / 闪光 / 受击 / 死亡 / 入场）。
 *
 * 全部由时间推导（不是累积出来的），因此任意跳转都自洽。
 */
export function collectEffects(timeline: BattleTimeline, t: number): BattleEffect[] {
  const active = timeline.effects[startedCount(timeline.events, t) - 1]
  if (!active) return []
  const result: BattleEffect[] = []
  for (const e of active) {
    if (t < e.at + e.duration) result.push({ ...e, progress: (t - e.at) / e.duration })
  }
  return result
}

/** 飘字合并依赖首击时刻。逐事件保存当时的活跃特效，防止后来的暴击、更大数值或免疫回写到早期画面。 */
function indexEffects(events: TimelineEvent[]) {
  const frames: BattleEffect[][] = []
  let out: BattleEffect[] = []
  let floats: BattleEffect[] = []
  for (const ev of events) {
    out = out.filter(f => f.at + f.duration > ev.at)
    floats = floats.filter(f => f.at + f.duration > ev.at)
    const e = ev.entry
    switch (e.kind) {
      case 'damage':
      case 'dot': {
        if (e.immuneElement) {
          // 免疫时收起这个目标上一击的伤害数字，避免玩家把它误读为免疫仍扣血。
          for (let i = floats.length - 1; i >= 0; i--) {
            const f = floats[i]
            if (f.targetId !== e.targetId) continue
            f.duration = Math.min(f.duration, ev.at - f.at)
            floats.splice(i, 1)
          }
          break
        }
        if (e.amount <= 0) break
        // 全额吸收的 amount 就是吸收量。破盾后有溢出时 amount 仅代表伤害。
        if (!e.absorbed && e.shieldState?.absorbed) {
          out.push({
            kind: 'float-absorb', targetId: e.targetId, actorId: e.actorId,
            value: e.shieldState.absorbed, at: ev.at, duration: FLOAT_MS, progress: 0,
          })
        }
        if (e.kind === 'damage') out.push({
          kind: 'hit', targetId: e.targetId, actorId: e.actorId, value: e.amount,
          at: ev.at, duration: HIT_FLASH_MS, progress: 0,
        })
        // 护盾吸收和生命损失必须分开，避免同窗支援/伤害被合并。
        const blast = !!e.detonate
        const chain = !!e.chain && !e.absorbed
        const merged = !blast && !chain && floats.find(
          (f) => f.targetId === e.targetId && !['float-blast', 'float-blast-absorb', 'float-chain'].includes(f.kind) && (f.kind === 'float-absorb') === !!e.absorbed &&
            ev.at - f.at <= FLOAT_MERGE_MS,
        )
        if (merged) {
          merged.value += e.amount
          merged.duration = Math.max(merged.duration, ev.at + FLOAT_MS - merged.at)
          if (e.crit) merged.kind = 'float-crit'
          break
        }
        const effect: BattleEffect = {
          kind: blast ? (e.absorbed ? 'float-blast-absorb' : 'float-blast') : chain ? 'float-chain' : e.absorbed ? 'float-absorb' : e.crit ? 'float-crit' : 'float-damage',
          targetId: e.targetId,
          actorId: e.actorId,
          value: e.amount,
          at: ev.at,
          duration: FLOAT_MS,
          progress: 0,
        }
        floats.push(effect)
        out.push(effect)
        break
      }
      case 'heal': {
        if (e.amount <= 0) break
        const effect: BattleEffect = {
          kind: 'float-heal',
          targetId: e.targetId,
          actorId: e.actorId,
          value: e.amount,
          at: ev.at,
          duration: FLOAT_MS,
          progress: 0,
        }
        out.push(effect)
        break
      }
      case 'shield': {
        out.push({
          kind: 'float-shield',
          targetId: e.targetId,
          actorId: e.actorId,
          value: e.amount,
          at: ev.at,
          duration: FLOAT_MS,
          progress: 0,
        })
        break
      }
      case 'skill': {
        out.push({
          kind: 'flash',
          targetId: e.actorId,
          actorId: e.actorId,
          value: 0,
          at: ev.at,
          duration: FLASH_MS,
          progress: 0,
        })
        break
      }
      case 'death': {
        out.push({
          kind: 'death',
          targetId: e.targetId,
          actorId: e.actorId,
          value: 0,
          at: ev.at,
          duration: EVENT_DURATION.death,
          progress: 0,
        })
        break
      }
      case 'summon': {
        out.push({
          kind: 'summon',
          targetId: e.targetId,
          actorId: e.actorId,
          value: 0,
          at: ev.at,
          duration: EVENT_DURATION.summon,
          progress: 0,
        })
        break
      }
      default:
        break
    }
    frames.push(out.filter(f => f.at + f.duration > ev.at).map(f => ({ ...f })))
  }
  return frames
}
