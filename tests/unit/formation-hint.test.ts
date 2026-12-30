import { describe, expect, it } from 'vitest'
import { createNewSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { teamArchetypes } from '../../src/core/systems/archetype.ts'
import { formationHint, type BondProgress } from '../../src/presentation/utils/team-view.ts'

/** 阵位页顶上只有一行提示：站位问题 > 流派 > 合击 > 羁绊 */
function hintOf(slots: (string | null)[], bench: string[] = [], bonds: BondProgress[] = []) {
  const save = createNewSave(1, 1)
  save.team.slots = slots
  save.heroes = Object.fromEntries([...slots, ...bench].filter((id) => id !== null).map((id) => [id, createHeroState(id, 1)]))
  const team = slots.filter((id) => id !== null).map((id) => HERO_INDEX.get(id)!)
  return formationHint(save, teamArchetypes(team), bonds)
}

describe('阵位页提示', () => {
  it('有空位且手上有人能补时，先说空位', () => {
    expect(hintOf(['xiangyu', null, null, 'libai', null, null], ['zhangfei', 'suqin'])).toEqual({
      kind: 'placement', text: '还有 4 个空位', slot: 1,
    })
    // 手上没有别人了，空位不算问题
    expect(hintOf(['xiangyu', null, null, 'suqin', null, null]).kind).not.toBe('placement')
  })

  it('前后排各有一人站反时提示换位，只有一人站反换不了就不提', () => {
    expect(hintOf(['huatuo', 'zhangfei', 'hanxin', 'xiangyu', 'suqin', 'libai'])).toMatchObject({
      kind: 'placement', text: '华佗和项羽该换位', slot: 0,
    })
    expect(hintOf(['huatuo', 'zhangfei', 'hanxin', 'nangdengel', 'suqin', 'xuanzang']).kind).toBe('archetype')
  })

  it('站位没问题就说流派', () => {
    expect(hintOf(['zhangfei', null, null, 'suqin', null, null])).toEqual({ kind: 'archetype', text: '已成标定流' })
  })

  it('流派沾不上边时说合击，再往后是羁绊', () => {
    const near: BondProgress = {
      id: 'a', name: '破阵', desc: '', effects: [], count: 1, need: 2, missing: 1, missingText: '还差 1 位上阵', active: false,
    }
    const loose = [...HERO_INDEX.values()].filter((h) => {
      const [best] = teamArchetypes([h])
      return !best.formed && !best.need
    })
    const lone = loose.find((h) => hintOf([h.id, null, null, null, null, null], [], [near]).kind === 'bond')!
    expect(hintOf([lone.id, null, null, null, null, null], [], [near]).text).toBe('羁绊「破阵」还差 1 位上阵')
    expect(hintOf([lone.id, null, null, null, null, null]).text).toBe('羁绊已全部激活')
  })
})
