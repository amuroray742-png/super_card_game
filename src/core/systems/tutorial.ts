/**
 * **新手引导的纯逻辑层**（细化稿 §4）。
 *
 * ## 权威归属
 *
 * 教学进度存在**存档**里（`save.tutorial`，存档 v15 起），**只有服务端能写**
 * （AGENTS.md 铁律 #11）。本模块的函数是 core 里的纯函数：
 * 不碰 DOM、不碰 localStorage、不读时钟（时间由调用方注入）。
 *
 * ## 两条推进路径
 *
 * - **事件**（主路径）：业务动作成功后由动作层抛 `TutorialEvent`，
 *   `advanceTutorial` 据此推进 —— 与业务结果**同一事务**落库。
 * - **状态代理**（兜底）：迁移 / 导入时用 `deriveTutorialState` 从存档现状反推，
 *   让旧档能接续（细化稿 §4.7）。
 *
 * ## 确认通道（`tutorial.ack`）
 *
 * 纯查看型教学（卡牌收藏 / 背包物资 / 图鉴 / 队伍重整）在服务端**没有**
 * 对应业务动作 ⇒ 它们的完成凭证由 `tutorial.ack` 带上来：
 * 客户端声明「我确认了」，服务端校验**目标确实属于玩家**后落库。
 *
 * ⚠ **完成状态不会消失**：每日 / 每周 / 赛季 / 队伍重整都不碰 `save.tutorial`。
 */
import type {
  HeroState,
  OpeningStep,
  SaveData,
  TutorialEvent,
  TutorialModuleProgress,
  TutorialState,
} from '../model/types.ts'
import type { GameAction } from './actions.ts'
import { ACTION_RESTRICTION_POLICY, TUTORIAL_MODULES, TUTORIAL_MODULE_INDEX, TUTORIAL_OPENING_STEPS, TUTORIAL_OPENING_STEP_INDEX, OPENING_SAFE_ROUTES, OPENING_WHITELIST_ROUTES, resolveTutorialModuleId, type RestrictableActionType, type TutorialAckEventType, type TutorialModuleDef, type TutorialModuleId } from '../config/tutorial.ts'
import { GAME_ERROR_CODES, type GameErrorCode } from '../config/game-errors.ts'
import { HERO_INDEX } from '../config/heroes/index.ts'
import { DUNGEON_INDEX, DUNGEON_STAGE_INDEX, DUNGEON_VARIANTS, type DungeonKind } from '../config/dungeons.ts'
import { isExpBook, type ItemId } from '../config/items.ts'
import { tacticOptionsFor } from '../config/tactics.ts'
import { LEVEL, REALMS, RELIC } from '../config/economy.ts'
import { dayIndex } from '../time.ts'
import { canBreakRealm, canStarUp, skillLevelCap, skillUpCost } from './growth.ts'
import { relicUpgradeCost } from './relic.ts'
import { dungeonUnlocked } from './dungeons.ts'
import { previewRebirth } from './rebirth.ts'
import { taskViews } from './tasks.ts'

// ─────────────────────────── 开场任务 ───────────────────────────

/**
 * 从存档现状推导开场步骤（细化稿 §4.7）。
 *
 * | 存档现状 | 结果 |
 * |---|---|
 * | `campaign.clearedStage >= 1` | 4（开场完成） |
 * | `team.slots` 有任一非空 | 3（只差首战） |
 * | `heroes` 非空 或 `gacha.newbieUsed` | 2（只差编队） |
 * | 其余 | 1（从「招募远征队」接续） |
 *
 * ⚠ 这三个谓词**单调不减**（招到人不会没人、编队不会自动清空、
 *   通关数只增）⇒ 推导结果只会前进 ⇒ 可以安全地取「当前值与推导值的较大者」。
 */
export function deriveOpeningStep(save: SaveData): OpeningStep {
  if (save.campaign.clearedStage >= 1) return 4
  if (save.team.slots.some((id) => id !== null && id !== undefined)) return 3
  if (Object.keys(save.heroes).length > 0 || save.gacha.newbieUsed) return 2
  return 1
}

/** 当前开场步骤 */
export function openingStepOf(save: SaveData): OpeningStep {
  return save.tutorial?.openingStep ?? deriveOpeningStep(save)
}

/** 开场是否已完成 */
export function openingFinished(save: SaveData): boolean {
  return openingStepOf(save) === 4
}

/**
 * **开场期间允许访问的路由名集合**（守卫口径，细化稿 §5.0）。
 *
 * | 来源 | 路由 |
 * |---|---|
 * | 当前步骤的目标路由 | 第 1 步 `gacha` / 第 2 步 `formation` / 第 3 步 `expedition` |
 * | **已完成**步骤的路由 | 「招募、编队与远征的开场步骤完成后，其基础功能视为已完成引导」（`plan.md` 行 2589） |
 * | 底栏放行的两个入口 | `expedition`（落点）/ `temple`（名册） |
 *
 * ⚠ **白名单**（`/login` `/compliance` `/settings` `/guide`）不在这里 ——
 *   它是**独立**的一层，由守卫另行放行（见 `OPENING_WHITELIST_ROUTES`）。
 *
 * @param step 当前开场步骤（1 / 2 / 3）
 */
