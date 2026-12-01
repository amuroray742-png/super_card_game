/**
 * **个人面板偏向**（设计稿 §3）。
 *
 * 目标：让 72 名英灵面板各不相同，同时**总战力守恒**，
 * 并满足「低稀有度角色仍可拥有高于部分 SSR 的速度或独特机制」。
 *
 * ⚠ 数据驱动（铁律 #3）：新增英灵只加名册条目，这里的规则自动覆盖；
 *   **不在业务代码里就地写数字**（铁律 #5）：所有幅度常量都写在本文件。
 *
 * ## 两类英灵
 *
 * 1. **7 张原型卡**（设计稿 §3 给出了试算值）⇒ 用**显式倍率**，
 *    装配后 `HeroDef.baseStats` **逐位等于**试算值。
 * 2. **其余 65 张** ⇒ 按下面的**规则推导**：定位强调 + 五行强调 + 确定性抖动，
 *    并做**战力守恒校正**（主三项按 POWER 权重加权后与档位基准一致）。
 */
import type { Element, HeroPanelBias, Role, Stats } from '../../model/types.ts'
import { POWER } from '../economy.ts'
import { computePower } from '../../systems/stats.ts'
import { ROSTER, type Tier } from './roster.ts'
import { TIER_PROFILES } from './tiers.ts'

/**
 * **7 张原型卡的绝对试算值**（设计稿 §3 / §4）。
 *
 * ⚠ 项羽「高攻、高生命，中低速」，李白「高速、高暴击，中攻、低防」——
 *   两组值**刻意不同**：这是「同级面板试算」的原型对比，不是同一套模板。
 *
 * ⚠ 项羽 / 李白用的是设计稿 §3 给出的**原始试算值**（逐位照抄，可被测试锁住）；
 *   其余 5 张原型卡设计稿只给了**文字面板倾向**（§4），此处按倾向定档，
 *   数值口径与 §3 同阶（攻击 86~117 / 防御 32~64 / 生命 860~1420 / 速度 101~122）。
 */
const PROTOTYPE_PANELS: Record<string, { base: Stats; critFlat: number; cdmgFlat: number }> = {
  // 设计稿 §3 原始试算值
  xiangyu: {
    base: { atk: 115, def: 50, hp: 1150, spd: 94, crit: 0.07, cdmg: 0.6 },
    critFlat: 0,
    cdmgFlat: 0,
  },
  libai: {
    base: { atk: 100, def: 40, hp: 900, spd: 108, crit: 0.12, cdmg: 0.6 },
    critFlat: 0.05,
    cdmgFlat: 0,
  },
  // 设计稿 §4 面板倾向 → 定档
  // 韩信 · SSR 金系统帅 —— 高防、高生命，中速
  hanxin: {
    base: { atk: 92, def: 64, hp: 1380, spd: 104, crit: 0.07, cdmg: 0.6 },
    critFlat: 0,
    cdmgFlat: 0,
  },
  // 拿破仑 · SSR 火系统帅 —— 偏速度与生存，调速到主力之前
  napoleon: {
    base: { atk: 96, def: 52, hp: 1180, spd: 114, crit: 0.07, cdmg: 0.6 },
    critFlat: 0,
    cdmgFlat: 0,
  },
  // 诸葛亮 · SSR 水系谋士 —— 高速、中等生存，个人直伤较低
  zhugeliang: {
    base: { atk: 92, def: 46, hp: 1080, spd: 122, crit: 0.11, cdmg: 0.6 },
    critFlat: 0.04,
    cdmgFlat: 0,
  },
  // 圣女贞德 · SSR 火系医者 —— 高生命、中防，速度可调
  jeannedarc: {
    base: { atk: 90, def: 52, hp: 1420, spd: 102, crit: 0.07, cdmg: 0.6 },
    critFlat: 0,
    cdmgFlat: 0,
  },
  // 毕昇 · R 木系器者 —— 攻击成长较好，中速、低暴击
  bisheng: {
    base: { atk: 76, def: 32, hp: 860, spd: 101, crit: 0.04, cdmg: 0.5 },
    critFlat: -0.01,
    cdmgFlat: 0,
  },
}

// ─────────────────────────── 规则参数 ───────────────────────────

/** 主三项（攻/防/生命）的最大相对偏移（±10%）。 */
const MAIN_SPREAD = 0.1
/** 速度的相对偏移上限（±12%）。 */
const SPD_SPREAD = 0.12
/** 暴击率相对偏移区间。 */
const CRIT_MIN = -0.02
const CRIT_MAX = 0.05
/** 暴击伤害相对偏移区间。 */
const CDMG_MIN = -0.05
const CDMG_MAX = 0.05

