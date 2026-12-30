/** 引导里的「看过了」（`tutorial.ack`）：只有队伍重整用它，其他引导靠真实动作完成。 */
import { describe, expect, it } from 'vitest'
import { TUTORIAL_MODULES } from '../../src/core/config/tutorial.ts'
import type { SaveData } from '../../src/core/model/types.ts'
import { Rng } from '../../src/core/rng.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { parseGameAction } from '../../src/core/systems/action-protocol.ts'
import { applyAction } from '../../src/core/systems/actions.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { moduleProgressOf, moduleTriggered } from '../../src/core/systems/tutorial.ts'

const NOW = 1_700_000_000_000

/** 可以重整的存档：队员 120 级，打完第五章 */
function rebirthReady(): SaveData {
  const save = createNewSave(NOW, 7)
  save.heroes.xiangyu = { ...createHeroState('xiangyu', NOW), level: 120 }
  save.campaign.clearedStage = 5 * 31
  return save
}

const ack = (save: SaveData, moduleId: string, now = NOW) =>
  applyAction(save, { type: 'tutorial.ack', moduleId }, { now, rng: Rng.fromSnapshot(7, 0), randomSeed: () => 1 })

describe('看过了', () => {
  it('只有队伍重整能直接确认', () => {
    expect(TUTORIAL_MODULES.filter((m) => m.ack).map((m) => m.id)).toEqual(['rebirth'])
    for (const m of TUTORIAL_MODULES) if (m.ack) expect(m.ack).toBe(m.completeOn)
  })

  it('协议只收合法的模块 id', () => {
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'rebirth' })).toEqual({ type: 'tutorial.ack', moduleId: 'rebirth' })
    expect(parseGameAction({ type: 'tutorial.ack' })).toBeNull()
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'x'.repeat(65) })).toBeNull()
  })

  it('确认后记下完成时间，不再提示，也不动资源', () => {
    const save = rebirthReady()
    const { player, items } = structuredClone(save)
    expect(moduleTriggered(save, 'rebirth', NOW)).toBe(true)
    expect(ack(save, 'rebirth')).toMatchObject({ ok: true, result: { completed: true } })
    expect(moduleProgressOf(save, 'rebirth')).toMatchObject({ done: true, doneBy: 'rebirth.explained', doneAt: NOW })
    expect(moduleTriggered(save, 'rebirth', NOW)).toBe(false)
    expect({ player: save.player, items: save.items }).toEqual({ player, items })
  })

  it('重复确认不改完成时间', () => {
    const save = rebirthReady()
    ack(save, 'rebirth')
    expect(ack(save, 'rebirth', NOW + 5000)).toMatchObject({ ok: true, result: { completed: false } })
    expect(moduleProgressOf(save, 'rebirth').doneAt).toBe(NOW)
  })

  it.each([
    ['已下线的模块', rebirthReady(), 'temple_roster', 'NOT_FOUND'],
    ['靠真实动作完成的引导', rebirthReady(), 'main_idle', 'TUTORIAL_ACK_INVALID'],
    ['还没达到重整条件', createNewSave(NOW, 7), 'rebirth', 'TUTORIAL_ACK_INVALID'],
  ])('%s：拒绝，存档不变', (_name, save, id, code) => {
    const before = structuredClone(save)
    expect(ack(save, id)).toMatchObject({ ok: false, code })
    expect(save).toEqual(before)
  })
})
