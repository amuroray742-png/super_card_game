/**
 * 守护：**数值脚本必须先把教学标记完成**，否则模拟会被教学闸门静默咬住。
 *
 * ## 背景（2026-12-14 主线节奏对账挖出的缺陷）
 *
 * `applyAction` 入口有教学闸门（`isActionRestricted`）。数值脚本没有界面，
 * 永远发不出 `tutorial.ack` ⇒ 闸门**永不解除**：
 *
 * - `relic.autoEquip` 被拒 ⇒ 装备恒为空 ⇒ 养成只强化「已装备」遗物 ⇒ **遗物线整条死掉**；
 * - `idle.setChannel` 被拒 ⇒ 挂机目标停在默认值 ⇒ 掷奖 4,725/天 掉到 3,155/天。
 *
 * 实测后果：39 天通关变成 40 天只到第 309 关，满级战力 14.38M → 7.33M。
 * ⚠ **它不报错**（调用处没有检查 `ok`），所以只能靠这个文件 + 运行时断言挡住。
 *
 * 本文件钉两件事：
 * 1. 闸门确实会咬住（机制没被改掉）；
 * 2. `completeAllTutorials()` 确实能解除（数值工具的前置没被删掉）。
 *
 * 口径见 `tools/balance/tutorial-done.ts` 与 `artifacts/pacing-reconciliation-2026-12-14.md`。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { isActionRestricted } from '../../src/core/systems/tutorial.ts'
import { Rng } from '../../src/core/rng.ts'
import type { SaveData } from '../../src/core/model/types.ts'
import { makeTestRelic } from './helpers.ts'
import { completeAllTutorials } from '../../tools/balance/tutorial-done.ts'

const NOW = 1_700_000_000_000
const SEED = 20241214

/**
 * 造一份「两条教学都已具备触发条件」的存档：
 * - `relic_equip`：有队员 ∧ 有遗物；
 * - `main_idle`：主线已开线（`clearedStage >= 1`）。
 */
function buildSave(): SaveData {
  const save = createNewSave(NOW, SEED)
  save.heroes['xiangyu'] = createHeroState('xiangyu', NOW)
  save.campaign.clearedStage = 1
  save.relics = [makeTestRelic('set_zhanshen_1', Rng.fromSnapshot(SEED, 0), 1)]
  return save
}

describe('教学闸门 × 数值脚本', () => {
  it('教学未完成时，遗物自动装备与挂机通道都会被拒', () => {
    const save = buildSave()
    expect(isActionRestricted(save, 'relic.autoEquip', NOW)).toBe(true)
    expect(isActionRestricted(save, 'idle.setChannel', NOW)).toBe(true)
  })

  it('数值脚本的教学前置能把闸门全部解除', () => {
    const save = buildSave()
    completeAllTutorials(save)
    expect(isActionRestricted(save, 'relic.autoEquip', NOW)).toBe(false)
    expect(isActionRestricted(save, 'idle.setChannel', NOW)).toBe(false)
  })

  it('前置也会把开场进度置为已结束（与测试侧 markTutorialDone 同口径）', () => {
    const save = buildSave()
    completeAllTutorials(save)
    expect(save.tutorial.openingStep).toBe(4)
    expect(Object.values(save.tutorial.modules).every((m) => m?.done)).toBe(true)
  })
})
