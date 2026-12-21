import { DUNGEON_STAGES } from '../config/dungeons.ts'
import { dungeonEnemies } from './dungeons.ts'
import { getHero } from '../config/heroes/index.ts'
import { BATTLE } from '../config/economy.ts'
import { getStage, stageEncounter } from '../config/stages.ts'
import { GATE_BOSS_DEMOS, GATE_FIELD_DEMOS, GATE_SHOWCASE_STAGE, WEAPON_DEMOS, hasGateScene } from '../config/art.ts'
import { createHeroState } from './growth.ts'
import { RELICS } from '../config/relics.ts'
import { Rng } from '../rng.ts'
import { RELIC_SLOT_COUNT } from './loadout.ts'
import { generateRelic, makeRelicUid } from './relic.ts'
import { runBattle } from './battle.ts'
import { buildArenaLoadout, resolveArenaMatch } from './arena.ts'
import { LADDER_TIERS } from '../config/ladder.ts'
import { ladderScale } from './ladder.ts'
import { getEnemy } from '../config/enemies.ts'

/** 同一支临时队伍只参与演出，不发起挑战或改变每周记录。 */
export function previewDuel(field: 'arena' | 'ladder', seed: number, tier = 0, squad = 0) {
  const allies = BATTLE.GATE_DEMO.map(({ id, level, star }, slot) => ({
    def: getHero(id), state: { ...createHeroState(id, 0), level, star }, relics: [], slot,
  }))
  if (field === 'arena') {
    const team = buildArenaLoadout({
      slots: allies.map(u => u.def.id), heroes: Object.fromEntries(allies.map(u => [u.def.id, u.state])),
      relicSetsByHero: {}, runes: [], arenaLevel: 1,
    })
    return resolveArenaMatch({
      challengeId: 'preview', attacker: team, defender: team, attackerId: 'me', attackerName: '我方',
      defenderId: 'mirror', defenderName: '镜像', seed,
    }).result
  }
  const opponent = LADDER_TIERS[tier]?.squads[squad]
  if (!opponent) throw new Error('未登记的天梯试映')
  return runBattle({
    allies, enemies: opponent.enemyIds.map(getEnemy), enemyScale: ladderScale(tier, squad),
    ctx: { mode: 'pve', seed },
  })
}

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

export type GateDemoTeam = 'original' | 'second' | 'boss' | typeof BATTLE.GATE_ENSEMBLES[number]['key'] | typeof WEAPON_DEMOS[number]['key']
/** 名册试映与设置页使用同一组演练队伍。只选取该队员确实释放了终结技的战报。 */
export function previewHeroUltimate(heroId: string, seed: number) {
  const teams = [
    ...BATTLE.GATE_ENSEMBLES,
    { key: 'original' as const, ids: BATTLE.GATE_DEMO.map(h => h.id) },
    { key: 'second' as const, ids: BATTLE.GATE_TECHNIQUE_DEMO.ids },
  ]
  for (const team of teams) {
    if (!team.ids.some(id => id === heroId)) continue
    const battle = previewGate(GATE_SHOWCASE_STAGE, seed, team.key)
    const actor = battle.roster.find(u => u.side === 'ally' && u.defId === heroId)
    if (actor && battle.log.some(e => e.actorId === actor.id && e.charge?.spent)) {
      return { battle, actorId: actor.id, stageId: GATE_SHOWCASE_STAGE }
    }
  }
  return null
}

/** 独立试映。仅产生 BattleResult，既不读取玩家养成也不调用挑战动作。 */
export function previewGate(stageId: number, seed: number, team: GateDemoTeam = 'original') {
  if (!hasGateScene(stageId)) throw new Error('此关无闸口试映')
  const stage = getStage(stageId)
  const { star } = BATTLE.GATE_TECHNIQUE_DEMO
  const level = team === 'second' ? BATTLE.GATE_TECHNIQUE_DEMO.level : BATTLE.GATE_ENSEMBLE_LEVEL
  const ids = team === 'second' ? BATTLE.GATE_TECHNIQUE_DEMO.ids
    : WEAPON_DEMOS.find((item) => item.key === team)?.ids ?? BATTLE.GATE_ENSEMBLES.find((item) => item.key === team)?.ids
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