export function openingAllowedRoutes(step: OpeningStep): ReadonlySet<string> {
  const allowed = new Set<string>(OPENING_SAFE_ROUTES)
  for (const def of TUTORIAL_OPENING_STEPS) {
    if (def.step <= step) allowed.add(def.route)
  }
  return allowed
}

/**
 * **开场期间是否应当拦截某个路由**。
 *
 * @param routeName 目标路由名（vue-router 的 name）
 * @param step 当前开场步骤（1 / 2 / 3）
 */
export function openingBlocksRoute(routeName: string, step: OpeningStep): boolean {
  if (step < 1 || step > 3) return false
  if ((OPENING_WHITELIST_ROUTES as readonly string[]).includes(routeName)) return false
  return !openingAllowedRoutes(step).has(routeName)
}

/**
 * **这一条开场步骤是否劫持浏览器「返回」键**（评审 §14 · B10）。
 *
 * | 步骤 | 返回键 | 为什么 |
 * |---|---|---|
 * | 1 招募远征队 | **劫持** | 首次付费前：防「没看懂概率公示就乱花钱」 |
 * | 2 编队出发 | **放开** | 没有对应的风险收益，劫持只是「被困住」 |
 * | 3 打通营地外沿 | **放开** | 同上 |
 *
 * ⚠ **口径在配置里**（`TutorialOpeningStepDef.blocksBackKey`）⇒
 *   表现层（路由守卫）只读这里，**不许自己写 `step === 1`**（铁律 #3）。
 *
 * ⚠ **放开返回键 ≠ 放开路由**：深链拦截（`openingBlocksRoute`）与底栏置灰**照旧**
 *   —— B10 只松了「返回键」这一件。
 */
export function openingBlocksBackKey(step: OpeningStep): boolean {
  if (step < 1 || step > 3) return false
  const def = TUTORIAL_OPENING_STEP_INDEX.get(step)
  return def?.blocksBackKey === true
}

// ─────────────────────────── 触发谓词 ───────────────────────────

/** 有可出战阵容 */
function hasTeam(save: SaveData): boolean {
  return save.team.slots.some((id) => id !== null && id !== undefined)
}

/** 背包里有训练手册 */
function hasExpBook(save: SaveData): boolean {
  return Object.entries(save.items).some(([id, n]) => n > 0 && isExpBook(id as ItemId))
}

/** 某名队员的某项技能现在能不能升（材料 + 银两都够） */
function canUpgradeSkill(save: SaveData, hero: HeroState): boolean {
  const element = HERO_INDEX.get(hero.id)?.element
  if (!element) return false
  const cap = skillLevelCap(hero.level)
  for (let i = 0; i < hero.skillLevels.length; i++) {
    const current = hero.skillLevels[i] ?? 0
    if (current >= cap) continue
    const cost = skillUpCost(current, element)
    if (!cost) continue
    if ((save.items[cost.materialId] ?? 0) >= cost.material && save.player.silver >= cost.silver) {
      return true
    }
  }
  return false
}

/** 这件遗物现在能不能强化（强化石 + 银两都够） */
function canUpgradeRelic(save: SaveData, level: number): boolean {
  const cost = relicUpgradeCost(level)
  if (!cost) return false
  if (save.player.silver < cost.silver) return false
  return Object.entries(cost.stones).every(([id, n]) => (save.items[id as ItemId] ?? 0) >= (n ?? 0))
}

/**
 * 该种类是否已有**任一变体**解锁。
 *
 * ⚠ **强化副本的解锁线看「仓库里遗物的最高等级」** ⇒ 客户端必须传
 *   **服务端口径**的仓库事实（镜像里只有已装备件），
 *   否则客户端永远判「未解锁」⇒ 这条教学**一次都不会出现**（死路）。
 */
function hasUnlockedDungeon(
  save: SaveData,
  kind: DungeonKind,
  facts?: TutorialFacts,
): boolean {
  return DUNGEON_VARIANTS.some(
    (v) =>
      v.kind === kind &&
      dungeonUnlocked(save, v, { maxRelicLevel: relicMaxLevelOf(save, facts) }).unlocked,
  )
}

/** 是否有任一已达标且未领取的任务（每日或每周） */
function hasClaimableTask(save: SaveData, now: number): boolean {
  return (
    taskViews(save.daily, now, 'daily').some((v) => v.completed && !v.claimed) ||
    taskViews(save.daily, now, 'weekly').some((v) => v.completed && !v.claimed)
  )
}

