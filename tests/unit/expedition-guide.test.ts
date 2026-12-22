import { describe, expect, it } from 'vitest'
import { EXP_BOOK, EXPEDITION_GUIDE, RELIC_DROP } from '../../src/core/config/economy.ts'
import { dungeonStagesOf } from '../../src/core/config/dungeons.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { Rng } from '../../src/core/rng.ts'
import { applyAction } from '../../src/core/systems/actions.ts'
import { planAutoTeam } from '../../src/core/systems/derive.ts'
import { dungeonEncounter, FIRST_RELIC_STAGE } from '../../src/core/systems/dungeons.ts'
import { expeditionTip, recommendRelic, trainingChoice } from '../../src/core/systems/expedition-guide.ts'

const now = 1_700_000_000_000
function starter(seed: number) {
  const save = createNewSave(now, seed)
  const ctx = { now, rng: new Rng(seed), randomSeed: () => seed }
  const pull = applyAction(save, { type: 'gacha.openPack', packId: 'pack_newbie_ten' }, ctx)
  if (!pull.ok) throw new Error(pull.message)
  const team = applyAction(save, { type: 'team.setSlots', slots: planAutoTeam(save).slots }, ctx)
  if (!team.ok) throw new Error(team.message)
  return { save, ctx }
}

describe('远征成长提示', () => {
  it('不抢开场引导，按进度推荐训练、首件、副本和套装', () => {
    const { save, ctx } = starter(1)
    expect(expeditionTip(save, true)).toBeNull()
    save.tutorial.openingStep = 4
    save.campaign.clearedStage = 2
    expect(expeditionTip(save)).toBe('train')
    expect(expeditionTip(save, true)).toBe('remind')
    const choice = trainingChoice(save)!
    expect(choice).toEqual({ heroId: save.team.slots[0], bookId: EXP_BOOK.large.id })
    expect(applyAction(save, { type: 'hero.feedBooks', ...choice, count: 1 }, ctx).ok).toBe(true)
    expect(expeditionTip(save)).toBeNull()
    save.campaign.clearedStage = 5
    expect(expeditionTip(save)).toBe('relic')
    expect(recommendRelic(save)).toBe(false)
    save.campaign.clearedStage = 8
    expect(recommendRelic(save)).toBe(true)
    save.campaign.clearedStage = 20
    expect(expeditionTip(save)).toBe('remind')
    const first = applyAction(save, { type: 'dungeon.challenge', stageId: FIRST_RELIC_STAGE.id }, ctx)
    if (!first.ok || !first.result.firstRelic) throw new Error('未拿到首件')
    expect(first.result.firstRelic).toEqual(save.relics[0])
    expect(recommendRelic(save)).toBe(false)
    expect(expeditionTip({ ...save, relics: [] })).toBe('equip')
    const equipped = applyAction(save, {
      type: 'relic.equip', heroId: choice.heroId, slot: 0, relicId: first.result.firstRelic.uid,
    }, ctx)
    expect(equipped.ok).toBe(true)
    expect(expeditionTip(save)).toBeNull()
    for (const [stage, tip] of [[8, 'enhance'], [12, 'skill'], [15, 'sets']] as const) {
      save.campaign.clearedStage = stage
      expect(expeditionTip(save)).toBe(tip)
    }
    const second = applyAction(save, { type: 'dungeon.challenge', stageId: FIRST_RELIC_STAGE.id }, ctx)
    expect(second.ok && second.result.firstRelic).toBeUndefined()
  })

  it('只有入门关在首件前降低难度，卸下和分解不会重置', () => {
    const { save } = starter(2)
    expect(dungeonEncounter(save, FIRST_RELIC_STAGE).enemyScale)
      .toBe(FIRST_RELIC_STAGE.enemyScale * EXPEDITION_GUIDE.FIRST_RELIC_SCALE)
    for (const stage of dungeonStagesOf('relic').slice(1)) {
      expect(dungeonEncounter(save, stage).enemyScale).toBe(stage.enemyScale)
    }
    save.relicSeq = 1
    expect(dungeonEncounter(save, FIRST_RELIC_STAGE).enemyScale).toBe(FIRST_RELIC_STAGE.enemyScale)
  })

  it('500 个种子走真实新手十连、一键编队、主线首胜后不升级即打遗窟，胜率至少 95%', () => {
    let eligible = 0
    let wins = 0
    for (let i = 1; i <= 500; i++) {
      const { save, ctx } = starter(Math.imul(i, 2654435761) >>> 0)
      const campaign = applyAction(save, { type: 'campaign.challenge', stageId: 1 }, ctx)
      if (!campaign.ok || !campaign.result.win) continue
      eligible++
      const result = applyAction(save, { type: 'dungeon.challenge', stageId: FIRST_RELIC_STAGE.id }, ctx)
      if (!result.ok) throw new Error(result.message)
      if (result.result.win) {
        wins++
        expect(save.relics).toHaveLength(RELIC_DROP.COUNT[FIRST_RELIC_STAGE.difficulty].min)
        expect(result.result.rewards.relics).toEqual(save.relics.map(r => r.defId))
      } else {
        expect(result.result.firstRelic).toBeUndefined()
        expect(save.relicSeq).toBe(0)
      }
    }
    expect(eligible).toBeGreaterThan(450)
    expect(wins / eligible).toBeGreaterThanOrEqual(0.95)
  }, 15000)
})
