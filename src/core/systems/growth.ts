/**
 * 养成系统（§5.4）：等级、星级、技能。
 *
 * 全部走独立乘区：
 * - 等级 / 星级 → 基础属性
 * - 星级被动   → skill 乘区
 * - 境界       → realm 乘区
 */
import type { Element, HeroRuntime, HeroState, StatMod } from '../model/types.ts'
import type { ItemId } from '../config/items.ts'
import { LEVEL, REALMS, SKILL, STAR } from '../config/economy.ts'
import { ITEM_BY_ELEMENT } from '../config/items.ts'
import { getRealm, nextRealm } from './stats.ts'

// ─────────────────────────── 等级 ───────────────────────────

/**
 * 升到下一级所需经验。
 *
 * 指数项用**全局等级**（L-1），境界通过 realm.expScale 做乘数。
 *
 * ⚠ 原实现用境界内局部等级做指数（localIndex = L - realm.minLevel），
 * 导致境界切换那一级的经验需求断崖式下跌：
 *   expToNext(60) = 60 × 1.115^59 × 1     = 36,929
 *   expToNext(61) = 60 × 1.115^0  × 8     =    480   ← 骤降 77 倍
 * 后果是玩家一进新境界就能瞬间连升数级，境界门槛形同虚设。
 * 改为全局指数后，境界切换是 expScale 带来的**向上**台阶（真正的门槛）。
 */
export function expToNext(level: number): number {
  const realm = getRealm(level)
  return Math.floor(LEVEL.EXP_BASE * Math.pow(LEVEL.EXP_GROWTH, level - 1) * realm.expScale)
}

/** 当前等级累计消耗经验 */
export function totalExpToReach(level: number): number {
  let sum = 0
  for (let l = 1; l < level; l++) sum += expToNext(l)
  return sum
}

export interface LevelUpResult {
  levelsGained: number
  expConsumed: number
  expRemaining: number
  blockedByRealm: boolean
}

/**
 * 消耗经验提升等级。
 *
 * 境界门槛：达到本境界上限（凡阶 Lv60 / 名阶 Lv120 / 圣阶 Lv180）时停下，
 * 需玩家先完成**境界突破**（消耗**银两**）才能继续（§5.4）。
 * 停在门槛上时，已投入但没用完的经验保留在 `hero.exp`，突破后立刻兑现。
 */
export function applyExp(hero: HeroState, expGain: number): LevelUpResult {
  let exp = hero.exp + Math.max(0, Math.floor(expGain))
  let consumed = 0
  let levels = 0
  let blocked = false

  const next = nextRealm(hero.level)
  const hardCap = next ? next.minLevel - 1 : LEVEL.MAX

  while (hero.level < hardCap && hero.level < LEVEL.MAX) {
    const need = expToNext(hero.level)
    if (exp < need) break
    exp -= need
    consumed += need
    hero.level++
    levels++
  }

  // 撞到境界门槛
  if (hero.level === hardCap && next && exp >= expToNext(hero.level)) {
    blocked = true
  }
  if (hero.level >= LEVEL.MAX) blocked = false

  hero.exp = exp
  return { levelsGained: levels, expConsumed: consumed, expRemaining: exp, blockedByRealm: blocked }
}

/**
 * 喂经验书的**预览**（纯计算，不改存档）。
 *
 * ⚠ 界面用它显示「喂 N 本会升几级 / 会不会被境界门槛卡住」——
 *   表现层不得自己算（铁律 #4：口径只有一份）。
 *
 * @param bookExp 单本经验书的经验值
 * @param count   想喂的本数
 */
export function previewFeed(hero: HeroState, bookExp: number, count: number): FeedBooksResult {
  const want = Math.max(0, Math.floor(count))
  if (want <= 0 || hero.level >= LEVEL.MAX) {
    return { applied: 0, booksUsed: 0, expRemaining: hero.exp, levelsGained: 0, blockedByRealm: false }
  }
  const clone: HeroState = { ...hero, skillLevels: [...hero.skillLevels] }
  const res = applyExp(clone, bookExp * want)
  return {
    applied: want * bookExp,
    booksUsed: want,
    expRemaining: res.expRemaining,
    levelsGained: res.levelsGained,
    blockedByRealm: res.blockedByRealm,
  }
}

