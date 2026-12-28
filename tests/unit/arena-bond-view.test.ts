/**
 * 竞技羁绊的显示：写出来的加成必须等于对局里实际拿到的加成。
 */
import { describe, expect, it } from 'vitest'
import { BONDS } from '../../src/core/config/bonds.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { arenaContext } from '../../src/core/systems/arena.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { resolveStats } from '../../src/core/systems/stats.ts'
import { computeBondState } from '../../src/core/systems/team.ts'
import type { HeroRuntime, StatKey } from '../../src/core/model/types.ts'
import { statName } from '../../src/presentation/utils/relic-stat.ts'
import { arenaBondEffects, arenaBondProgressList } from '../../src/presentation/utils/team-view.ts'

const hero = (id: string, slot = 0): HeroRuntime => ({
  def: HEROES.find((h) => h.id === id)!,
  state: createHeroState(id, 0),
  relics: [],
  slot,
})
const view = (ids: string[]) => arenaBondProgressList(computeBondState(ids.map(hero), 'arena'))

describe('竞技羁绊显示', () => {
  it('每条羁绊写的加成与竞技属性结算逐项一致，没写的属性确实不变', () => {
    const base = resolveStats(hero('xiangyu'), arenaContext(1))
    for (const bond of BONDS) {
      const mods = bond.effects.flatMap((e) => e.mods)
      const boosted = resolveStats(hero('xiangyu'), { ...arenaContext(1), teamMods: { bond: mods } })
      const shown = arenaBondEffects(bond)
      for (const key of ['atk', 'def', 'hp', 'spd', 'crit', 'cdmg'] as StatKey[]) {
        const line = shown.find((text) => text.includes(statName(key)))
        const ratio = !line ? 1 : line.includes('×') ? +line.split('×')[1] : 1 + parseFloat(line.split('+')[1]) / 100
        expect(boosted[key] / base[key], `${bond.name} · ${statName(key)}`).toBeCloseTo(ratio, 6)
      }
    }
  })

  it('不列战斗没有读取的效果，只有这类效果的羁绊整条略去', () => {
    const list = view([])
    expect(list.map((b) => b.name)).not.toContain('奇械百工')
    expect(list).toHaveLength(BONDS.length - 1)
    const text = list.flatMap((b) => [b.desc, ...b.effects]).join('|')
    expect(text).not.toMatch(/冷却|治疗|异常/)
  })

  it('按条件写明还差几名职业、几名属性队员或几种五行', () => {
    const list = view(['xiangyu', 'yuefei', 'libai', 'hanxin'])
    const missing = (id: string) => list.find((b) => b.id === id)!.missingText
    expect(missing('hundred_warriors')).toBe('还差 1 名猛将')
    expect(missing('full_roster')).toBe('还差 2 名队员')
    expect(missing('earth_bearing')).toBe('还差 2 名土属性队员')
    expect(missing('five_elements')).toBe('还差 2 种五行')
  })
})
