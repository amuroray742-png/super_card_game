/**
 * 战斗结算 —— 纯函数：输入双方快照 + BattleContext，输出战报。
 *
 * 铁律：
 * - 属性一律经 resolveStats() 取，禁止直接读 hero.level / relic.level / permBoost
 * - 竞技模式下技能强度受 arenaProfile.skillScale 封顶（§6.8）
 * - 固定种子 → 完全相同的战报（测试依赖此性质）
 *
 * ## 技能资格（设计稿 §2）
 *
 * **PvE 用「英灵星级 + 英灵等级」，竞技只用「星级」**（竞技把等级归一化掉了）。
 * 技能等级**只参与强度**，不参与资格。
 *
 * ⚠ 历史教训：宝具配置 `unlockLevel: 30`，而选招函数拿**技能自身等级**去比
 *   （技能等级上限只有 20）⇒ 宝具是**死代码**，满养成英灵也永远放不出来。
 *   资格位在**单位构建时**算好（`BattleUnit.unlocked`），战斗循环只读它
 *   ⇒ 战斗内部仍不读 hero.level（铁律 #2）。
 */
import type {
  BattleContext,
  BattleCondition,
  BattleLogEntry,
  BattleMode,
  BattleResult,
  BattleUnit,
  BattleUnitRosterEntry,
  Element,
  EnemyDef,
  FinalStats,
  HeroRuntime,
  SkillDef,
  SkillEffect,
  SkillTarget,
  StatKey,
  StatusEffect,
  TacticPrefs,
} from '../model/types.ts'
import { ARCHETYPE, ARENA_CAPS, BATTLE, ELEMENT_BEATS } from '../config/economy.ts'
import { ARCHETYPES } from '../config/archetypes.ts'
import { bossEased, bossGuard, counterBoss, settleBoss } from './boss-mechanics.ts'
import { BattlePartners, cleanse, tacticalHighlight } from './partner-battle.ts'
import { BattleTrios, trioStrikes, type TeamTrio } from './trio.ts'
import {
  chainFollower,
  detonationTarget,
  heroArchetypes,
  raiseShield,
  shieldReady,
  shieldTarget,
  splashed,
  takeDetonation,
} from './archetype.ts'
import { BOARD_SLOTS, COLUMNS, enemyPositions, gridTargets, living, singleOffensive, singleSupport } from './battle-grid.ts'
import { TARGET_NAMES } from '../config/pve-skills.ts'
import { PVE_TACTICS as P } from '../config/economy.ts'
import { Rng } from '../rng.ts'
import { deriveStats, elementFactor, resolveStats, supportFactor } from './stats.ts'
import { getHeroPassiveMods, skillEffectPct } from './growth.ts'
import { getHeroSetMods } from './relic.ts'
import { isAreaSkill, resolveTacticPrefs } from '../config/tactics.ts'
import {
  afterDirectDamage,
  chargingEnemy,
  hasControlSkill,
  hasHealSkill,
  hasShieldSkill,
  healThresholdOf,
  inheritedMarks,
  isRetained,
  lowestAlly,
  needsHealing,
  resolveGuardTarget,
  telegraphedAoe,
  type ActionState,
  type DamageOutcome,
  type TraitEnv,
} from './traits.ts'

export interface BattleSetup {
  allies: HeroRuntime[]
  enemies: EnemyDef[]
  enemySlots?: readonly number[]
  /** 敌人属性缩放倍率（与关卡难度同曲线，见 config/stages.ts） */
  enemyScale: number
  ctx: BattleContext
  /** 竞技铭文 id（仅 arena 模式生效） */
  runes?: string[]
  /** 战术偏好（英灵 id → 偏好）。缺省按卡牌默认（见 config/tactics.ts）。 */
  tactics?: Record<string, TacticPrefs>
}

// ─────────────────────────── 单位构建 ───────────────────────────

/**
 * 敌人属性缩放。
 *
 * @param ratio 额外属性系数（召唤物用 `BATTLE.SUMMON_STAT_RATIO` 削弱）。
 */
function scaleEnemyStats(def: EnemyDef, scale: number, ratio = 1): FinalStats {
  const mult = Math.max(0.1, scale) * ratio
  const stats = {
    atk: def.baseStats.atk * mult,
    def: def.baseStats.def * mult,
    hp: def.baseStats.hp * mult,
    spd: def.baseStats.spd,
    crit: def.baseStats.crit,
    cdmg: def.baseStats.cdmg,
  }
  return { ...stats, ...deriveStats(stats) }
}

/**
 * **技能解锁资格**（设计稿 §2）。
 *
 * - PvE：`star ≥ unlockStar` **且** `level ≥ unlockLevel`；
 * - 竞技：只用 `star`（等级被归一化掉了，用等级会让竞技里永远放不出宝具）。
 *
 * ⚠ **当前配置下三个技能的门槛都是 1★ / Lv1**（`core/config/skills.ts`）
 *   ⇒ 判定恒为真，任何英灵 1★ Lv1 即拥有全部三个技能。
 *   本函数**刻意保留**这套判定：**门槛是配置，不是逻辑**——
 *   将来要恢复门槛只改 `skills.ts` 的两个数字，不要动这里
 *   （资格位必须在单位构建期算好，铁律 #73）。
 */
export function skillUnlocked(
  skill: SkillDef,
  star: number,
  level: number,
  mode: BattleMode,
): boolean {
  if (star < skill.unlockStar) return false
  if (mode === 'arena') return true
  return level >= skill.unlockLevel
}

export function buildAllyUnits(heroes: HeroRuntime[], ctx: BattleContext): BattleUnit[] {
  return heroes.map((hero) => {
    const skills = ctx.mode === 'arena' ? hero.def.arenaSkills ?? hero.def.skills : hero.def.skills
    const stats = resolveStats(hero, ctx, {
      passives: getHeroPassiveMods(hero),
      setMods: getHeroSetMods(hero),
    })
    return {
      id: hero.def.id,
      side: 'ally' as const,
      // 真实编队槽位号（0-2 前排 / 3-5 后排）
      slot: hero.slot,
      name: hero.def.name,
      element: hero.def.element,
      role: hero.def.role,
      stats,
      skills,
      skillLevels: hero.state.skillLevels,
      alive: true,
      hp: stats.hp,
      maxHp: stats.hp,
      shield: 0,
      statuses: [],
      cooldowns: skills.map(() => 0),
      unlocked: skills.map((s) =>
        skillUnlocked(s, hero.state.star, hero.state.level, ctx.mode),
      ),
      trait: hero.def.trait,
      ...(ctx.mode === 'arena' ? {} : { makes: heroArchetypes(hero.def).makes, detonates: hero.def.detonates }),
      charge: 0,
      chargeMax: BATTLE.ULTIMATE_CHARGE_MAX,
      chargingSkillIndex: -1,
      chargeTurns: 0,
      guardUsedThisRound: false,
    }
  })
}

/**
 * 装配敌方单位（导出供测试钉住「敌人技能等级」的语义）。
 *
 * ⚠ 敌人的**技能等级**取 `BATTLE.ENEMY_SKILL_LEVEL`（强度档位），
 *   **不再取 `skill.unlockLevel`**（解锁条件）——
 *   两个语义不同的字段共用一个值会让「改解锁线」静默改变敌人强度。
 */
export function buildEnemyUnits(
  enemies: EnemyDef[],
  scale: number,
  offset: number,
  options?: { summoned?: boolean; appearRound?: number; slots?: readonly number[] },
): BattleUnit[] {
  const positions = options?.slots?.slice(0,enemies.length) ?? enemyPositions(enemies.length)
  if (positions.length !== enemies.length || new Set(positions).size !== positions.length ||
      positions.some(slot => !Number.isInteger(slot) || slot < 0 || slot >= BOARD_SLOTS.length)) {
    throw new Error('敌方阵位须为各不重复的阵营内六格')
  }
  return enemies.map((def, i) => {
    // 召唤物是模板怪物的削弱版：攻防血一起折算（只砍血会造出满攻玻璃炮）
    const stats = scaleEnemyStats(def, scale, options?.summoned ? BATTLE.SUMMON_STAT_RATIO : 1)
    return {
      id: `${def.id}#${offset + i}`,
      side: 'enemy' as const,
      slot: positions[i],
      name: def.name,
      element: def.element,
      role: def.role,
      stats,
      skills: def.skills,
      skillLevels: def.skills.map(() => BATTLE.ENEMY_SKILL_LEVEL),
      alive: true,
      hp: stats.hp,
      maxHp: stats.hp,
      shield: 0,
      statuses: [],
      cooldowns: def.skills.map(() => 0),
      // 敌人按配置给全技能（它们没有「养成」这回事）
      unlocked: def.skills.map(() => true),
      charge: 0,
      chargeMax: BATTLE.ULTIMATE_CHARGE_MAX,
      chargingSkillIndex: -1,
      chargeTurns: 0,
      guardUsedThisRound: false,
      bossMechanic: def.bossMechanic,
      // ⚠ 敌方也有特长（例：冻岩守卫的「同列相护」）⇒ 敌方也会援护。
      trait: def.trait,
      summoned: options?.summoned ?? false,
      appearRound: options?.appearRound ?? 1,
    }
  })
}

// ─────────────────────────── 战斗主循环 ───────────────────────────

