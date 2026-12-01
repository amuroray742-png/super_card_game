/**
 * **六维属性的数据来源**（暴击 / 暴伤）。
 *
 * 卡面现在展示六维（攻/防/血/速 + 暴击/暴伤）⇒ 必须守住两件事：
 * ① `resolveStats` 确实给出 `crit` / `cdmg`（唯一入口，铁律 #2）；
 * ② 升星预览里的「暴击 +X%」**有数据来源**（4★ 解锁被动「洞隙」）。
 *
 * ⚠ 数值形态：`crit` / `cdmg` 在 `Stats` 里是**小数**（0.07 / 0.6），
 *   展示层负责转百分比（`formatPercent`）—— 见 `format.test.ts`。
 */
import { describe, expect, it } from 'vitest'
import { resolveStats } from '../../src/core/systems/stats.ts'
import { getHeroPassiveMods } from '../../src/core/systems/growth.ts'
import { makeHero } from './helpers.ts'

/** 取某英灵在某等级 / 星级下的最终属性（含星级被动） */
function statsOf(level: number, star: number) {
  const hero = makeHero('xiangyu', { level, star })
  return resolveStats(
    hero,
    { mode: 'pve', seed: 0 },
    { passives: getHeroPassiveMods(hero) },
  )
}

describe('六维属性：暴击 / 暴伤有数据来源', () => {
  it('resolveStats 返回六维，暴击 / 暴伤是小数形态', () => {
    const s = statsOf(60, 6)
    expect(s.crit).toBeGreaterThan(0)
    expect(s.cdmg).toBeGreaterThan(0)
    // 小数（0.x），不是百分数（x）
    expect(s.crit).toBeLessThan(1)
    expect(s.cdmg).toBeLessThan(1)
  })

  it('4★ 解锁被动「洞隙」后暴击上升（升星预览的暴击增量有来源）', () => {
    const three = statsOf(60, 3)
    const four = statsOf(60, 4)
    expect(four.crit).toBeGreaterThan(three.crit)
    // 被动是**乘区百分比**（+4%）⇒ base × (1 + 0.04)
    expect(four.crit).toBeCloseTo(three.crit * 1.04, 6)
  })

  it('同境界内升级不成长暴击 / 暴伤（喂经验预览里恒无暴击行）', () => {
    // ⚠ 必须取**同境界**的两个等级来比：境界乘区（`realm.bonusPct`）
    //   对六项**全部**生效 ⇒ 跨境界时暴击是会跳的（那是另一条预览口径）。
    const low = statsOf(30, 3)
    const high = statsOf(50, 3)
    expect(high.crit).toBeCloseTo(low.crit, 6)
    expect(high.cdmg).toBeCloseTo(low.cdmg, 6)
  })

  it('跨境界时暴击 / 暴伤会跳（境界乘区作用于六项）', () => {
    // 记录既有事实：境界突破的收益包含暴击 / 暴伤，
    // 详情页的「境界突破」目前**没有**属性预览（另立议题，不在本轮范围）。
    const low = statsOf(30, 3)
    const high = statsOf(70, 3)
    expect(high.crit).toBeGreaterThan(low.crit)
    expect(high.cdmg).toBeGreaterThan(low.cdmg)
  })
})
