import type { SaveData } from '../model/types.ts'
import { EXPEDITION_GUIDE as AT, EXP_BOOK, LEVEL } from '../config/economy.ts'
import { dungeonStagesOf, type DungeonKind } from '../config/dungeons.ts'
import { awaitingFirstRelic, dungeonStageUnlocked, FIRST_RELIC_STAGE } from './dungeons.ts'
import { moduleProgressOf, openingFinished } from './tutorial.ts'

/** 只提供建议，不增加教学锁或完成标记。回放连续推关和远征页共用。 */
export type ExpeditionTip = 'train' | 'relic' | 'remind' | 'equip' | 'enhance' | 'skill' | 'sets'

export function trainingChoice(save: SaveData) {
  const heroId = save.team.slots.find(id => id && save.heroes[id]?.level < LEVEL.MAX)
  const book = [EXP_BOOK.large, EXP_BOOK.small].find(b => save.items[b.id] > 0)
  return heroId && book ? { heroId, bookId: book.id } : null
}

function cleared(save: SaveData, kind: DungeonKind) {
  return dungeonStagesOf(kind).some(stage => save.dungeons.cleared[stage.id])
}

export function canFindFirstRelic(save: SaveData) {
  return openingFinished(save) && awaitingFirstRelic(save) && dungeonStageUnlocked(save, FIRST_RELIC_STAGE).unlocked
}

export function recommendRelic(save: SaveData) {
  return save.campaign.clearedStage >= AT.RECOMMEND && canFindFirstRelic(save)
}

export function expeditionTip(save: SaveData, defeat = false): ExpeditionTip | null {
  if (!openingFinished(save)) return null
  const n = save.campaign.clearedStage
  if (canFindFirstRelic(save)) {
    if (defeat || n >= AT.REMIND) return 'remind'
    if (n >= AT.RELIC && n < AT.RECOMMEND) return 'relic'
    if (n >= AT.TRAIN && n < AT.RELIC && !moduleProgressOf(save, 'hero_train').done && trainingChoice(save)) return 'train'
    return null
  }
  // 已入库而未装备的遗物不在客户端镜像中。首次装备前不能分解。
  if (save.relicSeq > 0 && !moduleProgressOf(save, 'relic_equip').done && !Object.keys(save.equipped).length) return 'equip'
  if (n === AT.SETS && save.relicSeq > 0) return 'sets'
  if (n >= AT.SKILL && n < AT.SETS && !cleared(save, 'skill') &&
      dungeonStagesOf('skill').some(stage => dungeonStageUnlocked(save, stage).unlocked)) return 'skill'
  if (n >= AT.ENHANCE && n < AT.SKILL && !cleared(save, 'enhance') &&
      dungeonStagesOf('enhance').some(stage => dungeonStageUnlocked(save, stage).unlocked)) return 'enhance'
  return null
}
