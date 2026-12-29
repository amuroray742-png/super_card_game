/**
 * **稀有度档位基准**（基础六维 + 成长）。
 *
 * ⚠ 这是**唯一一份**档位基准：`heroes/index.ts`（装配）与
 *   `heroes/panels.ts`（个人偏向推导）都从这里读。
 *   两处各写一套 ⇒ 推导出的个人面板会与实际装配对不上（铁律 #4）。
 */
import type { Stats } from '../../model/types.ts'
import type { Tier } from './roster.ts'

export interface TierProfile {
  base: Stats
  growth: { atk: number; def: number; hp: number; spd: number }
}

/** 稀有度档位 → 基础属性与成长 */
export const TIER_PROFILES: Record<Tier, TierProfile> = {
  1: {
    base: { atk: 55, def: 28, hp: 700, spd: 95, crit: 0.05, cdmg: 0.5 },
    growth: { atk: 3.2, def: 1.8, hp: 38, spd: 0.25 },
  },
  2: {
    base: { atk: 68, def: 34, hp: 880, spd: 100, crit: 0.05, cdmg: 0.5 },
    growth: { atk: 3.9, def: 2.2, hp: 46, spd: 0.28 },
  },
  3: {
    base: { atk: 84, def: 42, hp: 1080, spd: 106, crit: 0.06, cdmg: 0.55 },
    growth: { atk: 4.7, def: 2.7, hp: 56, spd: 0.3 },
  },
  4: {
    // 一张 SR 换成同职责的 SSR，全队约强 16%（npm run balance:archetype）
    base: { atk: 124, def: 60, hp: 1580, spd: 112, crit: 0.07, cdmg: 0.6 },
    growth: { atk: 6.8, def: 4, hp: 83, spd: 0.33 },
  },
}