/**
 * **触发判定需要的「存档之外的事实」**（服务端口径）。
 *
 * ⚠ **为什么需要它**：客户端镜像里 `save.relics` 只有**已装备**件
 *   （仓库分表，见 `serializePublicSave`）⇒ 「持有 ≥1 件遗物」
 *   「有可强化的遗物」这两条谓词**客户端根本算不出来**
 *   ⇒ 只能把**服务端口径**当事实传进来（铁律 #4：口径只有一份）。
 *
 * ⚠ **两边必须给同一个值**：
 *   - **服务端**：存档里的 `save.relics` 就是**全量仓库**（只有心跳才只带已装备件）
 *     ⇒ 不传事实也对得上；
 *   - **客户端**：传服务端统计接口的 `relicStats`（总件数 / 仓库最高等级）。
 */
export interface TutorialFacts {
  /** 仓库里的遗物件数（服务端口径） */
  relicTotal?: number
  /** 仓库里**最高等级**的遗物等级（服务端统计口径） */
  relicMaxLevel?: number
}

/** 仓库里的遗物件数（事实优先；没有事实就退回存档里的遗物） */
function relicCountOf(save: SaveData, facts?: TutorialFacts): number {
  if (typeof facts?.relicTotal === 'number') return facts.relicTotal
  return save.relics.length
}

/** 仓库里等级最高的那件遗物的等级（事实优先） */
function relicMaxLevelOf(save: SaveData, facts?: TutorialFacts): number {
  if (typeof facts?.relicMaxLevel === 'number') return facts.relicMaxLevel
  return save.relics.reduce((max, r) => Math.max(max, r.level), 0)
}

/**
 * **每条模块教学的触发谓词**。
 *
 * ⚠ 语义：「玩家此刻进入该模块时，这条教学是否应当出现」。
 *   谓词**单调不减**（招到人、拿到遗物、通关数只增）⇒
 *   触发过一次之后再进入仍会继续提示，直到教学完成。
 */
const MODULE_TRIGGERS: Record<
  TutorialModuleId,
  (save: SaveData, now: number, facts?: TutorialFacts) => boolean
> = {
  /**
   * ⚠ **主线补给的触发谓词 = 「主线已开线」（首胜 ⇒ `clearedStage >= 1`）**，
   *   **不是**设计稿 §6.4.1 总表里那一格的「主线通道有可结算次数」。
   *
   * 换口径的三条理由（缺一条就不该换）：
   *
   * ① **单调性**：触发谓词必须**单调不减**（招到人、拿到遗物、通关数只增）。
   *   「有可结算次数」**不是**单调的 —— 一趟车到货、又被玩家别的动作结算掉，
   *   它就从「≥1」掉回「0」⇒ **说明卡会在玩家眼前凭空消失**
   *   （违反设计稿 §10.4「条件失效时教学不丢」）。
   * ② **客户端根本算不出来**：「可结算次数」的真值在**服务端账本**里
   *   （心跳回执的 `pending`）；存档镜像里的 `effectiveMs` 是**上一次结算后的余数**
   *   ⇒ 客户端拿它当谓词，这条教学**一次都不会出现**（实测如此）。
   * ③ **服务端也得判得了同一个值**：`isActionRestricted` 在 `applyAction` 入口判，
   *   而服务端在进动作**之前**已经结清了挂机账本（`prepare`）
   *   ⇒ 那一刻「可结算次数」恒为 0，闸门永远不生效（客户端 / 服务端两套口径）。
   *
   * ⇒ 落地口径：**首胜（= 开场完成）⇒ 主线补给教学出现**
   *   （与设计稿 §5.0「开场完成 → 触发『主线补给』模块教学」一致）；
   *   完成判定仍然是「回执含 main 通道的**实际**结算」（§6.4.2，空结算不推进）。
   *   玩家点「全部领取」时若车还没到，等下一趟即可 —— 不是死路（按钮始终可点）。
   */
  main_idle: (s) => s.campaign.clearedStage >= 1,
  temple_roster: (s) => Object.keys(s.heroes).length > 0,
  team_preset: (s) => hasTeam(s),
  tactic_prefs: (s) =>
    s.team.slots.some((id) => {
      if (!id) return false
      const def = HERO_INDEX.get(id)
      return !!def && tacticOptionsFor(def).some((o) => o.available)
    }),
  backpack_items: (s) => Object.values(s.items).some((n) => n > 0),
  hero_train: (s) =>
    hasExpBook(s) && Object.values(s.heroes).some((h) => h.level < LEVEL.MAX),
  hero_star: (s) =>
    Object.entries(s.heroes).some(([id, h]) => canStarUp(h, s.player.shards[id] ?? 0)),
  skill_upgrade: (s) => Object.values(s.heroes).some((h) => canUpgradeSkill(s, h)),
  realm_break: (s) => Object.values(s.heroes).some((h) => canBreakRealm(h.level, s.player.silver)),
  // ⚠ 评审 §14 · B6：三条副本教学合并成一条「补给线」⇒ **三条线任一解锁**就触发。
  //   ⇒ 它**不再依赖服务端仓库统计**（技能 / 遗物线不需要仓库事实）
  //   ⇒ 少一条「仓库统计没到位 ⇒ 这条教学永远不出现」的死锁。
  dungeon_supply: (s, _now, f) =>
    hasTeam(s) &&
    (hasUnlockedDungeon(s, 'skill', f) ||
      hasUnlockedDungeon(s, 'relic', f) ||
      hasUnlockedDungeon(s, 'enhance', f)),
  relic_equip: (s, _now, f) => relicCountOf(s, f) > 0 && Object.keys(s.heroes).length > 0,
  relic_upgrade: (s, _now, f) => {
    // ⚠ 遗物**最低 Lv1** ⇒ 「仓库里一件都没有」时最高等级是 0，
    //   而 `relicUpgradeCost(0)` 会给出 1→2 的报价 ⇒ 必须先卡住「有没有遗物」。
    const level = relicMaxLevelOf(s, f)
    if (level < RELIC.MIN_LEVEL) return false
    return canUpgradeRelic(s, level)
  },
  daily_signin: (s, now) => openingStepOf(s) === 4 && s.daily.lastSignInDay !== dayIndex(now),
  daily_tasks: (s, now) => hasClaimableTask(s, now),
  codex: (s) => Object.keys(s.heroes).length > 0,
  arena_mirror: (s) => hasTeam(s),
  ladder: (s) => Object.keys(s.heroes).length > 0,
  rebirth: (s) => previewRebirth(s).eligible,
  camp: (s) => (s.camp?.openedAt ?? 0) > 0,
}