/** 喂经验书的结果 */
export interface FeedBooksResult {
  /**
   * **本次投入**的经验（= `booksUsed × 单本面值`）。
   *
   * ⚠ **实施修正（资源/背包版本 v10）**：原先写成 `expConsumed + expRemaining`，
   *   而 `expRemaining` 是英灵**全部**存量经验 —— 于是每次喂书都把存量重报一遍
   *   （喂 10 次虚报 10 倍），界面上「投入 6232 经验」而玩家只喂了 1000。
   *   「本次投入」只能是这次喂进去的那部分；存量另走 `expRemaining`。
   */
  applied: number
  /** 实际消耗的书本数 */
  booksUsed: number
  /** 喂完之后英灵身上**存着**的经验（卡在境界门槛上时不为 0） */
  expRemaining: number
  levelsGained: number
  blockedByRealm: boolean
}

/**
 * 执行喂经验书（**只改英灵状态，不动资源**）。
 *
 * ⚠ 资源扣减由动作层（`core/systems/actions.ts`）负责——
 *   与 `applySkillUp` / `applyStarUp` 一致，避免两处各写一套扣费规则。
 */
export function applyFeedBooks(hero: HeroState, bookExp: number, count: number): FeedBooksResult {
  const preview = previewFeed(hero, bookExp, count)
  if (preview.booksUsed <= 0) return preview
  const res = applyExp(hero, bookExp * preview.booksUsed)
  return {
    applied: preview.booksUsed * bookExp,
    booksUsed: preview.booksUsed,
    expRemaining: res.expRemaining,
    levelsGained: res.levelsGained,
    blockedByRealm: res.blockedByRealm,
  }
}

/** 境界突破：消耗材料提升境界上限 */
export interface RealmBreakCost {
  /** 突破消耗的**银两**数量 */
  silver: number
  /** 突破后进入的境界 id */
  realmId: string
  /** 突破后达到的等级（即新境界的第 1 级） */
  targetLevel: number
}

/**
 * 下一个境界的突破消耗；已在最高境界返回 null。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：消耗品从「英灵印记」改为**银两**
 *   （设计稿 §2「建议 Lv60、120、180 的境界突破改扣银两，
 *   维持低星英灵通往满级的路线」）。印记已随钱包收敛而退役。
 */
export function realmBreakCost(level: number): RealmBreakCost | null {
  const next = nextRealm(level)
  if (!next || !next.breakCost) return null
  return { silver: next.breakCost.silver, realmId: next.id, targetLevel: next.minLevel }
}

/**
 * 是否卡在境界门槛（已到本境界上限，需要突破才能继续升级）。
 *
 * 境界门槛是 `applyExp` 的硬上限（`next.minLevel - 1`），所以英灵会在
 * 凡阶末（Lv60）/ 名阶末（Lv120）/ 圣阶末（Lv180）停下，等待突破。
 */
export function atRealmGate(level: number): boolean {
  const next = nextRealm(level)
  if (!next) return false
  return level >= next.minLevel - 1
}

/** 银两是否足够突破（且确实卡在门槛上） */
export function canBreakRealm(level: number, silver: number): boolean {
  const cost = realmBreakCost(level)
  if (!cost) return false
  if (!atRealmGate(level)) return false
  return silver >= cost.silver
}

/**
 * 执行境界突破：等级跨入下一境界（第 1 级）。
 *
 * 与 `applySkillUp` / `applyStarUp` 一致，**只改英灵状态、不动资源**——
 * 资源由表现层的 store 扣，避免两处各写一套扣费规则。
 *
 * 突破时英灵身上已投入但未升级的经验**不丢失**，会保留在 `hero.exp`，
 * 下一次喂经验（或 store 主动触发结算）时立刻兑现成等级。
 */
export function applyRealmBreak(hero: HeroState): boolean {
  if (!atRealmGate(hero.level)) return false
  const next = nextRealm(hero.level)
  if (!next) return false
  hero.level = next.minLevel
  return true
}

/** 境界是否已解锁（起始境界恒为已解锁，其余境界需等级跨入） */
export function realmUnlocked(level: number): boolean {
  const realm = getRealm(level)
  if (realm.breakCost === null) return true
  return level >= realm.minLevel
}

// ─────────────────────────── 星级 ───────────────────────────

export interface StarUpCost {
  /**
   * 升星所需的**同名碎片**数量。
   *
   * ⚠ **实施修正（资源/背包版本 v10）**：印记需求已取消——
   *   设计稿 §2「升星只扣同名碎片」。重复抽卡**不**直接提升星级数值（合规 §2.1），
   *   重复卡统一转化为同名碎片，碎片再兑换星级。
   */
  shards: number
}

/**
 * 升星消耗。同名碎片来自卡池重复转化。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：只扣同名碎片（不再扣印记）。
 */
