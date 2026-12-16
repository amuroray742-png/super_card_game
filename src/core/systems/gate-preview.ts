import { getHero } from '../config/heroes/index.ts'
import { BATTLE } from '../config/economy.ts'
import { getStage, stageEncounter } from '../config/stages.ts'
import { GATE_BOSS_DEMOS, GATE_FIELD_DEMOS, hasGateScene } from '../config/art.ts'
import { createHeroState } from './growth.ts'
import { runBattle } from './battle.ts'

export type GateDemoTeam = 'original' | 'second' | 'boss'
/** 独立试映。仅产生 BattleResult，既不读取玩家养成也不调用挑战动作。 */
export function previewGate(stageId: number, seed: number, team: GateDemoTeam = 'original') {
  if (!hasGateScene(stageId)) throw new Error('此关无闸口试映')
  const stage = getStage(stageId)
  const { ids, level, star } = BATTLE.GATE_TECHNIQUE_DEMO
  const trials = team === 'boss' ? GATE_BOSS_DEMOS : GATE_FIELD_DEMOS
  const trial = team !== 'second' && trials.find((item) => item.stage === stageId)
  const squad = trial
    ? BATTLE.GATE_DEMO.map(({ id }) => ({ id, level: trial.level, star: trial.star }))
    : team === 'second'
      ? ids.map((id) => ({ id, level, star }))
      : BATTLE.GATE_DEMO
  return runBattle({
    allies: squad.map(({ id, level, star }, slot) => ({
      def: getHero(id),
      state: { ...createHeroState(id, 0), level, star },
      relics: [],
      slot,
    })),
    ...stageEncounter(stage),
    enemyScale: stage.enemyScale,
    ctx: { mode: 'pve', seed },
  })
}