// ─────────────────────────── 状态代理（迁移 / 导入用） ───────────────────────────

/**
 * **完成凭证**（状态代理）。
 *
 * ⚠ 与触发谓词**必须不同**：触发谓词回答「现在该不该提示」，
 *   状态代理回答「玩家是不是**已经做过**了」。
 *   两者写成同一个 ⇒ 该模块永远直接判定完成 ⇒ 教学一次都不会出现。
 *
 * ⚠ 没有可靠凭证的模块（纯查看型 / 主线补给）**不写代理**：
 *   按 `plan.md` 的口径「缺少凭证时在下一次符合条件且玩家进入时触发」。
 */
const MODULE_COMPLETE_BY: Partial<Record<TutorialModuleId, (save: SaveData) => boolean>> = {
  team_preset: (s) => s.team.presets.length > 0,
  tactic_prefs: (s) => Object.keys(s.team.tactics ?? {}).length > 0,
  hero_train: (s) => Object.values(s.heroes).some((h) => h.level > 1 || h.exp > 0),
  hero_star: (s) => Object.values(s.heroes).some((h) => h.star > 1),
  skill_upgrade: (s) => Object.values(s.heroes).some((h) => h.skillLevels.some((lv) => lv > 1)),
  // ⚠ 境界**由等级派生**（`REALMS`），存档里没有 realm 字段 ⇒ 用「已跨过第一境界」判定
  realm_break: (s) => Object.values(s.heroes).some((h) => h.level > REALMS[0].maxLevel),
  // ⚠ 合并后：**任意一种**副本通关 ⇒ 这条教学算完成（教的是同一个结构）
  dungeon_supply: (s) =>
    clearedDungeonOfKind(s, 'skill') ||
    clearedDungeonOfKind(s, 'relic') ||
    clearedDungeonOfKind(s, 'enhance'),
  relic_equip: (s) => Object.keys(s.equipped).length > 0,
  relic_upgrade: (s) => s.relics.some((r) => r.level > 1),
  daily_signin: (s) => s.daily.signInStreak > 0,
  daily_tasks: (s) => s.daily.taskClaimed.length > 0,
  arena_mirror: (s) => s.arena.lastChallenge !== null,
  ladder: (s) => s.arena.ladder.squads.some((row) => row.some((id) => id !== null)),
  rebirth: (s) => s.player.rebirthCount > 0,
  camp: (s) => (s.camp?.delivered ?? 0) > 0,
}

/** 是否通关过该种类的任一副本关卡 */
function clearedDungeonOfKind(save: SaveData, kind: DungeonKind): boolean {
  return Object.keys(save.dungeons.cleared).some((stageId) => {
    const stage = DUNGEON_STAGE_INDEX.get(stageId)
    if (!stage) return false
    return DUNGEON_INDEX.get(stage.variantId)?.kind === kind
  })
}

// ─────────────────────────── 事件守卫 ───────────────────────────

/**
 * **同一事件在不同上下文下是否算数**。
 *
 * 例：`dungeon.cleared` 现在只对应**一条**「补给线」教学（三种副本都算，评审 §14 · B6）
 *   ⇒ 不再按通道种类分派；
 * `idle.claimed` 四条通道共用 ⇒ 只有含 `main` 的那次才算主线补给教学完成
 * （空结算与其它通道的结算**都不计入**，细化稿 §9）。
 */
