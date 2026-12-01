/**
 * **终结技蓄力的口径**（数值 + 文案必须同源）。
 *
 * ## 为什么守这个
 *
 * 蓄力机制横跨两处：
 *
 * - **战斗里的实际行为**：产几格、要几格才能放（`core/systems/battle.ts`）；
 * - **玩家看到的说明**：技能说明 / 战报 / 阵位页提示（表现层）。
 *
 * ⚠ 历史上两处各写一套：战斗里硬编码 `charge + 1`，说明里一个字都没提
 *   ⇒ 玩家看不到「终结技要蓄几格」这条**会改变战斗结果**的规则。
 *
 * 本文件守住「文案里的数字 === 配置里的数字」——
 * 改 `BATTLE.ULTIMATE_CHARGE_MAX` / `BATTLE.SKILL_CHARGE_PRODUCE`，
 * 文案必须自动跟着变，不许各写一套（铁律 #4 / #5）。
 */
import { describe, expect, it } from 'vitest'
import { BATTLE } from '../../src/core/config/economy.ts'
import {
  chargeHintOf,
  chargeProduceOf,
  chargeProgressText,
  chargeRuleText,
} from '../../src/core/utils/charge.ts'
import { forbiddenHits } from './forbidden-words.ts'

describe('终结技蓄力 · 数值口径', () => {
  it('产格数取配置：普攻 / 战技各 1 格，终结技不产格', () => {
    expect(chargeProduceOf('normal')).toBe(BATTLE.SKILL_CHARGE_PRODUCE.normal)
    expect(chargeProduceOf('battle')).toBe(BATTLE.SKILL_CHARGE_PRODUCE.battle)
    expect(chargeProduceOf('ultimate')).toBe(BATTLE.SKILL_CHARGE_PRODUCE.ultimate)
    expect(chargeProduceOf('normal')).toBe(1)
    expect(chargeProduceOf('battle')).toBe(1)
    expect(chargeProduceOf('ultimate')).toBe(0)
  })

  it('蓄力上限是配置里的那个数', () => {
    expect(BATTLE.ULTIMATE_CHARGE_MAX).toBe(3)
  })
})

describe('终结技蓄力 · 文案口径', () => {
  it('普攻 / 战技的说明写明产几格', () => {
    expect(chargeHintOf('normal')).toContain(`+${BATTLE.SKILL_CHARGE_PRODUCE.normal} 格`)
    expect(chargeHintOf('battle')).toContain(`+${BATTLE.SKILL_CHARGE_PRODUCE.battle} 格`)
  })

  it('终结技的说明写明要几格才能放', () => {
    expect(chargeHintOf('ultimate')).toContain(`蓄满 ${BATTLE.ULTIMATE_CHARGE_MAX} 格`)
  })

  it('说明里的数字 === 配置值（防漂移闸门）', () => {
    // 改 BATTLE.ULTIMATE_CHARGE_MAX ⇒ 文案必须跟着变，而不是各写一套
    expect(chargeHintOf('ultimate')).toContain(String(BATTLE.ULTIMATE_CHARGE_MAX))
    expect(chargeRuleText()).toContain(String(BATTLE.ULTIMATE_CHARGE_MAX))
    expect(chargeHintOf('normal')).toContain(String(BATTLE.SKILL_CHARGE_PRODUCE.normal))
  })

  it('进度文案', () => {
    expect(chargeProgressText(2, 3)).toBe('蓄力 2/3')
    expect(chargeProgressText(0, 3)).toBe('蓄力 0/3')
    expect(chargeProgressText(3, 3)).toBe('蓄力 3/3')
  })

  it('阵位页规则摘要含上限与两种产格', () => {
    const text = chargeRuleText()
    expect(text).toContain(`蓄满 ${BATTLE.ULTIMATE_CHARGE_MAX} 格`)
    expect(text).toContain(`+${BATTLE.SKILL_CHARGE_PRODUCE.normal} 格`)
    expect(text).toContain(`+${BATTLE.SKILL_CHARGE_PRODUCE.battle} 格`)
  })

  it('全部文案不含禁用词', () => {
    for (const text of [
      chargeHintOf('normal'),
      chargeHintOf('battle'),
      chargeHintOf('ultimate'),
      chargeProgressText(2, 3),
      chargeRuleText(),
    ]) {
      expect(forbiddenHits(text), `文案命中禁用词：${text}`).toEqual([])
    }
  })
})