export function runBattle(setup: BattleSetup): BattleResult {
  const allies = buildAllyUnits(setup.allies, setup.ctx)
  const enemies = buildEnemyUnits(setup.enemies, setup.enemyScale, 0, { slots: setup.enemySlots })
  return simulateBattle(
    allies,
    enemies,
    setup.ctx,
    setup.ctx.seed,
    setup.runes,
    setup.enemyScale,
    setup.tactics,
  )
}

/**
 * 单元级战斗入口 —— 竞技场复用此函数（双方均为英灵单位）。
 * 固定种子 → 完全相同的战报。
 */
export function simulateBattle(
  allies: BattleUnit[],
  enemies: BattleUnit[],
  ctx: BattleContext,
  seed: number,
  runes?: string[],
  enemyScale = 1,
  tactics?: Record<string, TacticPrefs>,
): BattleResult {
  const rng = new Rng(seed)
  const log: BattleLogEntry[] = []

  // 竞技模式：**先手权按对局种子掷一次签**，双方各 50%。
  //
  // ⚠ 为什么必须掷签：竞技单位 id 是 `a_<英灵>` / `e_<英灵>`，同速时 `a_` 恒定排在 `e_` 前
  //   → 进攻方**永远先手**。这违反 §6.9「双方对称：同一竞技池、同一模板值、同一铭文槽上限」：
  //   实测镜像对局进攻方胜率 76~93%，真实 PvP 里等于「先攻必胜」，
  //   爬梯会退化成「谁先打谁赢」，段位分衡量的就不再是战术水平。
  //
  // ⚠ 为什么不用「按回合奇偶交替」：那样胜负会取决于**最后一回合的奇偶**，
  //   实测同一套阵容在不同参数下进攻方胜率在 0.5%~87.5% 之间乱跳（是奇偶，不是实力）。
  //
  // PVE 不掷签：我方固定先手是主线「打不过就回去刷」的预期手感。
  const allyFirstOnTie = ctx.mode === 'arena' ? rng.next() < 0.5 : true

  if (runes && runes.length > 0) {
    for (const unit of allies) unit.runes = runes
  }

  const damageById: Record<string, number> = {}
  const healById: Record<string, number> = {}
  const takenById: Record<string, number> = {}
  const all = [...allies, ...enemies]
  const partners = ctx.mode === 'arena' ? undefined : new BattlePartners(all)
  const trios = ctx.mode === 'arena' ? undefined : new BattleTrios(allies)
  /** 敌人出场序号：召唤物用它生成唯一 id（`def.id#序号`） */
  let enemySerial = all.filter((u) => u.side === 'enemy').length

  /**
   * **本局实际先行动的一方** = 第 1 回合第一个行动者所属阵营。
   *
   * ⚠ 口径与结果字段 `initiativeSide` 一致：「实际先动的那一方」，
   *   不是「掷签赢的那一方」（掷签只决定**同速并列**时的先后，
   *   跨阵容对局里真正先动的可能是速度更快的一方）。
   */
  const firstActor = computeTurnOrder(all, allyFirstOnTie)[0]
  const initiativeSide: 'ally' | 'enemy' = firstActor
    ? firstActor.side
    : allyFirstOnTie
      ? 'ally'
      : 'enemy'
  ctx = { ...ctx, initiativeSide }

  let actionId = 0
  let inAction = false
  // 净化、拓印和回合末到期均以真实状态为准。将变更附到已有事件，不插入动作或改变时长。
  const reported = new Map<string, BattleCondition[]>()
  const changed = new Set<BattleUnit>()
  const push = (entry: BattleLogEntry) => {
    if (entry.kind === 'skill' || (entry.trio && entry.kind === 'tactic')) { actionId++; inAction = true }
    // 竞技不启用搭档联动，仍需按行动关联镜像双方的出手与落点。
    if (inAction) entry.actionId = actionId
    if (entry.condition || entry.bond || entry.detonate || entry.skillStatus === 'cleanse' || entry.kind === 'death') {
      const target = all.find((u) => u.id === entry.targetId)
      if (target) changed.add(target)
    }
    for (const unit of changed) {
      const before = reported.get(unit.id) ?? []
      const active: BattleCondition[] = []
      if (unit.alive) for (const s of unit.statuses) {
        const kind = s.kind === 'mark' || s.kind === 'designate' || s.kind === 'opening' ? s.kind : s.kind === 'control' ? s.controlKind : s.kind === 'dot' ? s.dotKind : undefined
        if (kind && !active.includes(kind)) active.push(kind)
      }
      if (before.length === active.length && before.every((kind, i) => active[i] === kind)) continue
      if (active.length) reported.set(unit.id, active)
      else reported.delete(unit.id)
      ;(entry.conditionChanges ??= []).push({ id: unit.id, active })
    }
    changed.clear()
    // 回合数已有上限。只回传一次完整战报，避免长局在死亡事件前截断。
    log.push(entry)
  }

  let round = 0
  let win = false

  // 竞技场用更宽的回合上限：归一化数值偏「肉」，主线的 30 回合打不完（详见 ARENA_CAPS.MAX_ROUNDS）
  const maxRounds = ctx.mode === 'arena' ? ARENA_CAPS.MAX_ROUNDS : BATTLE.MAX_ROUNDS

  while (round < maxRounds) {
    round++
    const hooks: EffectHooks = { round, push, damageById, healById, takenById, partners, all }
    push({
      round,
      kind: 'round',
      actorId: '',
      targetId: '',
      amount: 0,
      text: `第 ${round} 回合`,
    })

    const trio = trios?.next(round)
    if (trio) performTrio(trio, all, ctx, rng, hooks)

    // 行动顺序：按速度降序（同速按 id 稳定排序，保证可复现）
    const order = computeTurnOrder(all, allyFirstOnTie)

    for (const unit of order) {
      inAction = false
      if (!unit.alive) continue
      if (all.every((u) => u.side !== unit.side || !u.alive)) break

      // 蓄力中：本回合只等待蓄力结束；到点则发动已预告的技能
      if (unit.chargingSkillIndex >= 0) {
        if (unit.chargeTurns > 0) continue
        releaseChargedSkill(unit, all, ctx, rng, hooks, tactics)
        continue
      }

      // 控制状态：震慑无法行动
      const stun = unit.statuses.find((s) => s.kind === 'control' && s.controlKind === 'stun')
      if (stun) {
        if (unit.bossMechanic) unit.steadyUntil = round + ARCHETYPE.STEADY_ROUNDS
        push({
          round,
          kind: 'control',
          condition: 'stun',
          actorId: unit.id,
          targetId: unit.id,
          amount: 0,
          text: `${unit.name} 被震慑，无法行动`,
        })
        continue
      }

      const silence = unit.statuses.some((s) => s.kind === 'control' && s.controlKind === 'silence')
      const plan = decideAction(unit, all, ctx, tactics)
      if (!plan) continue

      const skillIndex = unit.skills.indexOf(plan.skill)
      const ratio = effectiveRatio(plan.skill, unit.skillLevels[skillIndex] ?? 1, ctx)

      // 蓄力技：先发预告，不立即结算
      if (plan.skill.windUp && plan.skill.windUp > 0) {
        beginWindUp(unit, skillIndex, plan.skill, round, { push }, all)
        continue
      }

      performSkill(unit, plan.skill, skillIndex, ratio, all, ctx, rng, hooks, plan.forcedTarget)
    }

    inAction = false
    // 回合末：持续伤害、冷却、状态、蓄力倒数
    for (const unit of all) {
      if (!unit.alive) continue
      // ⚠ 「同时结算」下，血量已归零的单位本回合不再承受持续伤害 / 再生。
      if (unit.hp <= 0) continue
      applyDot(unit, ctx, hooks)
      decrementCooldowns(unit)
      decrementChargeTurns(unit)
      expireStatuses(unit)
      if (reported.has(unit.id)) changed.add(unit)
      settleBoss(unit, all, hooks)
    }

    /**
     * **回合末统一结算死亡**（同时结算模式）。
     *
     * ⚠ 为什么延后：伤害在本回合内立即生效，但死亡到回合末才判定——
     *   被打倒的一方仍能把本回合的动作打完 ⇒ 「击杀剥夺行动」的连带效应
     *   在双方之间**对称**（否则先手方每回合都能抢先收人头，逐轮放大成雪崩）。
     *
     * ⚠ 死亡**事件**仍然产出（表现层据此播死亡演出，铁律 #16）。
     */
    if (ctx.arenaProfile?.simultaneousDeath === true) {
      for (const unit of all) {
        if (!unit.pendingDeath) continue
        unit.pendingDeath = false
        unit.alive = false
        push({
          round,
          kind: 'death',
          actorId: unit.pendingDeathBy ?? '',
          targetId: unit.id,
          amount: 0,
          text: `${unit.name} 被击败`,
        })
      }
    }

    // 每回合重置「同列援护」的每回合首次标记
    for (const unit of all) unit.guardUsedThisRound = false

    // 召唤机制（§6.5）：BOSS 按配置周期召唤援军
    //
    // ⚠ 模板必须取自配置的 `mech.enemyId`（**敌人 id**），不是显示名。
    //   历史教训：早期实现取 `template.name.split('#')[0]`（显示名，如「蜃楼幻身」）
    //   去查 ENEMY_TEMPLATES（key 是敌人 id，如 `sand_mirage`）→ 永远查不到 →
    //   `continue` 掉，**召唤从未触发**，BOSS 阶段只剩本体，机制形同虚设。
    //
    // 同时：数量取 `mech.count`；存活援军受 `BATTLE.MAX_LIVE_SUMMONS` 封顶，
    // 否则 AoE BOSS 每 3 回合叠 2 个，30 回合能滚到 20 个援军。
    //
    // 注意先取快照再遍历：`all` 会在循环里被追加新单位。
    const summoners = all.filter((u) => u.alive && u.bossMechanic?.type === 'summon')
    for (const boss of summoners) {
      const mech = boss.bossMechanic
      if (!mech || mech.type !== 'summon') continue
      if (round % mech.everyTurns !== 0) continue
      const def = ENEMY_TEMPLATES.get(mech.enemyId)
      if (!def) continue

      const liveSummons = all.filter((u) => u.side === 'enemy' && u.alive && u.summoned).length
      const free = BOARD_SLOTS.filter(slot => !all.some(u => living(u) && u.side === boss.side && u.slot === slot))
      const want = Math.min(free.length, mech.count, Math.max(0, BATTLE.MAX_LIVE_SUMMONS - liveSummons))
      if (want <= 0) continue

      const spawned = buildEnemyUnits(
        Array.from({ length: want }, () => def),
        enemyScale,
        enemySerial,
        { summoned: true, appearRound: round, slots: free },
      )
      enemySerial += spawned.length
      for (const s of spawned) all.push(s)

      for (const s of spawned) {
        push({
          round,
          kind: 'summon',
          actorId: boss.id,
          targetId: s.id,
          amount: 0,
          text: `${boss.name} 召唤了「${s.name}」作为援军`,
        })
        // 墨印扩散（毕昇）：本体身上的墨印随援军入场扩散
        for (const mark of inheritedMarks(boss, all)) {
          addStatus(s, mark)
          push({
            round,
            kind: 'dot',
            condition: 'mark',
            actorId: mark.sourceId,
            targetId: s.id,
            amount: 0,
            text: `${s.name} 染上来自「${mark.markFrom ?? boss.name}」的墨印`,
          })
        }
      }
    }

    const enemyAlive = all.some((u) => u.side === 'enemy' && u.alive)
    const allyAlive = all.some((u) => u.side === 'ally' && u.alive)
    if (!enemyAlive && !allyAlive) {
      /**
       * **双方同归于尽**（回合末同时结算或致命一击触发反伤）。
       *
       * ⚠ 为什么必须单独判：原来的判定顺序是「先判敌方全灭 ⇒ 进攻方赢」，
       *   同归于尽时会白送进攻方一个胜局（实测进攻方胜率飙到 81.67%）。
       * ⚠ 判据用**本局累计伤害**：伤害高者赢。
       *   它对攻防双方**对称**（不偏向先手方，也不偏向进攻方），
       *   且与「谁撑得更久」同向——多打出血的一方本该更早清空对方。
       */
      const dmgOf = (side: 'ally' | 'enemy') =>
        all
          .filter((u) => u.side === side)
          .reduce((sum, u) => sum + (damageById[u.id] ?? 0), 0)
      win = decideMutualWipe(dmgOf('ally'), dmgOf('enemy'), initiativeSide)
      break
    }
    if (!enemyAlive) {
      win = true
      break
    }
    if (!allyAlive) {
      win = false
      break
    }
  }

  const damageEntries = Object.entries(damageById).sort((a, b) => b[1] - a[1])
  const allyMvpId = damageEntries.find(([id, amount]) => amount > 0 && allies.some(u => u.id === id))?.[0] ?? null

  // 每个单位的剩余血量（双方都有）——
  // `survivors` 只含我方，对方剩多少血只能从这里看。
  const hpById: Record<string, number> = {}
  for (const unit of all) hpById[unit.id] = Math.max(0, Math.round(unit.hp))

  return {
    win,
    rounds: round,
    log,
    damageById,
    healById,
    takenById,
    hpById,
    initiativeSide,
    allyMvpId,
    survivors: all.filter((u) => u.side === 'ally' && u.alive).map((u) => u.id),
    roster: buildRoster(allies, all),
    tacticalHighlight: partners ? tacticalHighlight(log, all) : undefined,
  }
}