const MODULE_GUARDS: Partial<Record<TutorialModuleId, (event: TutorialEvent) => boolean>> = {
  main_idle: (e) => e.type === 'idle.claimed' && e.channels.includes('main'),
  // ⚠ 合并后**不再按种类分派**（三种副本都算「学会了补给线」这一件事）
  dungeon_supply: (e) => e.type === 'dungeon.cleared',
}

// ─────────────────────────── 状态读写 ───────────────────────────

/** 取模块进度（没有记录时返回「未开始」的形状） */
export function moduleProgressOf(save: SaveData, moduleId: TutorialModuleId): TutorialModuleProgress {
  return save.tutorial?.modules?.[moduleId] ?? { started: false, done: false }
}

/**
 * **从存档现状推导整份教学状态**（迁移 / 导入共用）。
 *
 * ⚠ 迁移与回看**均不补发任何原玩法奖励**（`plan.md` 行 2626）：
 *   本函数只算教学进度，不碰任何资源。
 */
export function deriveTutorialState(save: SaveData): TutorialState {
  const modules: Record<string, TutorialModuleProgress> = {}
  for (const def of TUTORIAL_MODULES) {
    const done = MODULE_COMPLETE_BY[def.id]?.(save) ?? false
    modules[def.id] = { started: done, done }
  }
  return {
    openingStep: deriveOpeningStep(save),
    modules,
  }
}

/**
 * **推进教学**（业务动作成功后调用，**同一事务内**）。
 *
 * ⚠ 只有动作成功才调 ⇒ 失败的��作不会推进教学（「操作失败了教学却过了」）。
 * ⚠ **幂等**：同一事件重放不会二次推进（`done` 已为 true 时直接跳过）。
 *
 * @param save 存档（**原地修改**）
 * @param event 业务事件
 * @param now 服务端时钟（毫秒），用于记录完成时间
 */
export function advanceTutorial(save: SaveData, event: TutorialEvent, now: number): void {
  const state = save.tutorial ?? (save.tutorial = { openingStep: 1, modules: {} })
  state.modules = state.modules ?? {}

  // ── 开场：按存档现状重算，只前进不后退 ──
  const derived = deriveOpeningStep(save)
  if (derived > state.openingStep) {
    state.openingStep = derived
    if (derived === 4 && !state.openingDoneAt) state.openingDoneAt = now
  }

  // ── 模块：事件命中 + 守卫通过 ⇒ 完成 ──
  for (const def of TUTORIAL_MODULES) {
    const progress = state.modules[def.id] ?? { started: false, done: false }
    state.modules[def.id] = progress
    if (progress.done) continue
    if (!def.completeOn.includes(event.type)) continue
    // ⚠ 评审 §14 · B8：**跳过只完成被跳过的那一条**。
    //   四条纯查看型教学的 `completeOn` 都含 `'tutorial.skipped'`
    //   ⇒ 不加这一条判断的话，跳过「卡牌收藏」会把图鉴 / 背包 / 重整一起带过去。
    //   ⇒ 这里按事件自带的 `moduleId` 精确匹配（**通用规则**，不逐模块写守卫）。
    if (event.type === 'tutorial.skipped' && event.moduleId !== def.id) continue
    const guard = MODULE_GUARDS[def.id]
    if (guard && !guard(event)) continue
    progress.started = true
    progress.done = true
    progress.doneBy = event.type
    progress.doneAt = now
  }

  // ── 模块：已可用但还没做的，记一笔「已可用」（诊断用，不影响行为）──
  for (const def of TUTORIAL_MODULES) {
    const progress = state.modules[def.id]
    if (!progress || progress.done) continue
    if (!MODULE_TRIGGERS[def.id](save, now)) continue
    progress.started = true
  }
}

// ─────────────────────────── 查询 ───────────────────────────

/**
 * 某条模块教学**此刻是否应当触发**。
 *
 * ⚠ 只在「玩家进入该模块时」被调用 —— 教学**不主动弹窗打断**（细化稿 §2.4）。
 */
export function moduleTriggered(
  save: SaveData,
  moduleId: TutorialModuleId,
  now: number,
  facts?: TutorialFacts,
): boolean {
  const def = TUTORIAL_MODULE_INDEX.get(moduleId)
  if (!def) return false
  if (moduleProgressOf(save, moduleId).done) return false
  return MODULE_TRIGGERS[moduleId](save, now, facts)
}

/**
 * 某条模块教学在未完成时**受限的服务端动作**。
 *
 * ⚠ **限制闸门待开的模块一律返回空**（`restrictionPending`）：
 *   纯查看型教学的完成凭证来自 `tutorial.ack` 动作，
 *   表现层的引导层还没接线时玩家**发不出**这个确认
 *   ⇒ 此时锁住玩家就是死路（AGENTS.md 铁律 #22）。
 */
