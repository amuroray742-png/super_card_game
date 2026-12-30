/**
 * 引导没做完时，分解遗物会被服务端拒绝。数值脚本没有界面，必须先把引导标记完成，
 * 否则模拟会在拒绝处悄悄偏离，而且不报错。前置见 `tools/balance/tutorial-done.ts`。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { actionLockHint } from '../../src/core/systems/tutorial.ts'
import { Rng } from '../../src/core/rng.ts'
import type { SaveData } from '../../src/core/model/types.ts'
import { makeTestRelic } from './helpers.ts'
import { completeAllTutorials } from '../../tools/balance/tutorial-done.ts'

const NOW = 1_700_000_000_000
const SEED = 20241214

/** 有队员、有遗物、还没装备 */
function buildSave(): SaveData {
  const save = createNewSave(NOW, SEED)
  save.heroes['xiangyu'] = createHeroState('xiangyu', NOW)
  save.campaign.clearedStage = 1
  save.relics = [makeTestRelic('set_zhanshen_1', Rng.fromSnapshot(SEED, 0), 1)]
  return save
}

describe('引导的锁和数值脚本', () => {
  it('前置标记完成后，分解不再被拒', () => {
    const save = buildSave()
    expect(actionLockHint(save, 'relic.decompose', NOW)).not.toBeNull()
    completeAllTutorials(save)
    expect(actionLockHint(save, 'relic.decompose', NOW)).toBeNull()
  })

  it('前置也会把开场进度置为已结束（与测试侧 markTutorialDone 同口径）', () => {
    const save = buildSave()
    completeAllTutorials(save)
    expect(save.tutorial.openingStep).toBe(4)
    expect(Object.values(save.tutorial.modules).every((m) => m?.done)).toBe(true)
  })
})
