/**
 * **个人面板偏向**（设计稿 §3）。
 *
 * 两类英灵：
 * 1. **7 张原型卡** ⇒ 装配后 `HeroDef.baseStats` **逐位等于**这里登记的值；
 * 2. **其余 65 张** ⇒ 规则推导（定位强调 + 五行强调 + 确定性抖动）+ 战力守恒。
 *
 * ⚠ 面板在**装配期**就乘进 `baseStats` / `growth` ⇒ `resolveStats` 那层
 *   完全不用知道「个人偏向」这件事（铁律 #2 保持）。
 * ⚠ 竞技模式**不吃**个人偏向（走定位模板归一化）。
 */
import { describe, expect, it } from 'vitest'
import { HEROES, HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { HERO_PANELS, PROTOTYPE_HERO_IDS, derivePanelBias } from '../../src/core/config/heroes/panels.ts'
import { TIER_PROFILES } from '../../src/core/config/heroes/tiers.ts'
import { computePower } from '../../src/core/systems/stats.ts'

/** 7 张原型卡的面板。六张 SSR 按 SSR 与 SR 的差距目标定，见 artifacts/archetype-design.md。 */
const PROTOTYPE_STATS: Record<string, { atk: number; def: number; hp: number; spd: number }> = {
  xiangyu: { atk: 140, def: 60, hp: 1400, spd: 94 },
  libai: { atk: 134, def: 48, hp: 1095, spd: 108 },
  hanxin: { atk: 126, def: 74, hp: 1600, spd: 104 },
  napoleon: { atk: 117, def: 62, hp: 1435, spd: 114 },
  zhugeliang: { atk: 112, def: 55, hp: 1315, spd: 122 },
  jeannedarc: { atk: 109, def: 62, hp: 1725, spd: 102 },
  bisheng: { atk: 76, def: 32, hp: 860, spd: 101 },
}

describe('7 张原型卡：面板逐位固定', () => {
  it('原型卡集合正好是这 7 张', () => {
    expect([...PROTOTYPE_HERO_IDS].sort()).toEqual(Object.keys(PROTOTYPE_STATS).sort())
  })

  for (const [id, expected] of Object.entries(PROTOTYPE_STATS)) {
    it(`${id} 的最终面板 = ${expected.atk}/${expected.def}/${expected.hp}/${expected.spd}`, () => {
      const def = HERO_INDEX.get(id)
      expect(def).toBeDefined()
      expect(def!.baseStats.atk).toBeCloseTo(expected.atk, 6)
      expect(def!.baseStats.def).toBeCloseTo(expected.def, 6)
      expect(def!.baseStats.hp).toBeCloseTo(expected.hp, 6)
      expect(def!.baseStats.spd).toBeCloseTo(expected.spd, 6)
    })
  }
})

describe('全部英灵都有面板，且各不相同', () => {
  it('每名英灵都登记了面板偏向', () => {
    for (const hero of HEROES) {
      expect(HERO_PANELS[hero.id], `${hero.id} 没有面板`).toBeDefined()
      expect(hero.panel, `${hero.id} 装配结果没带面板`).toBeDefined()
    }
  })

  it('面板不是千篇一律（72 名英灵的主三项不全相同）', () => {
    const signatures = new Set(
      HEROES.map((h) => `${h.baseStats.atk}|${h.baseStats.def}|${h.baseStats.hp}|${h.baseStats.spd}`),
    )
    expect(signatures.size).toBeGreaterThan(HEROES.length / 2)
  })

  it('低速 / 高速各有其人（速度区间有展开）', () => {
    const speeds = HEROES.map((h) => h.baseStats.spd)
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeGreaterThan(10)
  })
})

describe('推导面板的守恒与确定性', () => {
  it('推导是**确定性**的（同一个 id 每次装配结果相同）', () => {
    const a = derivePanelBias('caiwenji', '猛将', '木', 3)
    const b = derivePanelBias('caiwenji', '猛将', '木', 3)
    expect(a).toEqual(b)
  })

  it('推导面板的战力与档位基准对齐（守恒在 ±6% 内）', () => {
    for (const hero of HEROES) {
      if (PROTOTYPE_HERO_IDS.includes(hero.id)) continue
      const tier = hero.rarity === 'SSR' ? 4 : hero.rarity === 'SR' ? 3 : hero.rarity === 'R' ? 2 : 1
      const base = TIER_PROFILES[tier].base
      const basePower = computePower(base)
      const heroPower = computePower({
        atk: hero.baseStats.atk,
        def: hero.baseStats.def,
        hp: hero.baseStats.hp,
        spd: hero.baseStats.spd,
        crit: hero.baseStats.crit,
        cdmg: hero.baseStats.cdmg,
      })
      const gap = Math.abs(heroPower - basePower) / basePower
      expect(gap, `${hero.id} 战力偏离档位基准 ${(gap * 100).toFixed(1)}%`).toBeLessThan(0.06)
    }
  })

  it('偏移幅度有界（攻/防/生命 ≤15%、速度 ≤12%）', () => {
    // ⚠ 只管**推导**出来的面板：7 张原型卡走的是设计稿的**绝对试算值**，
    //   允许偏离档位基准（§3 的原型对比刻意不是同一套模板）。
    //
    // ⚠ 推导面板的原始偏移上限是 ±10%，但还要叠加**战力守恒校正**
    //   （主三项统一补差）⇒ 最终偏移可以略超 10%，这里守 15% 的硬边界。
    for (const hero of HEROES) {
      if (PROTOTYPE_HERO_IDS.includes(hero.id)) continue
      const panel = hero.panel!
      for (const key of ['atk', 'def', 'hp'] as const) {
        const ratio = panel.base[key] ?? 1
        expect(Math.abs(ratio - 1), `${hero.id} 的 ${key} 偏移 ${ratio}`).toBeLessThanOrEqual(0.1501)
      }
      expect(Math.abs((panel.base.spd ?? 1) - 1), `${hero.id} 的速度偏移`).toBeLessThanOrEqual(0.1201)
    }
  })
})

describe('面板在装配期一次性烘焙', () => {
  it('`HeroDef.baseStats` 就是最终面板（不是档位基准）', () => {
    const xiangyu = HERO_INDEX.get('xiangyu')!
    const tier4 = TIER_PROFILES[4].base
    // 原型卡的面板与档位基准**不同** ⇒ 证明基准已被个人偏向覆盖
    expect(xiangyu.baseStats.atk).not.toBe(tier4.atk)
  })

  it('成长同样带上个人偏向', () => {
    const xiangyu = HERO_INDEX.get('xiangyu')!
    const tier4 = TIER_PROFILES[4].growth
    expect(xiangyu.growth.atk).not.toBe(tier4.atk)
    // 成长仍为正数
    for (const hero of HEROES) {
      expect(hero.growth.atk).toBeGreaterThan(0)
      expect(hero.growth.def).toBeGreaterThan(0)
      expect(hero.growth.hp).toBeGreaterThan(0)
      expect(hero.growth.spd).toBeGreaterThan(0)
    }
  })
})