export function moduleRestrictedActions(
  save: SaveData,
  moduleId: TutorialModuleId,
  now: number,
  facts?: TutorialFacts,
): readonly RestrictableActionType[] {
  const def = TUTORIAL_MODULE_INDEX.get(moduleId)
  if (!def) return []
  if (def.restrictionPending) return []
  if (!moduleTriggered(save, moduleId, now, facts)) return []
  return def.restricted
}

/** 某个动作此刻是否被教学限制 */
export function isActionRestricted(
  save: SaveData,
  actionType: string,
  now: number,
  facts?: TutorialFacts,
): boolean {
  for (const def of TUTORIAL_MODULES) {
    if (!(def.restricted as readonly string[]).includes(actionType)) continue
    if ((moduleRestrictedActions(save, def.id, now, facts) as readonly string[]).includes(actionType)) {
      return true
    }
  }
  return false
}

/** 当前受限的**表现层能力** id 集合 */
export function restrictedUiIds(
  save: SaveData,
  now: number,
  facts?: TutorialFacts,
): readonly string[] {
  const out: string[] = []
  for (const def of TUTORIAL_MODULES) {
    if (def.restrictionPending) continue
    if (!moduleTriggered(save, def.id, now, facts)) continue
    out.push(...def.restrictedUi)
  }
  return out
}

/**
 * **导入档的教学进度归一化**（`save.import` 路径专用）。
 *
 * ## 口径
 *
 * - **只接受「已完成」**：`done === true` 才认；
 *   「做到一半」没有凭证可校验 ⇒ 不认（那部分仍按 `fallback` 的推导结果）。
 * - **开场步骤不继承**：它有**硬凭证**（存档现状：有首胜 / 有编队 / 有招募）
 *   ⇒ 一律取 `fallback` 里推导出来的那个。
 * - **不补发任何奖励**：教学完成只影响「是否受限」，不给资源（铁律 #11）。
 *
 * ## 为什么允许继承模块进度
 *
 * 教学进度是**玩家自己的体验**（他确实学过这些功能了），而且它**只解除限制、
 * 不给好处** ⇒ 继承它不可能被用来刷资源。
 * 反过来，「一律重新推导」会让**一份老存档导入后被从头教一遍**，
 * 而教学期间还会真的锁住相关玩法（细化稿 §6.3）⇒ 玩家会莫名其妙地「功能被锁了」。
 *
 * @param raw 导入档里带的教学进度（形状不可信 ⇒ 全字段校验）
 * @param fallback 按存档现状推导出来的教学进度（不可信输入之外的兜底）
 */
export function normalizeImportedTutorialState(
  raw: unknown,
  fallback: TutorialState,
): TutorialState {
  const modules: Record<string, TutorialModuleProgress> = { ...fallback.modules }
  if (raw && typeof raw === 'object') {
    const input = raw as { modules?: Record<string, unknown> }
    const rawModules = input.modules
    if (rawModules && typeof rawModules === 'object') {
      // ⚠ 评审 §14 · B6：**旧 id 也要认**（三条副本教学合并成一条）⇒ 先折算再取。
      //   旧档里 `dungeon_skill` / `dungeon_relic` / `dungeon_enhance` 任一已完成
      //   ⇒ 新 id `dungeon_supply` 视为已完成（玩家已经学过「材料来自副本」）。
      for (const [rawId, entry] of Object.entries(rawModules)) {
        const id = resolveTutorialModuleId(rawId)
        if (!id) continue
        if (!entry || typeof entry !== 'object') continue
        if ((entry as { done?: unknown }).done !== true) continue
        modules[id] = { started: true, done: true }
      }
    }
  }
  // ⚠ 开场步骤**只取推导值**：客户端说什么不算数（有硬凭证）。
  return { ...fallback, modules }
}

// ─────────────────────────── 确认落库通道 ───────────────────────────

/**
 * **纯查看型事件 → 事件的构造器**（确认通道专用）。
 *
 * ⚠ `Record` 穷举 `TutorialAckEventType` ⇒ 新增一种纯查看型事件而忘了写构造器，
 *   **编译不过**（不会静默漏掉一条教学）。
 */
const ACK_EVENT_BUILDERS: Record<TutorialAckEventType, (target: string) => TutorialEvent | null> = {
  'temple.rosterViewed': (t) => (t ? { type: 'temple.rosterViewed', heroId: t } : null),
  'codex.viewed': (t) => (t ? { type: 'codex.viewed', heroId: t } : null),
  'item.viewed': (t) => (t ? { type: 'item.viewed', itemId: t } : null),
  'rebirth.explained': () => ({ type: 'rebirth.explained' }),
}

/** 确认通道的校验结果 */
export type TutorialAckOutcome =
  | { ok: true; /** 本次是否真的完成了这条教学（此前已完成 ⇒ false） */ completed: boolean }
  | { ok: false; code: GameErrorCode; message: string }