/**
 * **同归于尽的判定**（含反伤）。
 *
 * ⚠ 规则：累计伤害高者胜；**伤害完全相同时由先手方取胜**
 *   （先手由对局种子掷签决定，双方各 50% ⇒ 不会系统性偏向某一方）。
 *
 * ⚠ 为什么必须有这条：原来的胜负判定顺序是「先判敌方全灭 ⇒ 进攻方赢」，
 *   双方同时被清空时会白送进攻方一个胜局（实测进攻方胜率飙到 81.67%）。
 *
 * @param dmgAlly 进攻方本局累计造成的伤害
 * @param dmgEnemy 防守方本局累计造成的伤害
 * @param initiativeSide 本局先手方
 * @returns 进攻方是否取胜
 */
export function decideMutualWipe(
  dmgAlly: number,
  dmgEnemy: number,
  initiativeSide: 'ally' | 'enemy',
): boolean {
  return dmgAlly > dmgEnemy || (dmgAlly === dmgEnemy && initiativeSide === 'ally')
}

/**
 * **行动顺序**（唯一的排序出处）。
 *
 * ⚠ 编队页的「预计首回合顺序」预览**必须**调用这个函数，
 *   否则预览与实战会是两套排序规则（铁律 #4）。
 */
export function computeTurnOrder(units: BattleUnit[], allyFirstOnTie: boolean): BattleUnit[] {
  const tieBreak = allyFirstOnTie
    ? (x: BattleUnit, y: BattleUnit) => x.id.localeCompare(y.id)
    : (x: BattleUnit, y: BattleUnit) => y.id.localeCompare(x.id)
  return units
    .filter((u) => u.alive)
    .sort((a, b) => effectiveStats(b).spd - effectiveStats(a).spd || tieBreak(a, b))
}

// ─────────────────────────── 参战名册 ───────────────────────────

/**
 * 参战名册（回放渲染用）。
 *
 * id 直接取 BattleUnit.id，与日志里的 actorId / targetId 完全一致——
 * 表现层若自行拼接 id（如敌人用 `def.id` 而战斗用 `def.id#0`），
 * 就会查不到单位，血条永远不变。
 *
 * 敌方槽位按**该阵营内的出场序号**重排（0 起）：
 * 双方使用独立六格；召唤序号只用于身份，存活单位释放的格子可以再次占用。
 */
function buildRoster(allies: BattleUnit[], all: BattleUnit[]): BattleUnitRosterEntry[] {
  const entries: BattleUnitRosterEntry[] = []
  for (const u of allies) {
    entries.push({
      id: u.id,
      side: 'ally',
      slot: u.slot,
      name: u.name,
      maxHp: u.maxHp,
      appearRound: 1,
      defId: u.arenaHeroId ?? baseDefId(u.id),
      role: u.role,
      element: u.element,
    })
  }
  for (const u of all) {
    if (u.side !== 'enemy') continue
    entries.push({
      id: u.id,
      side: 'enemy',
      slot: u.slot,
      name: u.name,
      maxHp: u.maxHp,
      appearRound: u.appearRound ?? 1,
      defId: u.arenaHeroId ?? baseDefId(u.id),
      ...(u.arenaHeroId ? { mirror: true } : {}),
      role: u.role,
      element: u.element,
      mechanic: u.bossMechanic?.type,
    })
  }
  return entries
}

/**
 * 单位 id → 基础定义 id（去掉 `#序号` 后缀）。
 *
 * 敌人 id 形如 `boss_abyss#0`（同一模板的第几个），
 * 召唤援军还会更大；英灵 id 不含后缀。
 */
function baseDefId(unitId: string): string {
  const hash = unitId.indexOf('#')
  return hash >= 0 ? unitId.slice(0, hash) : unitId
}

// ─────────────────────────── 行动决策 ───────────────────────────

interface ActionPlan {
  skill: SkillDef
  /** 强制目标（打断时锁定「正在蓄力」的敌人） */
  forcedTarget?: BattleUnit
}

/**
 * **本单位的战术偏好**（缺省按卡牌默认）。
 *
 * ⚠ 旧档 / 旧预设没有偏好字段时按 `HERO_TACTIC_DEFAULTS` 兜底
 *   （设计稿 §7「缺省时按卡牌默认策略开战」）。
 */
function prefsOf(unit: BattleUnit, tactics?: Record<string, TacticPrefs>): TacticPrefs {
  const saved = tactics?.[unit.id]
  const role = unit.role
  return resolveTacticPrefs({ id: unit.id, role }, saved)
}

/**
 * **选招**（设计稿 §6.3）。
 *
 * 优先级从高到低：
 *
 * 1. **紧急救治**：有友方血量比例**低于**治疗线 ⇒ 优先用可用的治疗战技
 *    （不消耗蓄力）；没有治疗战技时，用「能救急的宝具」。
 * 2. **提前上盾**（贞德）：面对**已预告的群攻** ⇒ 释放带护盾的宝具。
 * 3. **打断**（诸葛亮 + 偏好）：存在**正在蓄力**的敌人 ⇒ 把控制技留给他。
 * 4. **宝具**：已解锁且**蓄满**。
 * 5. **战技**：已解锁、冷却归零、且**符合战术偏好**（群攻时机）。
 * 6. **普攻**。
 *
 * ⚠ 沉默时只能普攻。
 */