/** 定位强调（主三项 + 速度 + 暴击）。 */
const ROLE_EMPHASIS: Record<Role, { atk: number; def: number; hp: number; spd: number; crit: number }> = {
  猛将: { atk: 1.0, def: 0, hp: 0, spd: 0, crit: 0 },
  统帅: { atk: 0, def: 1.0, hp: 0, spd: 0, crit: 0 },
  谋士: { atk: 0, def: 0, hp: 0, spd: 1.0, crit: 0.8 },
  医者: { atk: 0, def: 0, hp: 1.0, spd: 0, crit: 0 },
  器者: { atk: 0.6, def: 0, hp: 0, spd: 0, crit: 0 },
}

/** 五行强调（主三项 + 速度 + 暴击）。 */
const ELEMENT_EMPHASIS: Record<Element, { atk: number; def: number; hp: number; spd: number; crit: number }> = {
  金: { atk: 0.8, def: 0, hp: 0, spd: 0, crit: 0.6 },
  木: { atk: 0, def: 0, hp: 0.9, spd: 0, crit: 0 },
  水: { atk: 0, def: 0, hp: 0, spd: 0.8, crit: 0.4 },
  火: { atk: 0.7, def: 0, hp: 0, spd: 0, crit: 0.3 },
  土: { atk: 0, def: 0.8, hp: 0.4, spd: 0, crit: 0 },
}

// ─────────────────────────── 确定性抖动 ───────────────────────────

/**
 * 由英灵 id 派生的确定性哈希（0..1）。
 *
 * ⚠ 必须**确定性**：同一个 id 每次装配都得到同一个值，
 *   否则「面板」会随进程变化（存档与展示对不上）。
 *   绝不能用 `Math.random()`（core 铁律 #1）。
 */
function hashUnit(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return (h >>> 8) / 0x01000000
}

/** 把 [0,1] 映射到 [lo, hi]。 */
function spread(hash: number, lo: number, hi: number): number {
  return lo + (hi - lo) * hash
}

// ─────────────────────────── 档位基准（与 heroes/index.ts 同源） ───────────────────────────

/** 全部档位（推导时遍历用）。 */
const ALL_TIERS: readonly Tier[] = [1, 2, 3, 4]

/**
 * 档位基准 / 成长基准的**只读视图**。
 *
 * ⚠ 基准本体在 `heroes/tiers.ts`（**唯一一份**）——
 *   这里只做别名导出，避免「推导基准」与「装配基准」各写一套（铁律 #4）。
 */
export const TIER_BASE_STATS: Record<Tier, Stats> = Object.fromEntries(
  ALL_TIERS.map((t) => [t, TIER_PROFILES[t].base]),
) as Record<Tier, Stats>

/** 档位成长基准的只读视图。 */
export const TIER_GROWTH: Record<Tier, { atk: number; def: number; hp: number; spd: number }> =
  Object.fromEntries(
    ALL_TIERS.map((t) => [t, TIER_PROFILES[t].growth]),
  ) as Record<Tier, { atk: number; def: number; hp: number; spd: number }>

// ─────────────────────────── 推导 ───────────────────────────

interface Emphasis {
  atk: number
  def: number
  hp: number
  spd: number
  crit: number
}

function emphasisOf(role: Role, element: Element): Emphasis {
  const r = ROLE_EMPHASIS[role]
  const e = ELEMENT_EMPHASIS[element]
  return {
    atk: r.atk + e.atk,
    def: r.def + e.def,
    hp: r.hp + e.hp,
    spd: r.spd + e.spd,
    crit: r.crit + e.crit,
  }
}

/**
 * 推导一名英灵的**面板偏向**。
 *
 * ## 步骤
 *
 * 1. 定位强调 + 五行强调 → 每项的强调权重；
 * 2. 主三项按 `MAIN_SPREAD` 做相对偏移（强调越强的偏移越大，次强调的回收）；
 * 3. 速度按 `SPD_SPREAD` 在 ±12% 内取值（定位/五行 + 抖动）；
 * 4. 暴击率 / 暴击伤害在各自区间内按抖动取值；
 * 5. **战力守恒校正**：主三项的加权战力（POWER 权重）与档位基准对齐
 *    ——用一个对三项**统一**的偏移量补差，因此强调的**排序**不变。
 */