export function starUpCost(currentStar: number): StarUpCost | null {
  if (currentStar >= STAR.MAX) return null
  return { shards: STAR.SHARDS_PER_STAR }
}

export function canStarUp(hero: HeroState, shards: number): boolean {
  const cost = starUpCost(hero.star)
  if (!cost) return false
  return shards >= cost.shards
}

export function applyStarUp(hero: HeroState): boolean {
  if (hero.star >= STAR.MAX) return false
  hero.star++
  return true
}

// ─────────────────────────── 被动 ───────────────────────────

/**
 * 已解锁的星级被动修正（skill 乘区）。
 * 竞技模式下由 resolveStats 按 passiveScale 打折。
 */
export function getHeroPassiveMods(hero: HeroRuntime): StatMod[] {
  const mods: StatMod[] = []
  for (const passive of hero.def.passives) {
    if (hero.state.star < passive.unlockStar) continue
    mods.push(...passive.mods)
  }
  return mods
}

// ─────────────────────────── 技能 ───────────────────────────

export interface SkillUpCost {
  /**
   * 消耗的**五行技能材料**数量。
   *
   * ⚠ **实施修正（资源/背包版本 v10）**：术式结晶（单一通用材料）已退役，
   *   改为按英灵五行匹配的材料（金→金系技能材料 …）。
   *   材料 id 见 `core/config/items.ts` 的 `ITEM_BY_ELEMENT`（唯一口径）。
   */
  material: number
  /** 材料道具 id（写入 / 扣费都用它，禁止各写一份） */
  materialId: ItemId
  silver: number
}

/**
 * 升到**目标等级** `targetLevel` 的那一次升级所需的**五行技能材料**数量。
 *
 * ⚠ **实施修正（技能材料阀门）**：**标准段**（`targetLevel ≤ OVER_SEGMENT_START`）
 *   恒定 `MATERIAL_PER_LEVEL`；**淬炼段**按 `COST_GROWTH` 指数递增：
 *   `round(MATERIAL_PER_LEVEL × COST_GROWTH^(targetLevel - OVER_SEGMENT_START))`。
 *
 *   ⚠ 这是**唯一**的材料单价口径：`skillUpCost`（单次升级）、`skillMaterialCostBetween`
 *   （一段区间）、`tools/balance/*` 的需求模型全部走它（铁律 #4）。
 */
export function skillMaterialPrice(targetLevel: number): number {
  if (targetLevel <= SKILL.OVER_SEGMENT_START) return SKILL.MATERIAL_PER_LEVEL
  const overSteps = targetLevel - SKILL.OVER_SEGMENT_START
  return Math.max(1, Math.round(SKILL.MATERIAL_PER_LEVEL * Math.pow(SKILL.COST_GROWTH, overSteps)))
}

/**
 * 把技能从 `fromLevel` 升到 `toLevel` 的**材料总花费**（按逐级真实价格累加）。
 *
 * ⚠ **实施修正（技能材料阀门）**：淬炼段的单价是**逐级递增**的，
 *   所以总花费**不能**用「级数 × 常数」算（那是旧口径，会把需求算低几十倍）。
 *
 * @param fromLevel 起始技能等级（含）
 * @param toLevel   目标技能等级（不含）
 */
export function skillMaterialCostBetween(fromLevel: number, toLevel: number): number {
  let total = 0
  const from = Math.max(SKILL.MIN_LEVEL, Math.floor(fromLevel))
  const to = Math.min(SKILL.MAX_LEVEL, Math.floor(toLevel))
  for (let lv = from; lv < to; lv++) total += skillMaterialPrice(lv + 1)
  return total
}

/**
 * 技能升级消耗。
 *
 * ⚠ **实施修正（技能材料阀门 · 设计稿 `artifacts/skill-material-valve-design.md` §4.2）**：
 *   **标准段**（升到 Lv ≤ `SKILL.OVER_SEGMENT_START`）单价**恒定**（`MATERIAL_PER_LEVEL`），
 *   **淬炼段**（升到 Lv > `OVER_SEGMENT_START`）按 `SKILL.COST_GROWTH` **逐级指数递增**。
 *
 *   ⚠ 标准段刻意不动：早期经济逐位不变（玩家前几章的养成节奏不受影响）。
 *   淬炼段的价格在 Lv21 处与标准段**连续**（不跳价）。
 *
 *   单英灵 Lv1 → Lv50 合计 **6,230** 个材料（标准段 228 + 淬炼段 6,002）。
 *
 * @param currentLevel 当前技能等级
 * @param element     英灵**五行**——决定用哪种材料
 */