function decideAction(
  unit: BattleUnit,
  all: BattleUnit[],
  ctx: BattleContext,
  tactics?: Record<string, TacticPrefs>,
): ActionPlan | null {
  const silenced = unit.statuses.some(
    (s) => s.kind === 'control' && s.controlKind === 'silence',
  )
  const candidates: { skill: SkillDef; index: number }[] = []
  for (let i = 0; i < unit.skills.length; i++) {
    const skill = unit.skills[i]
    if (!unit.unlocked[i]) continue
    if (unit.cooldowns[i] > 0) continue
    if (silenced && skill.kind !== 'normal') continue
    candidates.push({ skill, index: i })
  }
  if (candidates.length === 0) return null

  const ultimate = candidates.find((c) => c.skill.kind === 'ultimate')
  const ultimateReady = !!ultimate && unit.charge >= unit.chargeMax
  const battleSkills = candidates.filter((c) => c.skill.kind === 'battle')
  const normal = candidates.find((c) => c.skill.kind === 'normal')
  const prefs = prefsOf(unit, tactics)

  // ── 1. 紧急救治 ──
  if (needsHealing(unit, all)) {
    const healBattle = battleSkills.find((c) => c.skill.effects.some((e) => e.type === 'heal'))
    if (healBattle) return { skill: healBattle.skill }
    if (ultimateReady && ultimate && hasHealSkill(unit)) return { skill: ultimate.skill }
  }

  // ── 2. 提前上盾（贞德）：面对已预告的群攻 ──
  if (
    ultimateReady &&
    ultimate &&
    hasShieldSkill(unit) &&
    unit.trait?.kind === 'healThreshold' &&
    telegraphedAoe(unit, all)
  ) {
    return { skill: ultimate.skill }
  }

  // ── 3. 打断：把控制技留给「正在蓄力」的敌人 ──
  //
  // ⚠ 「值不值得打断」由**个人特长**决定（诸葛亮的 `interrupt` 特长带
  //   `minWindUpTurns`：敌人至少蓄力了这么多回合才值得浪费控制技）。
  //   没有这个特长 ⇒ 有蓄力中的敌人就打断。
  if (prefs.interrupt && hasControlSkill(unit)) {
    const charging = chargingEnemy(unit, all)
    if (charging && worthInterrupting(unit, charging)) {
      const controlUltimate =
        ultimateReady && ultimate && ultimate.skill.effects.some((e) => e.type === 'control')
          ? ultimate
          : null
      const controlBattle = battleSkills.find((c) => c.skill.effects.some((e) => e.type === 'control'))
      const pick = controlUltimate ?? controlBattle
      if (pick) return { skill: pick.skill, forcedTarget: charging }
    }
  }

  // ── 4. 宝具（蓄满即释放） ──
  if (ultimateReady && ultimate) return { skill: ultimate.skill }

  // ── 5. 战技（群攻时机受战术偏好约束） ──
  //
  // ⚠ 开了「为打断保留控制技」偏好时，**控制类战技在这里要让开**——
  //   否则它会当普通战技放掉，打断分支就永远没有牌可打（设计稿 §6）。
  const enemyCount = all.filter((u) => u.side !== unit.side && u.alive).length
  const usable = battleSkills.filter((c) => {
    if (prefs.interrupt && c.skill.effects.some((e) => e.type === 'control')) return false
    if (!isAreaSkill(c.skill)) return true
    if (prefs.aoe === 'atLeastTwo') return enemyCount >= 2
    return true
  })
  if (usable.length > 0) {
    const best = [...usable].sort((a, b) => (b.skill.priority ?? 0) - (a.skill.priority ?? 0))[0]
    return { skill: best.skill }
  }

  // ── 6. 普攻 ──
  if (normal) return { skill: normal.skill }
  return null
}

export function previewOpeningAction(unit: BattleUnit, all: BattleUnit[], ctx: BattleContext) {
  return decideAction(unit,all,ctx)?.skill
}

/**
 * **这个蓄力中的敌人值不值得打断**（个人特长的门槛）。
 *
 * ⚠ 诸葛亮的 `interrupt` 特长带 `minWindUpTurns`：
 *   敌人**至少已经蓄力了这么多回合**才值得浪费控制技——
 *   刚开始蓄力的威胁还小，先削防更划算。
 *
 * ⚠ 没有这个特长的英灵 ⇒ 有蓄力中的敌人就打断（通用规则）。
 */
function worthInterrupting(unit: BattleUnit, charging: BattleUnit): boolean {
  const trait = unit.trait
  if (!trait || trait.kind !== 'interrupt') return true
  const minTurns = trait.params.minWindUpTurns ?? 0
  if (minTurns <= 0) return true
  const skill = charging.skills[charging.chargingSkillIndex]
  const windUp = skill?.windUp ?? 1
  // 蓄力是**倒数**的 ⇒ 已蓄力回合数 = 总时长 − 剩余回合
  const elapsed = windUp - charging.chargeTurns
  return elapsed >= minTurns
}

/**
 * **开始蓄力**（发预告，不立即结算）。
 *
 * ⚠ 预告文本由 core 生成（唯一出处），含**作用范围**与**执行时点**——
 *   关卡详情页与战报都引用同一份口径（铁律 #4 / #27）。
 */
function beginWindUp(
  unit: BattleUnit,
  skillIndex: number,
  skill: SkillDef,
  round: number,
  hooks: { push: (e: BattleLogEntry) => void },
  all: BattleUnit[],
): void {
  const windUp = skill.windUp ?? 1
  unit.chargingSkillIndex = skillIndex
  unit.windUpCount = (unit.windUpCount ?? 0) + 1
  unit.chargeTurns = windUp
  if (unit.cooldowns[skillIndex] !== undefined) unit.cooldowns[skillIndex] = skill.cooldown
  unit.lockedColumn = skill.target === 'middleColumn' ? 1 : skill.target === 'column' ? (gridTargets(unit,all,'column')[0]?.slot ?? unit.slot) % 3 : undefined
  const scopeText = unit.lockedColumn !== undefined ? COLUMNS[unit.lockedColumn] + '贯列' : TARGET_NAMES[skill.target]
  hooks.push({
    round,
    kind: 'telegraph',
    actorId: unit.id,
    targetId: '',
    amount: 0,
    text: `${unit.name} 开始蓄力「${skill.name}」：${scopeText} · 第 ${round + windUp} 回合发动`,
    telegraph: { scope: skill.target, executeAtRound: round + windUp, column: unit.lockedColumn },
  })
}

/**
 * **发动已蓄力的技能**（蓄力到点）。
 */
function releaseChargedSkill(
  unit: BattleUnit,
  all: BattleUnit[],
  ctx: BattleContext,
  rng: Rng,
  hooks: EffectHooks,
  tactics?: Record<string, TacticPrefs>,
): void {
  const index = unit.chargingSkillIndex
  unit.chargingSkillIndex = -1
  unit.chargeTurns = 0
  if (index < 0) return
  const skill = unit.skills[index]
  if (!skill) return
  const ratio = effectiveRatio(skill, unit.skillLevels[index] ?? 1, ctx)
  // ⚠ 蓄力技的「发动回合」不额外产格（那回合单位在等待，不是主动行动）
  performSkill(unit, skill, index, ratio, all, ctx, rng, hooks, undefined, { produceCharge: false, released: true })
  unit.lockedColumn = undefined
  void tactics
}

// ─────────────────────────── 技能强度 ───────────────────────────

/**
 * 技能效果强度。
 *
 * PVE：走 core 的 `skillEffectPct`（标准段每级 +2%，淬炼段每级 +0.5%）。
 * 竞技：同一份 pct 乘 `skillScale`（0.3），且总加成不超过 `skillScale` 上限（+30%）。
 *
 * ⚠ **实施修正（技能材料阀门）**：pct 的两段曲线**必须**取 `growth.ts` 的
 *   `skillEffectPct`，禁止在这里再写一套「等级 → 加成」映射——
 *   两处各写一套 ⇒ 淬炼段收益会与实际花费对不上（铁律 #4：口径只有一份）。
 */
export function effectiveRatio(
  skill: SkillDef,
  skillLevel: number,
  ctx: BattleContext,
): number {
  let pct = skillEffectPct(skillLevel)
  if (ctx.mode === 'arena') {
    const cap = ctx.arenaProfile?.skillScale ?? 0.3
    pct = Math.min(pct * cap, cap)
  }
  return skill.ratio * (1 + pct)
}

// ─────────────────────────── 状态与属性 ───────────────────────────

/** 计算含 buff / debuff 的有效属性 */
export function effectiveStats(unit: BattleUnit): FinalStats {
  const base = unit.stats
  const out: FinalStats = { ...base }
  const keys: StatKey[] = ['atk', 'def', 'hp', 'spd', 'crit', 'cdmg']
  for (const key of keys) {
    let pct = 0
    for (const s of unit.statuses) {
      if (s.stat !== key) continue
      if (s.kind === 'buff') pct += s.value
      else if (s.kind === 'debuff') pct -= s.value
    }
    out[key] = base[key] * (1 + pct)
  }
  out.dodge = base.dodge
  out.hit = base.hit
  out.res = base.res
  return out
}