/**
 * **「确认落库」通道（`tutorial.ack` 动作）的服务端校验**。
 *
 * ## 为什么需要这条通道
 *
 * 服务端**没有**「玩家看了某个界面」这种凭证 ⇒ 纯查看型教学
 * （卡牌收藏 / 背包物资 / 图鉴 / 队伍重整）的完成凭证
 * 只能由客户端发一条确认动作上来。
 * 没有它 ⇒ 教学进度刷新即丢（铁律 #11：进度必须落库）。
 *
 * ## 服务端能校验什么
 *
 * ① 该教学**确实有**确认通道 —— 普通模块不能用 ack 走捷径；
 * ② 该教学**当前确实触发** —— 前置条件不成立就不该确认；
 * ③ 确认目标**确实属于玩家** —— 没拥有的队员 / 物资一律拒绝。
 *
 * ⚠ 服务端**无法**校验「玩家真的看了那个界面」（那只有客户端知道），
 *   所以这条通道的口径是「客户端声明 + 服务端校验归属」。
 *
 * @param targetId 确认时指明的目标（队员 id / 物资 id；`target: 'none'` 时可空）
 * @param skipped 是否是「跳过」这条教学（评审 §14 · B8）
 */
export function ackTutorialModule(
  save: SaveData,
  moduleId: string,
  targetId: string | null,
  now: number,
  skipped = false,
): TutorialAckOutcome {
  const def = TUTORIAL_MODULE_INDEX.get(moduleId as TutorialModuleId)
  if (!def) {
    return { ok: false, code: GAME_ERROR_CODES.NOT_FOUND, message: '教学模块不存在' }
  }
  // ── 跳过分支（评审 §14 · B8）──
  if (skipped) {
    // ① 只允许跳过**被标记为可跳过**的教学
    //    ⇒ 否则「跳过」就变成了绕开教学限制的后门（服务端必须拦）
    if (!def.skippable) {
      return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '该教学不支持跳过' }
    }
    // ② 配置护栏：可跳过的教学必须真的把 `'tutorial.skipped'` 列为完成凭证
    //    ⇒ 否则点了「跳过」教学却不完成 ⇒ 玩家还是被锁（死路）
    if (!def.completeOn.includes('tutorial.skipped')) {
      return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '该教学的跳过配置有误' }
    }
    // 幂等：已完成就什么都不做（不算失败，也不重复落库）
    if (moduleProgressOf(save, def.id).done) return { ok: true, completed: false }
    // 前置条件不成立 ⇒ 这条教学当前没有开启（跳过的前提与确认一致）
    if (!MODULE_TRIGGERS[def.id](save, now)) {
      return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '该教学当前没有开启' }
    }
    // ⚠ **不校验目标归属**：跳过不需要「看过某个队员 / 某件物资」
    return { ok: true, completed: true }
  }
  const ack = def.ack
  if (!ack) {
    return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '该教学没有确认通道' }
  }
  // ⚠ 配置护栏：通道的事件类型必须真的能完成这条模块。
  //   否则玩家点了「知道了」却什么都没发生 ⇒ 永远点不完（死路）。
  if (!def.completeOn.includes(ack.event)) {
    return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '该教学的确认通道配置有误' }
  }
  // 幂等：已完成就什么都不做（不算失败，也不重复落库）
  if (moduleProgressOf(save, def.id).done) return { ok: true, completed: false }
  // 前置条件不成立 ⇒ 这条教学当前没有开启
  if (!MODULE_TRIGGERS[def.id](save, now)) {
    return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '该教学当前没有开启' }
  }
  // 目标归属校验：确认的东西必须是玩家**已经拥有**的
  if (ack.target === 'hero') {
    if (!targetId || !save.heroes[targetId]) {
      return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '确认目标不存在' }
    }
  } else if (ack.target === 'item') {
    if (!targetId || (save.items[targetId as ItemId] ?? 0) <= 0) {
      return { ok: false, code: GAME_ERROR_CODES.TUTORIAL_ACK_INVALID, message: '确认目标不存在' }
    }
  }
  return { ok: true, completed: true }
}

/**
 * **确认通道 → 教学事件**（供 `eventForAction` 取用）。
 *
 * ⚠ 目标缺失时返回 `null`：事件负载里必须有目标，
 *   写一个空 id 进去会让回看与排障看到一条假的记录。
 */
export function ackEventOf(
  save: SaveData,
  moduleId: string,
  targetId: string | null,
  skipped = false,
): TutorialEvent | null {
  const def = TUTORIAL_MODULE_INDEX.get(moduleId as TutorialModuleId)
  if (!def) return null
  // 已完成的模块不再产出事件（`advanceTutorial` 本来也会跳过，但这里早一步更省）
  if (moduleProgressOf(save, def.id).done) return null
  // ⚠ 跳过分支（评审 §14 · B8）：产出**带模块 id** 的跳过事件
  //   ⇒ `advanceTutorial` 据此只完成被跳过的**那一条**教学。
  if (skipped) {
    if (!def.skippable) return null
    return { type: 'tutorial.skipped', moduleId: def.id }
  }
  if (!def.ack) return null
  return ACK_EVENT_BUILDERS[def.ack.event](targetId ?? '')
}

