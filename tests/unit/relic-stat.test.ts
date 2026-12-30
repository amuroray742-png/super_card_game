/**
 * 遗物暴击、暴伤的写法：写出来的数要等于队员实际拿到的提升，
 * 且不能写成「暴击 +5%」（会被当成多 5 个百分点）。
 */
import { describe, expect, it } from 'vitest'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { RELICS, RELIC_SETS } from '../../src/core/config/relics.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { resolveStats } from '../../src/core/systems/stats.ts'
import type { HeroRuntime, StatMod } from '../../src/core/model/types.ts'
import { relicStatLine } from '../../src/presentation/utils/relic-stat.ts'

const hero: HeroRuntime = {
  def: HEROES.find((h) => h.id === 'xiangyu')!,
  state: createHeroState('xiangyu', 0),
  relics: [],
  slot: 0,
}
const stats = (setMods: StatMod[]) => resolveStats(hero, { mode: 'pve', seed: 0 }, { setMods })
const base = stats([])
const NAMES = { crit: '暴击率', cdmg: '暴伤' } as const

/** 从文案里读出「提高原值的 N%」，没写就是 0 */
function shown(text: string, key: keyof typeof NAMES): number {
  return Number(text.match(new RegExp(`${NAMES[key]}提高原值的 ([\\d.]+)%`))?.[1] ?? 0) / 100
}

describe('遗物暴击、暴伤的写法', () => {
  it('套装说明写的提升与属性结算一致', () => {
    for (const set of RELIC_SETS) {
      for (const bonus of set.bonuses) {
        const after = stats(bonus.mods)
        for (const key of ['crit', 'cdmg'] as const) {
          expect(after[key] / base[key] - 1, `${set.name} ${bonus.pieces} 件 · ${key}`)
            .toBeCloseTo(shown(bonus.desc, key), 6)
        }
        expect(bonus.desc).not.toMatch(/(暴击|暴击率|暴伤) ?\+/)
      }
    }
  })

  it('单件词条写的提升与属性结算一致，其他属性仍写加号', () => {
    for (const mod of RELICS.flatMap((r) => [...r.mainStats, ...r.subStatPool])) {
      const line = relicStatLine(mod)
      if (mod.stat === 'crit' || mod.stat === 'cdmg') {
        expect(stats([mod])[mod.stat] / base[mod.stat] - 1, line).toBeCloseTo(shown(line, mod.stat), 6)
        expect(line).not.toContain('+')
      } else {
        expect(line).toMatch(/^(攻击|防御|生命|速度) \+[\d.]+%$/)
      }
    }
  })
})