function hasStatus(unit: BattleUnit, kind: StatusEffect['kind'], controlKind?: string): boolean {
  return unit.statuses.some(
    (s) => s.kind === kind && (controlKind === undefined || s.controlKind === controlKind),
  )
}

function addStatus(unit: BattleUnit, status: StatusEffect) {
  // 同来源同类刷新回合数
  const existing = unit.statuses.find(
    (s) => s.kind === status.kind && s.sourceId === status.sourceId && s.stat === status.stat,
  )
  if (existing) {
    existing.turns = Math.max(existing.turns, status.turns)
    existing.value = Math.max(existing.value, status.value)
    if (status.markFrom) existing.markFrom = status.markFrom
  } else {
    unit.statuses.push(status)
  }
}

function decrementCooldowns(unit: BattleUnit) {
  for (let i = 0; i < unit.cooldowns.length; i++) {
    if (unit.cooldowns[i] > 0) unit.cooldowns[i]--
  }
}

/** 蓄力剩余回合递减（到 0 时下一次行动发动已预告的技能）。 */
function decrementChargeTurns(unit: BattleUnit) {
  if (unit.chargingSkillIndex >= 0 && unit.chargeTurns > 0) unit.chargeTurns--
}

function expireStatuses(unit: BattleUnit) {
  for (const s of unit.statuses) s.turns--
  unit.statuses = unit.statuses.filter((s) => s.turns > 0)
}

// ─────────────────────────── 效果结算 ───────────────────────────

interface EffectHooks {
  partners?: BattlePartners
  /** 全部单位，判断首领有没有援军庇护 */
  all?: BattleUnit[]
  round: number
  push: (e: BattleLogEntry) => void
  damageById: Record<string, number>
  healById: Record<string, number>
  takenById: Record<string, number>
}

/** 扣血，同时记双方的账。 */
function loseHp(unit: BattleUnit, sourceId: string, amount: number, hooks: EffectHooks) {
  unit.hp -= amount
  hooks.damageById[sourceId] = (hooks.damageById[sourceId] ?? 0) + amount
  hooks.takenById[unit.id] = (hooks.takenById[unit.id] ?? 0) + amount
}

/**
 * **施展一次技能**。
 *
 * ⚠ 战报的「施法」条目会带上**受益者明细**（来源 → 受益者 → 标称量 → 实际量 → 相生系数），
 *   展开一次施法就能核对玩家的战术决策（设计稿 §6）。
 *
 * ⚠ 蓄力记账在**这里**完成（不再由主循环代劳）——战报要显示的是
 *   「这次行动**结束后**的蓄力值」：普攻 / 战技产一格 ⇒ 写 1/3、2/3、3/3；
 *   释放终极技 ⇒ 写 0/3。写在产格之前的话，玩家永远看不到「3/3」，
 *   设计稿 §6 的「蓄力记账」示例也就对不上。
 */
function performSkill(
  source: BattleUnit,
  skill: SkillDef,
  skillIndex: number,
  ratio: number,
  all: BattleUnit[],
  ctx: BattleContext,
  rng: Rng,
  hooks: EffectHooks,
  forcedTarget?: BattleUnit,
  options?: { produceCharge?: boolean; released?: boolean },
): void {
  const entry: BattleLogEntry = {
    round: hooks.round,
    kind: 'skill',
    skill: { id: skill.id, kind: skill.kind, name: skill.name },
    ...(source.bossMechanic && options?.released ? { bossCue: 'release' as const } : {}),
    actorId: source.id,
    targetId: '',
    amount: 0,
    text: `${source.name} 施展「${skill.name}」`,
  }
  hooks.push(entry)

  const beneficiaries: BattleLogEntry['beneficiaries'] = []
  const state: ActionState = { followUpUsed: false }
  const env: TraitEnv = {
    ctx,
    rng,
    round: hooks.round,
    push: hooks.push,
    damageById: hooks.damageById,
    healById: hooks.healById,
    dealDamage: (src, tgt, r) => {
      dealDamage(src, tgt, r, ctx, rng, hooks)
    },
  }

  // **产格前**的蓄力值（「满格却没放」的判定用它，见下）
  const chargeBefore = source.charge
  // 终结技先清零再结算，途中由搭档给的蓄力才留得住
  if (skill.kind === 'ultimate') source.charge = 0
  for (const effect of skill.effects) {
    // 荆棘可在本次施法中击败施法者。竞技同时结算仍保留行动至回合末。
    if (!source.alive) break
    const strength = skill.perEffectRatio && 'ratio' in effect ? ratio * effect.ratio : ratio
    applyEffect(effect, source, all, strength, ctx, rng, hooks, {
      beneficiaries,
      cast: entry,
      skillPower: 1 + skillEffectPct(source.skillLevels[skillIndex] ?? 1),
      scaleEffects: skill.perEffectRatio ?? false,
      state,
      env,
      forcedTarget,
    })
  }

  if (source.alive) hooks.partners?.assisted(source, skill, env)

  // 冷却
  if (skillIndex >= 0 && source.cooldowns[skillIndex] !== undefined) {
    source.cooldowns[skillIndex] = skill.cooldown
  }

  // 终结技不产格，蓄力在施放时已清零
  if (skill.kind !== 'ultimate' && options?.produceCharge !== false) {
    // 产格：只有「普攻 / 战技」产格（追击 / 援护 / dot / 召唤 / 震慑跳过都不产）
    const ultimateIndex = source.skills.findIndex((s) => s.kind === 'ultimate')
    if (ultimateIndex >= 0 && source.unlocked[ultimateIndex]) {
      // ⚠ 产格数取配置，不写字面量 ⇒ 与技能说明里的「+N 格」同源（铁律 #4）
      const produce = BATTLE.SKILL_CHARGE_PRODUCE[skill.kind]
      source.charge = Math.min(source.chargeMax, source.charge + produce)
    }
  }

  if (beneficiaries.length > 0) entry.beneficiaries = beneficiaries
  entry.charge = { cur: source.charge, max: source.chargeMax }
  // ⚠ 本次**释放了终结技** ⇒ 蓄力被清零 ⇒ 表现层不显示这条的蓄力角标
  //   （此时 cur 是 0，显示「蓄力 0/3」会让玩家误以为「终结技放不出来」）
  if (skill.kind === 'ultimate') entry.charge.spent = true

  // 保留满格终极技 ⇒ 写明原因（设计稿 §6「保留满格的原因定位到实际回合」）
  //
  // ⚠ 判定用**产格前**的蓄力值：刚蓄满的那一次行动不是「保留」，
  //   它是在蓄力还没满时做的决策；「保留」指**已经满格却仍没用**。
  if (chargeBefore >= source.chargeMax && skill.kind !== 'ultimate') {
    const reason = holdReason(source, all)
    if (reason) {
      entry.held = reason
      hooks.push({
        round: hooks.round,
        kind: 'tactic',
        actorId: source.id,
        targetId: '',
        amount: 0,
        text: `${source.name} 蓄力已满，保留终极技（${reason}）`,
        held: reason,
        charge: { cur: source.charge, max: source.chargeMax },
      })
    }
  }
}

/** 群英合击：三人依次出手，再由第一人结算附加效果。不引爆，也不产蓄力。 */
function performTrio(team: TeamTrio, all: BattleUnit[], ctx: BattleContext, rng: Rng, hooks: EffectHooks) {
  const { trio, units } = team
  const [lead] = units
  const strikes = trioStrikes(team, all)
  if (!strikes.length) return
  const cast: BattleLogEntry = {
    round: hooks.round,
    kind: 'tactic',
    actorId: lead.id,
    targetId: strikes[0].target.id,
    amount: 0,
    trio: trio.id,
    text: `${units.map((u) => u.name).join('、')}合击「${trio.name}」`,
  }
  hooks.push(cast)
  for (const { source, target } of strikes) {
    // 可能被反伤打倒
    if (!living(source)) continue
    // 单体合击打倒了目标，余下的人改打下一名
    const aim = living(target) ? target : gridTargets(source, all, trio.target)[0]
    if (aim) dealDamage(source, aim, trio.ratio, ctx, rng, tagged(hooks, aim, { trio: trio.id }))
  }
  if (!trio.effect || !living(lead)) return
  const damage = (source: BattleUnit, target: BattleUnit, ratio: number) => {
    dealDamage(source, target, ratio, ctx, rng, hooks)
  }
  applyEffect(trio.effect, lead, all, 1, ctx, rng, hooks, {
    beneficiaries: [],
    cast,
    skillPower: 1,
    scaleEffects: false,
    state: { followUpUsed: false },
    env: { ...hooks, ctx, rng, dealDamage: damage },
  })
}

/** 满格却没放宝具的原因。 */
function holdReason(unit: BattleUnit, all: BattleUnit[]): string | null {
  if (!needsHealing(unit, all)) {
    if (unit.trait?.kind === 'healThreshold' && telegraphedAoe(unit, all)) {
      return '等待群攻落地'
    }
    return '没有更高优先级的目标'
  }
  return '队友血线未破治疗线'
}

interface EffectOptions {
  /** 出手技能的等级加成，引爆的重击一起吃 */
  skillPower: number
  scaleEffects: boolean
  cast: BattleLogEntry
  beneficiaries: NonNullable<BattleLogEntry['beneficiaries']>
  state: ActionState
  env: TraitEnv
  forcedTarget?: BattleUnit
}

