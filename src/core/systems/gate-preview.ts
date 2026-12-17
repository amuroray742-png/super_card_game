import { DUNGEON_STAGES } from '../config/dungeons.ts'
import { dungeonEnemies } from './dungeons.ts'
import { getHero } from '../config/heroes/index.ts'
import { BATTLE } from '../config/economy.ts'
import { getStage, stageEncounter } from '../config/stages.ts'
import { GATE_BOSS_DEMOS, GATE_FIELD_DEMOS, hasGateScene } from '../config/art.ts'
import { createHeroState } from './growth.ts'
import { RELICS } from '../config/relics.ts'
import { Rng } from '../rng.ts'
import { RELIC_SLOT_COUNT } from './loadout.ts'
import { generateRelic, makeRelicUid } from './relic.ts'
import { runBattle } from './battle.ts'

/** 每个副本变体只提供简易档试映，不涉及解锁、挑战和掉落。 */
export const DUNGEON_DEMOS = DUNGEON_STAGES.filter(stage => stage.difficulty === 'easy')
export function previewDungeonGate(stageId: string, seed: number) {
  const stage = DUNGEON_DEMOS.find(item => item.id === stageId)
  if (!stage) throw new Error('此关无副本试映')
  const level = BATTLE.GATE_DUNGEON_LEVEL[stage.variantId]
  return runBattle({
    allies: BATTLE.GATE_DEMO.map(({ id }, slot) => ({
      def: getHero(id),
      state: { ...createHeroState(id, 0), level, star: BATTLE.GATE_TECHNIQUE_DEMO.star },
      relics: [], slot,
    })),
    enemies: dungeonEnemies(stage),
    enemyScale: stage.enemyScale,
    ctx: { mode: 'pve', seed },
  })
}

export type GateDemoTeam = 'original' | 'second' | 'boss' | typeof BATTLE.GATE_ENSEMBLES[number]['key']
/** 独立试映。仅产生 BattleResult，既不读取玩家养成也不调用挑战动作。 */
export function previewGate(stageId: number, seed: number, team: GateDemoTeam = 'original') {
  if (!hasGateScene(stageId)) throw new Error('此关无闸口试映')
  const stage = getStage(stageId)
  const { star } = BATTLE.GATE_TECHNIQUE_DEMO
  const level = team === 'second' ? BATTLE.GATE_TECHNIQUE_DEMO.level : BATTLE.GATE_ENSEMBLE_LEVEL
  const ids = team === 'second' ? BATTLE.GATE_TECHNIQUE_DEMO.ids
    : BATTLE.GATE_ENSEMBLES.find((item) => item.key === team)?.ids
  const trials = team === 'boss' ? GATE_BOSS_DEMOS : GATE_FIELD_DEMOS
  const trial = !ids && trials.find((item) => item.stage === stageId)
  const squad = trial
    ? BATTLE.GATE_DEMO.map(({ id }) => ({ id, level: trial.level, star: trial.star }))
    : ids
      ? ids.map((id) => ({ id, level, star }))
      : BATTLE.GATE_DEMO
  const gear = trial && 'gear' in trial ? trial.gear : undefined
  const rng = new Rng(seed)
  let seq = 0
  return runBattle({
    allies: squad.map(({ id, level, star }, slot) => {
      const def = getHero(id)
      const state = { ...createHeroState(id, 0), level, star }
      if (gear) state.skillLevels.fill(gear.skill)
      // 仅试映临时生成本人的首选套装。与战斗分开取随机数，不访问背包或存档。
      const relics = gear
        ? RELICS.filter((item) => item.setId === def.relicAffinity[0])
            .slice(0, RELIC_SLOT_COUNT)
            .map((item) => generateRelic(item.id, rng, gear.relic, makeRelicUid(++seq)))
        : []
      return { def, state, relics, slot }
    }),
    ...stageEncounter(stage),
    enemyScale: stage.enemyScale,
    ctx: { mode: 'pve', seed },
  })
}
