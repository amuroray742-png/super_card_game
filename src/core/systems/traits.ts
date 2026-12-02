/**
 * **个人特长的执行**（设计稿 §4）。
 *
 * ⚠ 引擎按 `trait.kind` 分派，**禁止硬编码角色 id**（铁律 #3）。
 *   每条特长都必须真的被执行到 —— 「配置齐全 ≠ 功能可用」
 *   （历史教训同铁律 #18 / #22），由 `tests/unit/traits.test.ts` 逐条守护。
 *
 * ⚠ 本模块**不 import battle.ts**（避免循环依赖）：需要「再打一次」时
 *   由调用方把伤害函数作为回调传进来。
 */
import type {
  BattleContext,
  BattleLogEntry,
  BattleUnit,
  StatusEffect,
  TraitDef,
} from '../model/types.ts'
import { BATTLE, PVE_TACTICS } from '../config/economy.ts'
import type { Rng } from '../rng.ts'

/** 战斗环境（由 `battle.ts` 组装后传入）。 */
export interface TraitEnv {
  ctx: BattleContext
  rng: Rng
  round: number
  push: (entry: BattleLogEntry) => void
  damageById: Record<string, number>
  healById: Record<string, number>
  /** 直接伤害回调（避免 traits ↔ battle 循环依赖） */
  dealDamage: (source: BattleUnit, target: BattleUnit, ratio: number) => void
}

/** 一次主动行动的状态（追击 / 转击「一次行动最多追加一次」）。 */
export interface ActionState {
  /** 本次行动是否已经追加过一次追击 */
  followUpUsed: boolean
}

/** 本次直接伤害的结果（供特长判定）。 */
export interface DamageOutcome {
  hit?: boolean
  /** 本次是否**击碎**了目标的护盾 */
  shieldBroken: boolean
  /** 本次是否击败了目标 */
  killed: boolean
}

// ─────────────────────────── 基础查询 ───────────────────────────

/** 单位的特长定义。 */
export function traitOf(unit: BattleUnit): TraitDef | undefined {
  return unit.trait
}

/**
 * **治疗触发线**（血量比例）。
 *
 * ⚠ 贞德的 `healThreshold` 特长可覆盖全局值（0 = 用全局）。
 */
export function healThresholdOf(unit: BattleUnit): number {
  const trait = traitOf(unit)
  if (trait && trait.kind === 'healThreshold') {
    const custom = trait.params.healThreshold ?? 0
    if (custom > 0) return custom
  }
  return BATTLE.HEAL_HP_THRESHOLD
}