/** 命中带队友状态的敌人时引爆：消耗状态，追加一次重击，再接搭档规则与流派连携。 */
function detonate(
  source: BattleUnit,
  target: BattleUnit,
  all: BattleUnit[],
  power: number,
  ctx: BattleContext,
  rng: Rng,
  hooks: EffectHooks,
  env: TraitEnv,
) {
  const taken = takeDetonation(source, target, all, hooks.round)
  if (!taken) return
  const { id, maker, pending } = taken
  const { ratio, left, name } = ARCHETYPES[id]
  const tag = { archetype: id, maker }
  const owner = all.find((u) => u.id === maker)?.name ?? '队友'
  hooks.push({
    round: hooks.round,
    kind: 'tactic',
    actorId: source.id,
    targetId: target.id,
    amount: 0,
    detonate: id === 'shield' ? { ...tag, shieldLeft: source.shield } : tag,
    text: `${source.name}引爆${owner}${left}，${id === 'dot' ? '一次结清' : '重击'}${target.name}`,
  })
  // 先压住机制，这一击就能吃到
  counterBoss(source, target, id, all, hooks)
  if (id === 'dot') {
    const burst = pending * ratio
    const near = splashed(target, all)
    settleDot(source, target, burst, tag, hooks)
    for (const unit of near) settleDot(source, unit, burst * ARCHETYPE.DOT_SPLASH, { ...tag, splash: true }, hooks)
  } else {
    dealDamage(source, target, ratio * power, ctx, rng, tagged(hooks, target, { detonate: tag }))
  }

  hooks.partners?.detonated(source, target, taken, env)
  if (!living(target)) return
  const next = chainFollower(source, id, all, hooks.round, (u) => effectiveStats(u).atk)
  if (!next) return
  hooks.push({
    round: hooks.round,
    kind: 'followup',
    actorId: next.id,
    targetId: target.id,
    amount: 0,
    chain: id,
    text: `${name}连携，${next.name}跟上一击`,
  })
  dealDamage(next, target, ARCHETYPE.CHAIN_RATIO * power, ctx, rng, tagged(hooks, target, { chain: id }))
}

/** 给落在目标身上的那条伤害加标记，反伤等其他条目不动。 */
function tagged(hooks: EffectHooks, target: BattleUnit, tag: Partial<BattleLogEntry>): EffectHooks {
  return {
    ...hooks,
    push: (e) => hooks.push(e.kind === 'damage' && e.targetId === target.id ? { ...e, ...tag } : e),
  }
}

/** 灼毒结清与每回合的持续伤害一样直接扣血，不看防御和护盾。 */
function settleDot(
  source: BattleUnit,
  target: BattleUnit,
  burst: number,
  tag: NonNullable<BattleLogEntry['detonate']>,
  hooks: EffectHooks,
) {
  const { amount, guarded, note } = guardedHit(target, burst, hooks)
  loseHp(target, source.id, amount, hooks)
  hooks.push({
    round: hooks.round,
    kind: 'damage',
    actorId: source.id,
    targetId: target.id,
    amount,
    detonate: tag,
    ...guarded,
    text: `${target.name} ${tag.splash ? '被波及' : '毒火发作'}，受到 ${amount} 点伤害${note}`,
  })
  if (target.hp <= 0) recordDefeat(target, source.id, false, hooks)
}

function intercept(all: BattleUnit[], attacker: BattleUnit, target: BattleUnit, hooks: EffectHooks): BattleUnit {
  const { guard } = resolveGuardTarget(all,attacker,target)
  if (!guard) return target
  guard.guardUsedThisRound = true
  hooks.push({round:hooks.round, kind:'guard', actorId:guard.id, targetId:target.id,
    amount:0, text:`${guard.name} 替 ${target.name} 挡下这一击`})
  return guard
}

function applyEffect(
  effect: SkillEffect,
  source: BattleUnit,
  all: BattleUnit[],
  ratio: number,
  ctx: BattleContext,
  rng: Rng,
  hooks: EffectHooks,
  options: EffectOptions,
) {
  const aimed = effect.type === 'damage' && singleOffensive(effect.target)
    ? detonationTarget(source,all,hooks.round)
    : undefined
  const forced = aimed ?? (singleOffensive(effect.target) ? options.forcedTarget : undefined)
  const targets = selectTargets(effect, source, all, forced, ctx)
  if (effect.type === 'shield' && singleSupport(effect.target) && targets[0]) {
    targets[0] = shieldTarget(source, targets[0], all)
  }
  const actual: BattleUnit[] = []
  for (const target of targets) {
    if (!source.alive) break
    switch (effect.type) {
      case 'damage': {
        const dmgTarget = singleOffensive(effect.target) ? intercept(all,source,target,hooks) : target
        // 先引爆再算反伤，否则反伤会先打碎要引爆的盾
        const hold = shieldReady(source, hooks.round)
        const outcome = dealDamage(source, dmgTarget, ratio, ctx, rng, hooks, effect.shieldBonus, hold)
        if (outcome.hit) {
          actual.push(dmgTarget)
          dmgTarget.lastAttackerId = source.id
          if (outcome.shieldBroken) dmgTarget.lostShieldAt = hooks.round
          detonate(source,dmgTarget,all,options.skillPower,ctx,rng,hooks,options.env)
          if (hold && !outcome.killed) reflectThorns(source, dmgTarget, outcome.dealt ?? 0, false, hooks)
        }
        if (!source.alive) break
        afterDirectDamage(source, dmgTarget, ratio, outcome, options.env, options.state, {
          singleTarget: singleOffensive(effect.target),
          all,
        })
        break
      }
      case 'heal': {
        const factor = supportFactorFor(source, target, ctx)
        const base = Math.max(1, Math.round(source.maxHp * ratio))
        const scaled = Math.max(1, Math.round(base * factor))
        const before = target.hp
        target.hp = Math.min(target.maxHp, target.hp + scaled)
        const healed = target.hp - before
        hooks.healById[source.id] = (hooks.healById[source.id] ?? 0) + healed
        options.beneficiaries.push({
          id: target.id,
          baseAmount: base,
          amount: healed,
          generateFactor: factor > 1 ? factor : undefined,
          unit: 'point',
        })
        hooks.push({
          round: hooks.round,
          kind: 'heal',
          actorId: source.id,
          targetId: target.id,
          amount: healed,
          text: `${target.name} 恢复 ${healed} 点生命`,
        })
        break
      }
      case 'shield': {
        const factor = supportFactorFor(source, target, ctx)
        const base = Math.max(1, Math.round(source.maxHp * ratio))
        const scaled = Math.max(1, Math.round(base * factor))
        raiseShield(source, target, scaled)
        if (effect.target === 'alternatingColumn') source.lastShieldSlot = target.slot
        options.beneficiaries.push({
          id: target.id,
          baseAmount: base,
          amount: scaled,
          generateFactor: factor > 1 ? factor : undefined,
          unit: 'point',
        })
        hooks.push({
          round: hooks.round,
          kind: 'shield',
          actorId: source.id,
          targetId: target.id,
          amount: scaled,
          shieldState: { remaining: target.shield, raised: true },
          text: `${target.name} 获得 ${scaled} 点护盾`,
        })
        break
      }
      case 'buff': {
        const factor = supportFactorFor(source, target, ctx)
        const value = effect.value * factor
        // 拿破仑 · 整军续接：已有**同源同属性**效果且仍在持续 ⇒ **续接**
        // （保留既有效果量，刷新持续时间并额外保留 keepTurns 回合），而不是叠加。
        //
        // ⚠ 没有这个特长时走默认路径（同源刷新，不叠加）——
        //   默认路径刻意**不叠加**：改成叠加会让韩信「多路奇袭」（冷却 0）
        //   反复施放时自己叠自己，平衡直接崩。
        const trait = source.trait
        const retained =
          trait?.kind === 'buffRetain' && isRetained(target, 'buff', effect.stat, source.id)
        if (retained && trait) {
          const existing = target.statuses.find(
            (s) => s.kind === 'buff' && s.sourceId === source.id && s.stat === effect.stat,
          )
          if (existing) {
            const keep = trait.params.keepTurns ?? 0
            existing.value = Math.max(existing.value, value)
            existing.turns = Math.max(existing.turns, effect.turns + keep)
            hooks.push({
              round: hooks.round,
              kind: 'buff',
              actorId: source.id,
              targetId: target.id,
              amount: 0,
              text: `${target.name} 的${effect.stat === 'atk' ? '加攻' : '增益'}续接（${existing.turns} 回合）`,
            })
          }
        } else {
          addStatus(target, {
            kind: 'buff',
            stat: effect.stat,
            value,
            turns: effect.turns,
            sourceId: source.id,
          })
        }
        options.beneficiaries.push({
          id: target.id,
          baseAmount: effect.value,
          amount: value,
          generateFactor: factor > 1 ? factor : undefined,
          unit: 'percent',
        })
        hooks.push({
          round: hooks.round,
          kind: 'buff',
          actorId: source.id,
          targetId: target.id,
          amount: value,
          text: `${target.name} 获得增益`,
        })
        break
      }
      case 'debuff': {
        addStatus(target, {
          kind: 'debuff',
          stat: effect.stat,
          value: effect.value,
          turns: effect.turns,
          sourceId: source.id,
        })
        hooks.push({
          round: hooks.round,
          kind: 'debuff',
          actorId: source.id,
          targetId: target.id,
          amount: effect.value,
          text: `${source.name}削弱${target.name}的${effect.stat === 'def' ? '防御' : effect.stat === 'atk' ? '攻击' : '属性'}`,
        })
        break
      }
      case 'control': {
        if (!target.alive) break
        const stun = effect.kind === 'stun'
        // 首领刚跳过一次行动，短时间内不再跳过，但破绽照留
        const steady = stun && !!target.bossMechanic && (target.steadyUntil ?? 0) >= hooks.round
        if (!steady) {
          addStatus(target, {
            kind: 'control',
            value: 0,
            turns: effect.turns,
            controlKind: effect.kind,
            sourceId: source.id,
          })
        }
        if (stun && ctx.mode !== 'arena' && target.side === 'enemy') {
          addStatus(target, { kind: 'opening', value: 0, turns: ARCHETYPE.OPENING_TURNS, sourceId: source.id })
        }
        hooks.push({
          round: hooks.round,
          kind: 'control',
          condition: steady ? 'opening' : effect.kind,
          actorId: source.id,
          targetId: target.id,
          amount: 0,
          text: steady ? `${target.name} 稳住了身形，但露出破绽` : `${target.name} 被${stun ? '震慑' : '沉默'}`,
        })
        // 蓄力被打断 ⇒ 取消已预告的那次重击
        if (target.chargingSkillIndex >= 0) {
          target.lockedColumn = undefined
          target.chargingSkillIndex = -1
          target.chargeTurns = 0
          hooks.push({
            round: hooks.round,
            kind: 'interrupt',
            actorId: source.id,
            targetId: target.id,
            amount: 0,
            text: `${source.name} 打断了 ${target.name} 的蓄力`,
          })
        }
        break
      }
      case 'volley': {
        const [aim] = gridTargets(target,all,'rear')
        if (!aim) break
        const victim = intercept(all,target,aim,hooks)
        hooks.push({round:hooks.round,kind:'followup',actorId:target.id,targetId:victim.id,amount:0,text:target.name+' 响应齐射，瞄准'+victim.name})
        options.env.dealDamage(target,victim,P.volley)
        break
      }
      case 'designate': case 'cleanse': case 'extend': case 'cover': case 'coverWounded': case 'renew': {
        let detail: string
        if (effect.type === 'designate') {
          addStatus(target,{kind:'designate',value:0,turns:P.turns,sourceId:source.id})
          detail = '被标定'
        } else if (effect.type === 'cleanse') {
          if (!cleanse(target,effect.target === 'poisoned')) break
          detail = '清除了一项持续伤害'
        } else if (effect.type === 'extend') {
          const buff = target.statuses.find(s => s.kind === 'buff' || s.kind === 'renew')
          if (!buff) break
          buff.turns++
          detail = '支援效果延长一回合'
        } else if (effect.type === 'renew') {
          addStatus(target,{kind:'renew',value:source.maxHp * P.renew,turns:P.turns,sourceId:source.id})
          detail = '获得持续治疗'
        } else {
          target.guardedBySkill = true
          target.guardWoundedOnly = effect.type === 'coverWounded'
          detail = '准备同列援护'
        }
        hooks.push({
          round: hooks.round, kind: 'tactic', actorId: source.id, targetId: target.id,
          ...(effect.type === 'designate' ? { condition: 'designate' as const } : {}),
          skillStatus: effect.type, amount: 0, text: target.name + detail,
        })
        break
      }
      case 'dot': {
        if (!target.alive) break
        const srcStats = effectiveStats(source)
        const value = srcStats.atk * (options.scaleEffects ? ratio : effect.ratio)
        // 毕昇：持续伤害落为「墨印」（可随召唤物扩散）
        const isMark = source.trait?.kind === 'markSpread'
        addStatus(target, {
          kind: isMark ? 'mark' : 'dot',
          value,
          turns: effect.turns,
          dotKind: effect.kind,
          sourceId: source.id,
          markFrom: isMark ? target.id : undefined,
        })
        hooks.push({
          round: hooks.round,
          kind: 'dot',
          condition: isMark ? 'mark' : effect.kind,
          actorId: source.id,
          targetId: target.id,
          amount: 0,
          text: isMark
            ? `${target.name} 染上墨印`
            : `${target.name} 陷入${effect.kind === 'poison' ? '中毒' : '灼烧'}`,
        })
        break
      }
    }
  }
  if (effect.type === 'damage' && ctx.mode !== 'arena') {
    const columnAttack = effect.target === 'column' || effect.target === 'middleColumn'
    const impact = {
      scope: effect.target,
      intended: targets.map(u => u.id),
      actual: actual.map(u => u.id),
      slots: actual.map(u => u.slot),
    }
    options.cast.hits ??= []
    options.cast.hits.push(impact)
    if (effect.target !== 'enemy' || actual.some((unit, i) => targets[i] !== unit)) {
      const column = source.lockedColumn ?? (effect.target === 'middleColumn' ? 1 : (targets[0]?.slot ?? source.slot) % 3)
      const move = columnAttack ? '贯穿' + COLUMNS[column] : '攻击' + TARGET_NAMES[effect.target]
      const result = actual.length
        ? (columnAttack && actual.length === 1 ? '只命中' : '命中') + actual.map(u => u.name).join('、')
        : columnAttack && targets.length === 0 ? '该列无人' : '未命中'
      hooks.push({
        round: hooks.round, kind: 'tactic', actorId: source.id, targetId: actual[0]?.id ?? '',
        amount: 0, text: source.name + move + '，' + result, impact,
      })
    }
  }
}

