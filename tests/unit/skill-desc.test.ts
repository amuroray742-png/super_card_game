/**
 * **技能说明里的蓄力口径**（全部英灵）。
 *
 * ## 为什么逐个英灵查
 *
 * 技能说明是 `core/config/skills.ts` 按「定位 + 终结技效果类型」组合生成的
 * （普攻 1 条 + 战技 5 条 + 终结技 7 条 = 13 条文案分支）——
 * ⚠ **分支多就容易漏**：某一条漏了蓄力提示，那个定位的玩家就看不到规则。
 *   所以这里遍历**全部英灵**逐条查，不抽查。
 *
 * ⚠ 说明是**玩家可见文案**（英灵详情页技能面板直接渲染）：
 *   不许有 markdown 残留，也不许有禁用词。
 */
import { describe, expect, it } from 'vitest'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { chargeHintOf } from '../../src/core/utils/charge.ts'
import { forbiddenHits } from './forbidden-words.ts'

/** 三条技能说明的抽取（普攻 / 战技 / 终结技）。 */
function descsOf(heroId: string): { normal: string; battle: string; ultimate: string } {
  const hero = HEROES.find((h) => h.id === heroId)!
  const normal = hero.skills.find((s) => s.kind === 'normal')
  const battle = hero.skills.find((s) => s.kind === 'battle')
  const ultimate = hero.skills.find((s) => s.kind === 'ultimate')
  expect(normal, `${heroId} 缺普攻`).toBeTruthy()
  expect(battle, `${heroId} 缺战技`).toBeTruthy()
  expect(ultimate, `${heroId} 缺终结技`).toBeTruthy()
  return { normal: normal!.desc, battle: battle!.desc, ultimate: ultimate!.desc }
}

describe('技能说明 · 蓄力口径', () => {
  it('每名英灵都有三个技能', () => {
    expect(HEROES.length).toBeGreaterThan(0)
    for (const hero of HEROES) {
      expect(hero.skills.length, `${hero.id} 技能数不对`).toBe(3)
    }
  })

  it('普攻 / 战技的说明写明产几格', () => {
    for (const hero of HEROES) {
      const d = descsOf(hero.id)
      expect(d.normal.endsWith(chargeHintOf('normal')), `${hero.id} 普攻说明缺蓄力提示`).toBe(true)
      expect(d.battle.endsWith(chargeHintOf('battle')), `${hero.id} 战技说明缺蓄力提示`).toBe(true)
      expect(d.normal).toContain(`+${BATTLE.SKILL_CHARGE_PRODUCE.normal} 格`)
      expect(d.battle).toContain(`+${BATTLE.SKILL_CHARGE_PRODUCE.battle} 格`)
    }
  })

  it('终结技的说明写明要几格才能放', () => {
    for (const hero of HEROES) {
      const d = descsOf(hero.id)
      expect(d.ultimate.endsWith(chargeHintOf('ultimate')), `${hero.id} 终结技说明缺蓄力提示`).toBe(true)
      expect(d.ultimate).toContain(`蓄满 ${BATTLE.ULTIMATE_CHARGE_MAX} 格`)
    }
  })

  it('说明里没有 markdown 残留（Vue 模板不渲染 markdown）', () => {
    for (const hero of HEROES) {
      for (const s of hero.skills) {
        expect(s.desc.includes('**'), `${hero.id} 的「${s.name}」说明里有 ** 残留`).toBe(false)
      }
    }
  })

  it('说明里没有禁用词', () => {
    for (const hero of HEROES) {
      for (const s of hero.skills) {
        expect(forbiddenHits(s.desc), `${hero.id} 的「${s.name}」说明命中禁用词`).toEqual([])
      }
    }
  })
})