/** 血量比例最低的存活友方（并列按槽位序，与目标选择同口径）。 */
export function lowestAlly(unit: BattleUnit, all: BattleUnit[]): BattleUnit | null {
  // ⚠ 「同时结算」下，被打倒的单位血量已归零但尚未死亡 ⇒ 不能被治疗。
  const allies = all.filter((u) => u.side === unit.side && u.alive && u.hp > 0)
  if (allies.length === 0) return null
  const sorted = [...allies].sort(
    (a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.slot - b.slot || a.id.localeCompare(b.id),
  )
  return sorted[0]
}

/** 是否有人需要救治（血量比例**严格低于**阈值——恰好等于时保留治疗）。 */
export function needsHealing(unit: BattleUnit, all: BattleUnit[]): boolean {
  const lowest = lowestAlly(unit, all)
  if (!lowest) return false
  return lowest.hp / lowest.maxHp < healThresholdOf(unit)
}

// ─────────────────────────── 韩信 · 同列援护 ───────────────────────────

/**
 * **同列援护**（韩信）：敌方单体直接攻击指向后排队友时，改由韩信承受。
 *
 * ## 条件（全部满足才改判）
 *
 * 1. 攻击方是**敌方**；
 * 2. 原目标是**后排**友方（slot ≥ 3）；
 * 3. 韩信**存活**且位于**前排**（slot < 3）；
 * 4. 韩信与原目标**同列**（`slot % 3` 相同）；
 * 5. 韩信本回合**尚未**援护过（「每回合首次」）。
 *
 * ⚠ 改判后按**韩信自身属性**结算一次（正常的伤害流程）。
 *
 * ## `denied`：被「合围」封住的那次援护
 *
 * ⚠ 敌方**也会**援护（带 `cover` 技能的敌人会替同列后排挡刀），
 *   所以 `denyNextGuard` 不只会作用在我方身上——
 *   「合围」封住敌方援护时，这里要把**被拦下的那个援护者**报回去，
 *   由调用方（`battle.ts` 的 `intercept`）产出一条战报，
 *   否则玩家看不见「援护被吞了」（铁律 #27）。
 */
export function resolveGuardTarget(
  all: BattleUnit[],
  attacker: BattleUnit,
  target: BattleUnit,
): { target: BattleUnit; guard: BattleUnit | null; denied?: BattleUnit } {
  if (attacker.side === target.side) return { target, guard: null }
  if (target.slot < 3) return { target, guard: null }
  const column = target.slot % 3
  // ⚠ 「合围」封住的那一次援护要报回去（供调用方产出战报）；
  //   被封住的是**那一个单位**，同列的别的援护者仍然可以顶上（语义不变）。
  let denied: BattleUnit | undefined
  for (const unit of all) {
    if (!unit.alive) continue
    // ⚠ 「同时结算」下，血量已归零的单位不能作为援护对象。
    if (unit.hp <= 0) continue
    if (unit.side !== target.side) continue
    if (unit.slot >= 3) continue
    if (unit.slot % 3 !== column) continue
    if (unit.guardUsedThisRound) continue
    const trait = traitOf(unit)
    if (trait?.kind !== 'columnGuard' && !unit.guardedBySkill) continue
    if (unit.guardWoundedOnly && target.hp >= target.maxHp * PVE_TACTICS.rescueThreshold) continue
    if (unit.denyNextGuard) {
      unit.denyNextGuard = false
      denied = unit
      continue
    }
    unit.guardedBySkill = false
    return { target: unit, guard: unit }
  }
  return { target, guard: null, denied }
}

// ─────────────────────────── 诸葛亮 · 打断 ───────────────────────────

/**
 * **正在蓄力**的敌人（可打断目标）。
 *
 * ⚠ 只有「蓄力中且尚未被打断」的单位才算 —— 蓄力单位被控制后
 *   蓄力即取消（见 `battle.ts` 的 `interrupt` 分支）。
 */
export function chargingEnemy(unit: BattleUnit, all: BattleUnit[]): BattleUnit | null {
  for (const other of all) {
    if (other.side === unit.side) continue
    if (!other.alive) continue
    if (other.chargingSkillIndex < 0) continue
    // 倒数归零后至施法者实际行动前，预告仍可被打断。
    return other
  }
  return null
}

/** 单位是否有「控制类」技能（震慑 / 沉默）——可用来打断。 */
export function hasControlSkill(unit: BattleUnit): boolean {
  return unit.skills.some((s) => s.effects.some((e) => e.type === 'control'))
}

/** 单位是否有「治疗类」技能。 */
export function hasHealSkill(unit: BattleUnit): boolean {
  return unit.skills.some((s) => s.effects.some((e) => e.type === 'heal'))
}

/** 单位是否有「护盾类」技能。 */
export function hasShieldSkill(unit: BattleUnit): boolean {
  return unit.skills.some((s) => s.effects.some((e) => e.type === 'shield'))
}

// ─────────────────────────── 贞德 · 提前上盾 ───────────────────────────

/**
 * **已预告的群攻**（敌方）。
 *
 * ⚠ 贞德据此提前给受威胁友方上盾（设计稿 §4）。
 */
export function telegraphedAoe(unit: BattleUnit, all: BattleUnit[]): BattleUnit | null {
  for (const other of all) {
    if (other.side === unit.side) continue
    if (!other.alive) continue
    if (other.chargingSkillIndex < 0) continue
    if (other.chargeTurns <= 0) continue
    const skill = other.skills[other.chargingSkillIndex]
    if (!skill) continue
    if (skill.target !== 'allEnemies') continue
    return other
  }
  return null
}

// ─────────────────────────── 项羽 / 李白 · 追加动作 ───────────────────────────

/**
 * **直接命中之后的追加动作**。
 *
 * - 项羽（`shieldBreakFollowup`）：本人直接命中**击碎护盾** ⇒ 对**同一目标**追击一次；
 * - 李白（`executeRedirect`）：本人**单体**直接攻击**完成击败** ⇒ 转击另一名存活敌人。
 *
 * ⚠ 一次主动行动**最多追加一次**（`ActionState.followUpUsed`）。
 * ⚠ 限定原目标的追击随其死亡结束 —— 目标已倒下则不追击。
 */
export function afterDirectDamage(
  source: BattleUnit,
  target: BattleUnit,
  ratio: number,
  outcome: DamageOutcome,
  env: TraitEnv,
  state: ActionState,
  options: { singleTarget: boolean; all: BattleUnit[] },
): void {
  if (state.followUpUsed) return
  const trait = traitOf(source)
  if (!trait) return

  if (trait.kind === 'shieldBreakFollowup') {
    if (!outcome.shieldBroken) return
    if (!target.alive) return // 限定原目标：它倒了就不再追击
    state.followUpUsed = true
    const followRatio = trait.params.followUpRatio > 0 ? trait.params.followUpRatio : ratio
    env.push({
      round: env.round,
      kind: 'followup',
      actorId: source.id,
      targetId: target.id,
      amount: 0,
      text: `${source.name} 击碎护盾，对 ${target.name} 追击一次`,
    })
    env.dealDamage(source, target, followRatio)
    return
  }

  if (trait.kind === 'executeRedirect') {
    if (!options.singleTarget) return
    if (!outcome.killed) return
    const next = redirectTarget(source, options.all, target.id)
    if (!next) return // 没有转击对象（单一高血量目标）
    state.followUpUsed = true
    const followRatio = trait.params.followUpRatio > 0 ? trait.params.followUpRatio : ratio
    env.push({
      round: env.round,
      kind: 'followup',
      actorId: source.id,
      targetId: next.id,
      amount: 0,
      text: `${source.name} 击败 ${target.name}，转击 ${next.name}`,
    })
    env.dealDamage(source, next, followRatio)
  }
}

/**
 * **转击目标**（李白）：另一名存活的敌人。
 *
 * ⚠ 与普通单体目标选择同口径（最低血，并列按槽位序），但**排除**刚被击败的目标。
 */
export function redirectTarget(source: BattleUnit, all: BattleUnit[], deadId: string): BattleUnit | null {
  const enemies = all.filter(
    (u) => u.side !== source.side && u.alive && u.hp > 0 && u.id !== deadId,
  )
  if (enemies.length === 0) return null
  const sorted = [...enemies].sort(
    (a, b) => a.hp - b.hp || a.slot - b.slot || a.id.localeCompare(b.id),
  )
  return sorted[0]
}

// ─────────────────────────── 拿破仑 · 续接 ───────────────────────────

/**
 * **续接判定**（拿破仑）：已有同源同属性效果 ⇒ 刷新持续回合而不是叠加。
 *
 * ⚠ `addStatus` 本身就是「刷新」（取更长的回合与更大的值），
 *   这里只负责**判定并落日志**，让战报能看出「续接」而不是「叠加」。
 */
export function isRetained(
  unit: BattleUnit,
  kind: 'buff' | 'debuff',
  stat: string | undefined,
  sourceId: string,
): boolean {
  return unit.statuses.some(
    (s) => s.kind === kind && s.sourceId === sourceId && s.stat === stat,
  )
}

// ─────────────────────────── 毕昇 · 墨印扩散 ───────────────────────────

/**
 * **召唤物应当继承的墨印**。
 *
 * ## 规则
 *
 * 被召唤单位（BOSS）的本体身上带着「墨印」，且这枚墨印的来源
 * 拥有 `markSpread` 特长 ⇒ 本体召出的援军**入场时各获得同源墨印**。
 *
 * ⚠ 继承链的源头记在 `markFrom`（战报据此能看出墨印从谁扩散来）。
 */
export function inheritedMarks(summoner: BattleUnit, all: BattleUnit[]): StatusEffect[] {
  const out: StatusEffect[] = []
  for (const status of summoner.statuses) {
    if (status.kind !== 'mark') continue
    const owner = all.find((u) => u.id === status.sourceId)
    if (!owner) continue
    const trait = traitOf(owner)
    if (!trait || trait.kind !== 'markSpread') continue
    out.push({
      kind: 'mark',
      value: status.value,
      turns: status.turns,
      dotKind: status.dotKind,
      sourceId: status.sourceId,
      markFrom: status.markFrom ?? summoner.id,
    })
  }
  return out
}