/**
 * **支援相生系数**（设计稿 §5）。
 *
 * ⚠ 只在 PvE 生效——竞技的相生应用「另行标定」（设计稿 §7）。
 * ⚠ 只作用于**支援效果**（治疗 / 护盾 / 加攻），不作用于伤害 / 削弱 / 持续伤害。
 */
function supportFactorFor(source: BattleUnit, target: BattleUnit, ctx: BattleContext): number {
  if (ctx.mode === 'arena') return 1
  return supportFactor(source.element, target.element)
}

/**
 * **目标选择**（逐效果解析）。
 *
 * ⚠ 每个效果按**自己声明的 `target`** 选人；技能级的 `target` 只是展示口径。
 *   历史教训：目标选择完全忽略 `target` ⇒ 声明「横扫全体敌人」的技能实际只打一个，
 *   声明「单体震慑」的技能实际打在**所有**敌人身上。
 */
function selectTargets(
  effect: SkillEffect,
  source: BattleUnit,
  all: BattleUnit[],
  forcedTarget: BattleUnit | undefined,
  ctx: BattleContext,
): BattleUnit[] {
  if (forcedTarget && forcedTarget.alive && forcedTarget.hp > 0) return [forcedTarget]
  if (ctx.mode !== 'arena') return gridTargets(source,all,effect.target)
  // ⚠ 「同时结算」下，被打倒的单位血量已归零但尚未死亡 ⇒ **不能再被选为目标**
  //   （否则后续攻击会白白浪费在它身上，等于凭空少打一次）。
  const enemies = all.filter((u) => u.side !== source.side && u.alive && u.hp > 0)
  const allies = all.filter((u) => u.side === source.side && u.alive && u.hp > 0)
  switch (effect.target) {
    case 'enemy': {
      // BOSS 锁定：只要 BOSS 存活，单体攻击就锁定 BOSS。
      //
      // ⚠ 原因：召唤机制的援军血量**必然低于 BOSS**（削弱版小怪），
      //   若仍按「集火最低血」打，队伍会永远在打小怪 → BOSS 永远不死 →
      //   「每 N 回合召唤 2 个小怪」的 BOSS 直接变成不可通关的活门。
      //
      // 影响面：竞技双方都不是 BOSS（无 bossMechanic）→ 不受影响；
      //   非召唤关卡的 BOSS 关只有 BOSS 一个敌人 → 行为不变。
      const boss = enemies.find((u) => u.bossMechanic !== undefined)
      if (boss) return [boss]
      // 并列（血量相同）时按**槽位序**排，不用 id 字典序：
      // 字典序是英灵 id 的拼音字母序，与编队无关，会出现
      // 「怪开局固定去打 caiwenji 这类字母序最小的人」这种反直觉结果。
      const sorted = [...enemies].sort(
        (a, b) => a.hp - b.hp || a.slot - b.slot || a.id.localeCompare(b.id),
      )
      return sorted.slice(0, 1)
    }
    default: return []
    case 'allEnemies':
      return enemies
    case 'ally': {
      const lowest = lowestAlly(source, all)
      return lowest ? [lowest] : []
    }
    case 'allAllies':
      return allies
    case 'self':
      return source.alive ? [source] : []
  }
}

// ─────────────────────────── 伤害 / 治疗 / 护盾 ───────────────────────────

/**
 * **直接伤害**（设计稿 §5）。
 *
 * ```
 * 有效防御 = max(0, 目标防御)
 * 伤害 = 有效攻击 × 技能倍率 ×〔有效攻击 ÷（有效攻击 + 有效防御）〕
 *      × 暴击系数 × 五行系数 × 随机因子
 * ```
 *
 * ⚠ **防御只在这里结算一次**（历史教训：旧实现算了两遍 ——
 *   `atk/(atk+def)` 之后又乘 `(1 - def/(def+1200))`，高防目标被双重削弱）。
 */
