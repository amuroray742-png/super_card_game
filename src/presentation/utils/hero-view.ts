/**
 * 英灵属性 / 战力 / 经验的**共用口径**（表现层工具）。
 *
 * ## 为什么要有它
 *
 * 圣殿页的**速览抽屉**与英灵**详情页**都要显示同一名英灵的四维与战力。
 * 两处各写一套 ⇒ 数值会走样（v14 的教训：同一份内容写两遍必然对不上）。
 * 所以把「取属性 / 取战力 / 取经验进度」抽到这里，**两处都引用它**。
 *
 * ⚠ **数值口径全部来自 core**（铁律 #2 / #4）：
 *   - 属性只经 `resolveStats`（core 的唯一入口）；
 *   - 战力只经 `computePower`；
 *   - 经验只经 `expToNext`；
 *   表现层**不自己算**「基础属性 × 成长」，也不自己算战力。
 *
 * ⚠ 本文件在 `presentation/` 层，**允许**碰存档结构（铁律 #1 的零 DOM 约束只管
 *   `src/core/`）；但它**不碰 DOM**。
 */
import { buildHeroRuntime } from '../../core/systems/derive.ts'
import { expToNext, getHeroPassiveMods } from '../../core/systems/growth.ts'
import { getHeroSetMods } from '../../core/systems/relic.ts'
import { computePower, resolveStats } from '../../core/systems/stats.ts'
import type { FinalStats, HeroRuntime, HeroState, SaveData } from '../../core/model/types.ts'

/**
 * 存档 → 单个英灵的运行时对象。
 *
 * ⚠ 直接用 core 的 `buildHeroRuntime`（遗物槽取自存档、槽位号取真实编队槽位），
 *   **不自己拼** `HeroRuntime`（拼错遗物槽就会算出错的属性）。
 */
export function heroRuntime(save: SaveData, heroId: string): HeroRuntime | null {
  return buildHeroRuntime(save, heroId)
}

/**
 * 英灵的最终属性（PVE 路径：含境界 / 遗物 / 星级被动 / 遗物套装；不含羁绊）。
 *
 * ⚠ 上下文固定 `{ mode: 'pve', seed: 0 }` —— 与英灵详情页**逐位一致**，
 *   两处显示的战力必须相等（速览抽屉与详情页同屏对照时不能打架）。
 */
export function heroFinalStats(rt: HeroRuntime): FinalStats {
  return resolveStats(
    rt,
    { mode: 'pve', seed: 0 },
    { passives: getHeroPassiveMods(rt), setMods: getHeroSetMods(rt) },
  )
}

/** 单人战力（横向可比口径，与编队战力同一把尺） */
export function heroPower(rt: HeroRuntime): number {
  return computePower(heroFinalStats(rt))
}

/** 经验进度（`hero.exp` 是英灵自身的升级进度，不是玩家经验池） */
export function heroExpProgress(state: HeroState): { cur: number; need: number; pct: number } {
  const need = expToNext(state.level)
  const pct = need <= 0 ? 0 : Math.min(100, (state.exp / need) * 100)
  return { cur: state.exp, need, pct }
}