export function skillUpCost(currentLevel: number, element: Element): SkillUpCost | null {
  if (currentLevel >= SKILL.MAX_LEVEL) return null
  return {
    material: skillMaterialPrice(currentLevel + 1),
    materialId: ITEM_BY_ELEMENT[element],
    silver: SKILL.SILVER_PER_LEVEL,
  }
}

/**
 * 技能等级上限（**单调**，无境界回落）。
 *
 * ⚠ **实施修正（技能材料阀门 · 设计稿 §4.2）**：原公式是
 *   `min(20, 等级 - 境界起点 + 1 + 10)`，它有两个致命后果：
 *   1. **Lv10 就封顶 20 级**（凡阶内 `等级 + 10` 到 20 封顶）——
 *      主线 310 关、等级 Lv1~240，技能维度只覆盖 **4%**；
 *   2. **每进新境界上限回落到 11**（境界是 60 级一档），而境界突破**只改等级、
 *      不改技能等级**（`applyRealmBreak`）⇒ Lv61~70 / Lv121~130 / Lv181~190
 *      三段**纯冻结**（上限 11 < 已有 20 ⇒ `applySkillUp` 直接拒绝）。
 *
 *   新公式分两段，**Lv1~43 与旧公式逐位一致**（R6：早期手感零变化）：
 *   - `Lv ≤ CAP_OPEN_LEVEL`：`min(BASE_MAX_LEVEL, 等级 + CAP_BASE_OFFSET)`
 *   - `Lv > CAP_OPEN_LEVEL`：`min(MAX_LEVEL, BASE_MAX_LEVEL + floor((等级 - CAP_OPEN_LEVEL) / CAP_STEP))`
 *
 *   ⇒ 淬炼段从 Lv44 起打开，三段冻结期彻底消失，技能轨道覆盖到 Lv160。
 */
export function skillLevelCap(level: number): number {
  if (level <= SKILL.CAP_OPEN_LEVEL) {
    return Math.min(SKILL.BASE_MAX_LEVEL, level + SKILL.CAP_BASE_OFFSET)
  }
  const opened = Math.floor((level - SKILL.CAP_OPEN_LEVEL) / SKILL.CAP_STEP)
  return Math.min(SKILL.MAX_LEVEL, SKILL.BASE_MAX_LEVEL + opened)
}

export function applySkillUp(hero: HeroState, index: number): boolean {
  if (index < 0 || index >= hero.skillLevels.length) return false
  const cap = skillLevelCap(hero.level)
  if (hero.skillLevels[index] >= cap) return false
  hero.skillLevels[index]++
  return true
}

/**
 * 技能等级带来的效果强度（PVE 全额）。
 *
 * ⚠ **实施修正（技能材料阀门）**：**两段收益**——
 *   标准段（Lv ≤ `OVER_SEGMENT_START`）每级 +`PCT_PER_LEVEL`（2%），
 *   淬炼段每级 +`PCT_PER_LEVEL_OVER`（0.5%，递减）。
 *
 *   ⇒ Lv20 = ×1.38（与改动前一致）、Lv50 = ×1.53（+10.9%）。
 *   递减的意义：淬炼段是**回收阀门**而不是新的战力来源
 *   （与遗物淬炼段 `RELIC.PCT_PER_LEVEL_OVER` 同一量级）。
 *
 * ⚠ **战斗侧必须走这个函数**（`battle.ts` 的 `effectiveRatio`），
 *   禁止在别处再写一套「等级 → 加成」映射（铁律 #4：口径只有一份）。
 */
export function skillEffectPct(level: number): number {
  const lv = Math.max(SKILL.MIN_LEVEL, Math.min(SKILL.MAX_LEVEL, level))
  const base = Math.min(lv, SKILL.OVER_SEGMENT_START)
  let pct = (base - 1) * SKILL.PCT_PER_LEVEL
  if (lv > SKILL.OVER_SEGMENT_START) {
    pct += (lv - SKILL.OVER_SEGMENT_START) * SKILL.PCT_PER_LEVEL_OVER
  }
  return pct
}

// ─────────────────────────── 初始化 ───────────────────────────

export function createHeroState(id: string, now: number): HeroState {
  return {
    id,
    level: LEVEL.MIN,
    exp: 0,
    star: STAR.MIN,
    skillLevels: [1, 1, 1],
    shards: 0,
    coreAwakened: false,
    obtainedAt: now,
  }
}

export { REALMS }