export function dealDamage(
  source: BattleUnit,
  target: BattleUnit,
  ratio: number,
  ctx: BattleContext,
  rng: Rng,
  hooks: EffectHooks,
  shieldStrike = false,
  holdThorns = false,
): DamageOutcome {
  const outcome: DamageOutcome = { shieldBroken: false, killed: false }
  // ⚠ 「同时结算」模式下，被打倒的单位血量已归零 ⇒ 后续伤害不再落到它身上。
  if (!source.alive || !target.alive || target.hp <= 0) return outcome
  const deferDeath = ctx.arenaProfile?.simultaneousDeath === true

  const src = effectiveStats(source)
  const tgt = effectiveStats(target)

  // 护盾阶段：护盾**只挂一次**（破盾后不再回复）
  //
  // ⚠ 盾值取配置的 `threshold`（前 X% 血量有盾），不再硬编码 0.3。
  // ⚠ 只在首次受击时挂盾：原实现「盾空 + 血量高于阈值」就补盾，
  //   盾被打掉后下一发伤害又补一面 → 血量永远打不下去 → BOSS 实际无敌。
  let shieldRemaining = target.shield
  let shieldState: BattleLogEntry['shieldState']
  let raised = false
  const shieldMech = target.bossMechanic?.type === 'shieldPhase' ? target.bossMechanic : null
  if (shieldMech && !target.shieldPhaseUsed && target.hp > target.maxHp * shieldMech.threshold) {
    target.shield = Math.round(target.maxHp * shieldMech.threshold)
    target.shieldPhaseUsed = true
    raised = true
    shieldRemaining = target.shield
  }

  // ⚠ 有效防御最低按 0 计（设计稿 §5）
  const defEff = Math.max(0, tgt.def)
  const denom = src.atk + defEff
  let dmg = denom > 0 ? src.atk * (src.atk / denom) * ratio : 0

  outcome.hit = true
  // 暴击
  const crit = rng.next() < src.crit
  if (crit) dmg *= 1 + src.cdmg

  // 相性（攻击侧）
  dmg *= elementFactor(source.element, target.element, ELEMENT_BEATS)

  // 随机因子
  dmg *= rng.float(BATTLE.RANDOM_MIN, BATTLE.RANDOM_MAX)

  const { amount: landed, guarded, note } = guardedHit(target, dmg, hooks)
  let amount = landed

  // 护盾吸收
  if (shieldRemaining > 0) {
    const bonus = shieldStrike ? Math.min(shieldRemaining, Math.round(amount * (P.shieldStrike - 1))) : 0
    const absorbed = Math.min(shieldRemaining, amount + bonus)
    target.shield -= absorbed
    amount -= absorbed - bonus
    if (target.shield <= 0) {
      outcome.shieldBroken = true
      target.shieldFrom = undefined
    }
    shieldState = { remaining: target.shield, absorbed, raised, broken: outcome.shieldBroken }
    if (amount <= 0) {
      hooks.push({
        round: hooks.round,
        kind: 'damage',
        actorId: source.id,
        targetId: target.id,
        amount: absorbed,
        absorbed: true,
        shieldState,
        ...guarded,
        text: `${target.name} 的护盾吸收了 ${absorbed} 点伤害`,
      })
      return outcome
    }
  }

  loseHp(target, source.id, amount, hooks)
  hooks.push({
    round: hooks.round,
    kind: 'damage',
    actorId: source.id,
    targetId: target.id,
    amount,
    crit,
    ...(shieldState ? { shieldState } : {}),
    ...guarded,
    text: `${target.name} 受到 ${amount} 点伤害${crit ? '（暴击）' : ''}${note}`,
  })

  outcome.dealt = amount
  if (!holdThorns || target.hp <= 0) reflectThorns(source, target, amount, deferDeath, hooks)

  // killed 只表示原目标被击败，不能把反伤判死算作施法者击杀。
  if (target.hp <= 0) {
    outcome.killed = true
    recordDefeat(target, source.id, deferDeath, hooks)
  }
  return outcome
}

/** 首领反伤，护盾先挡。 */
function reflectThorns(source: BattleUnit, target: BattleUnit, dealt: number, deferDeath: boolean, hooks: EffectHooks) {
  const mech = target.bossMechanic
  if (mech?.type !== 'thorns' || dealt <= 0 || source.hp <= 0 || bossEased(target, hooks.round)) return
  const reflect = Math.max(1, Math.round(dealt * mech.ratio))
  const absorbed = Math.min(source.shield, reflect)
  const hurt = reflect - absorbed
  source.shield -= absorbed
  if (absorbed && source.shield <= 0) source.shieldFrom = undefined
  loseHp(source, target.id, hurt, hooks)
  hooks.push({
    round: hooks.round,
    kind: 'damage',
    bossCue: 'thorns',
    actorId: target.id,
    targetId: source.id,
    amount: hurt || absorbed,
    ...(hurt ? {} : { absorbed: true }),
    ...(absorbed ? { shieldState: { remaining: source.shield, absorbed, broken: source.shield <= 0 } } : {}),
    text: hurt ? `${target.name} 反伤 ${hurt} 点` : `${source.name} 的护盾挡下 ${absorbed} 点反伤`,
  })
  if (source.hp <= 0) recordDefeat(source, target.id, deferDeath, hooks)
}

/** 扣掉首领的减伤。直伤、持续伤害和灼毒结清都走这里。 */
function guardedHit(target: BattleUnit, damage: number, hooks: EffectHooks) {
  const guard = bossGuard(target, hooks.all ?? [], hooks.round)
  const amount = Math.max(1, Math.round(damage * (1 - guard)))
  const blocked = Math.round(damage) - amount
  if (!guard) return { amount, note: '' }
  const mech = target.bossMechanic
  const name = mech?.type === 'armor' ? mech.name : '援军庇护'
  return { amount, guarded: { guarded: blocked }, note: `，${name}挡下 ${blocked}` }
}

/** 直伤、反伤和持续伤害统一判死。竞技同时结算保留本回合行动，回合末再发死亡事件。 */
function recordDefeat(unit: BattleUnit, actorId: string, deferDeath: boolean, hooks: EffectHooks) {
  unit.hp = 0
  if (deferDeath) {
    unit.pendingDeath = true
    unit.pendingDeathBy = actorId
    return
  }
  unit.alive = false
  hooks.push({
    round: hooks.round,
    kind: 'death',
    actorId,
    targetId: unit.id,
    amount: 0,
    text: `${unit.name} 被击败`,
  })
}

function applyDot(unit: BattleUnit, ctx: BattleContext, hooks: EffectHooks) {
  for (const regen of unit.statuses.filter(s => s.kind === 'renew')) {
    const amount = Math.min(unit.maxHp-unit.hp,Math.round(regen.value))
    if (amount <= 0) continue
    unit.hp += amount
    hooks.healById[regen.sourceId] = (hooks.healById[regen.sourceId] ?? 0) + amount
    hooks.push({round:hooks.round, kind:'heal', actorId:regen.sourceId, targetId:unit.id, amount, text:unit.name + ' 持续治疗 +' + amount})
  }
  const dots = unit.statuses.filter((s) => s.kind === 'dot' || s.kind === 'mark')
  for (const dot of dots) {
    if (!unit.alive) return
    const { amount, guarded } = guardedHit(unit, dot.value, hooks)
    loseHp(unit, dot.sourceId, amount, hooks)
    hooks.push({
      round: hooks.round,
      kind: 'dot',
      condition: dot.kind === 'mark' ? 'mark' : dot.dotKind,
      actorId: dot.sourceId,
      targetId: unit.id,
      amount,
      ...guarded,
      text:
        dot.kind === 'mark'
          ? `${unit.name} 因墨印损失 ${amount} 点生命`
          : `${unit.name} 因${dot.dotKind === 'poison' ? '中毒' : '灼烧'}损失 ${amount} 点生命`,
    })
    if (unit.hp <= 0) {
      recordDefeat(unit, dot.sourceId, ctx.arenaProfile?.simultaneousDeath === true, hooks)
      break
    }
  }
}

// ─────────────────────────── 敌人模板索引 ───────────────────────────

/** 供召唤机制查找敌人模板。由 config/enemies.ts 在加载时注册。 */
export const ENEMY_TEMPLATES = new Map<string, EnemyDef>()

export function registerEnemyTemplates(defs: readonly EnemyDef[]) {
  for (const def of defs) ENEMY_TEMPLATES.set(def.id, def)
}

// ─────────────────────────── 批量模拟 ───────────────────────────

export interface SimulationSummary {
  trials: number
  winRate: number
  avgRounds: number
}

/** 批量模拟通关率（用于数值调参，§5.8） */
export function simulateWinRate(
  setup: Omit<BattleSetup, 'ctx'> & { ctx: Omit<BattleContext, 'seed'> },
  trials = 200,
  seedBase = 12345,
): SimulationSummary {
  let wins = 0
  let totalRounds = 0
  for (let i = 0; i < trials; i++) {
    const result = runBattle({ ...setup, ctx: { ...setup.ctx, seed: seedBase + i } })
    if (result.win) wins++
    totalRounds += result.rounds
  }
  return {
    trials,
    winRate: wins / trials,
    avgRounds: totalRounds / trials,
  }
}

export { elementFactor }
export type { Element, SkillTarget }