export function derivePanelBias(
  id: string,
  role: Role,
  element: Element,
  tier: Tier,
): HeroPanelBias {
  const base = TIER_BASE_STATS[tier]
  const em = emphasisOf(role, element)
  const hash = hashUnit(id)

  // ── 主三项：强调权重 → 相对偏移 ──
  const mainKeys = ['atk', 'def', 'hp'] as const
  const weights = mainKeys.map((k) => em[k])
  const mean = weights.reduce((a, b) => a + b, 0) / weights.length
  const deviations = weights.map((w) => w - mean)
  const maxAbs = Math.max(...deviations.map(Math.abs))
  const norm = maxAbs > 1e-9 ? deviations.map((d) => d / maxAbs) : deviations.map(() => 0)
  const deltas = norm.map((n) => MAIN_SPREAD * n)

  // ── 速度 ──
  const spdEmphasis = em.spd
  const spdJitter = spread(hash, -1, 1)
  const spdFactor = clamp(
    1 + SPD_SPREAD * clamp(spdEmphasis, -1, 1) * 0.6 + spdJitter * SPD_SPREAD * 0.4,
    1 - SPD_SPREAD,
    1 + SPD_SPREAD,
  )

  // ── 暴击率 / 暴击伤害 ──
  const critJitter = spread(hashUnit(id + ':crit'), 0, 1)
  const cdmgJitter = spread(hashUnit(id + ':cdmg'), 0, 1)
  const critFlat =
    CRIT_MIN + (CRIT_MAX - CRIT_MIN) * clamp(critJitter * 0.6 + clamp(em.crit, 0, 1) * 0.4, 0, 1)
  const cdmgFlat =
    CDMG_MIN + (CDMG_MAX - CDMG_MIN) * cdmgJitter

  // ── 战力守恒校正 ──
  const biased: Stats = {
    atk: base.atk * (1 + deltas[0]),
    def: base.def * (1 + deltas[1]),
    hp: base.hp * (1 + deltas[2]),
    spd: base.spd * spdFactor,
    crit: base.crit + critFlat,
    cdmg: base.cdmg + cdmgFlat,
  }
  const targetPower = computePower(base)
  const actualPower = computePower(biased)
  // 战力 = 主三项加权 × 暴击乘区 × 速度乘区；后两者已定 ⇒ 主三项要补到 targetMain
  const targetMain = targetPower / (critZone(biased) * spdZone(biased))
  const baseMain = mainPower(base)
  const deltaMain = mainPowerDelta(base, deltas)
  const shift = (targetMain - baseMain - deltaMain) / baseMain
  const finalDeltas = deltas.map((d) => d + shift)

  return {
    base: {
      atk: 1 + finalDeltas[0],
      def: 1 + finalDeltas[1],
      hp: 1 + finalDeltas[2],
      spd: spdFactor,
    },
    // 成长沿用同一套强调 ⇒ 个人偏向在等级推进中保持一致
    growth: {
      atk: 1 + finalDeltas[0],
      def: 1 + finalDeltas[1],
      hp: 1 + finalDeltas[2],
      spd: spdFactor,
    },
    critFlat,
    cdmgFlat,
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/** 暴击乘区（与 `computePower` 同口径）。 */
function critZone(stats: Stats): number {
  return 1 + stats.crit * stats.cdmg
}

/** 速度乘区（与 `computePower` 同口径）。 */
function spdZone(stats: Stats): number {
  return 1 + Math.min(stats.spd, POWER.SPD_CAP) * POWER.SPD_COEFF
}

/** 主三项加权战力。 */
function mainPower(stats: Stats): number {
  return stats.atk * POWER.ATK_WEIGHT + stats.def * POWER.DEF_WEIGHT + stats.hp * POWER.HP_WEIGHT
}

/** 主三项按相对偏移后的加权战力增量。 */
function mainPowerDelta(base: Stats, deltas: number[]): number {
  return (
    base.atk * POWER.ATK_WEIGHT * deltas[0] +
    base.def * POWER.DEF_WEIGHT * deltas[1] +
    base.hp * POWER.HP_WEIGHT * deltas[2]
  )
}

// ─────────────────────────── 装配 ───────────────────────────

/**
 * **全部英灵的面板偏向表**（id → 偏向）。
 *
 * - 7 张原型卡：显式试算值 → 装配后 `baseStats` **逐位等于**试算值；
 * - 其余英灵：规则推导 + 战力守恒。
 */
export const HERO_PANELS: Record<string, HeroPanelBias> = buildHeroPanels()

function buildHeroPanels(): Record<string, HeroPanelBias> {
  const out: Record<string, HeroPanelBias> = {}
  for (const entry of ROSTER) {
    const prototype = PROTOTYPE_PANELS[entry.id]
    if (prototype) {
      const base = TIER_BASE_STATS[entry.tier]
      out[entry.id] = {
        base: {
          atk: prototype.base.atk / base.atk,
          def: prototype.base.def / base.def,
          hp: prototype.base.hp / base.hp,
          spd: prototype.base.spd / base.spd,
        },
        growth: {
          atk: prototype.base.atk / base.atk,
          def: prototype.base.def / base.def,
          hp: prototype.base.hp / base.hp,
          spd: prototype.base.spd / base.spd,
        },
        critFlat: prototype.critFlat,
        cdmgFlat: prototype.cdmgFlat,
      }
      continue
    }
    out[entry.id] = derivePanelBias(entry.id, entry.role, entry.element, entry.tier)
  }
  return out
}

/** 取英灵的面板偏向（没有则 undefined）。 */
export function getHeroPanel(heroId: string): HeroPanelBias | undefined {
  return HERO_PANELS[heroId]
}

/** 原型卡 id 集合（界面用来标「原型卡」）。 */
export const PROTOTYPE_HERO_IDS: readonly string[] = Object.keys(PROTOTYPE_PANELS)