// ─────────────────────────── 动作 → 事件 ───────────────────────────

/** 从动作回执里读一个字段（回执形状按动作不同，用鸭子类型窄化） */
function field(result: unknown, key: string): unknown {
  if (!result || typeof result !== 'object') return undefined
  return (result as Record<string, unknown>)[key]
}

/**
 * **动作 → 教学事件**（动作成功后由分发器调用）。
 *
 * ⚠ 事件由**既有业务动作**产生；唯一的例外是 `tutorial.ack`
 *   —— 纯查看型教学在服务端**没有**对应业务动作，
 *   它的完成凭证只能由这条**确认通道**带上来（细化稿 §10.2 的唯一例外）。
 *
 * @returns 该动作对应的事件；没有对应事件时返回 `null`
 */
export function eventForAction(
  action: GameAction,
  result: unknown,
  save: SaveData,
): TutorialEvent | null {
  switch (action.type) {
    case 'tutorial.ack':
      return ackEventOf(save, action.moduleId, action.targetId ?? null, action.skipped === true)
    case 'gacha.openPack':
      return { type: 'gacha.opened' }
    case 'team.setSlot':
    case 'team.setSlots':
      return { type: 'team.saved' }
    case 'team.savePreset':
      return { type: 'preset.saved' }
    case 'team.setTactics':
      return { type: 'tactics.set' }
    case 'campaign.challenge': {
      if (field(result, 'win') !== true) return null
      const stageId = field(result, 'stageId')
      return { type: 'stage.cleared', stageId: typeof stageId === 'number' ? stageId : (action.stageId ?? 1) }
    }
    case 'idle.tick':
    case 'idle.claimOffline': {
      // ⚠ **两个动作都要产出这个事件**：
      //   界面上唯一的领取入口是「全部领取」⇒ 发的是 `idle.tick`；
      //   `idle.claimOffline` 是离线结算明细那条通道。
      //   ⚠ 历史上只挂了 `idle.claimOffline` ⇒ 玩家点「全部领取」**永远完不成**这条教学
      //   （死路，AGENTS.md 铁律 #22）——配置齐全 ≠ 功能可用。
      const channels = field(result, 'channels')
      const list = Array.isArray(channels) ? channels : []
      return {
        type: 'idle.claimed',
        channels: list
          .map((c) => (c && typeof c === 'object' ? (c as { channel?: unknown }).channel : undefined))
          .filter((c): c is Exclude<typeof c, undefined> => typeof c === 'string') as never,
      }
    }
    case 'dungeon.challenge': {
      if (field(result, 'win') !== true) return null
      const stageId = field(result, 'stageId')
      const id = typeof stageId === 'string' ? stageId : action.stageId
      const stage = DUNGEON_STAGE_INDEX.get(id)
      const kind = stage ? DUNGEON_INDEX.get(stage.variantId)?.kind : undefined
      if (!kind) return null
      return { type: 'dungeon.cleared', stageId: id, kind }
    }
    case 'hero.feedExp':
    case 'hero.feedBooks':
      return { type: 'hero.fed', heroId: action.heroId }
    case 'hero.upgradeStar':
      return { type: 'hero.starred', heroId: action.heroId }
    case 'hero.breakRealm':
      return { type: 'hero.realmBroken', heroId: action.heroId }
    case 'hero.upgradeSkill':
      return { type: 'skill.upgraded', heroId: action.heroId, index: action.index }
    case 'relic.equip': {
      // ⚠ 卸下遗物（`relicId: null`）**不算**装备教学完成
      if (action.relicId === null) return null
      return { type: 'relic.equipped', heroId: action.heroId, slot: action.slot }
    }
    case 'relic.upgrade':
      return { type: 'relic.upgraded', uid: action.uid }
    case 'relic.upgradeBatch':
      return { type: 'relic.upgraded', uid: action.uids[0] ?? '' }
    case 'daily.signIn':
      return { type: 'daily.signed' }
    case 'daily.claimTask':
      return { type: 'task.claimed', taskId: action.taskId }
    case 'arena.settle':
      return { type: 'arena.settled' }
    case 'arena.ladderSaveSquads':
      return { type: 'ladder.squadsSaved' }
    case 'camp.deliver':
      return { type: 'camp.delivered' }
    default:
      return null
  }
}

/** 动作限制策略表（供表现层查询「这个动作能不能被教学锁」） */
export { ACTION_RESTRICTION_POLICY }
export type { TutorialModuleDef }
