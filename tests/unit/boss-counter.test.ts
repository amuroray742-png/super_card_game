import { describe, expect, it } from 'vitest'
import { BOSS_COUNTER } from '../../src/core/config/economy.ts'
import { ARCHETYPE_LIST } from '../../src/core/config/archetypes.ts'
import { ENEMIES, getEnemy } from '../../src/core/config/enemies.ts'
import { STAGES, getStage, stageEncounter } from '../../src/core/config/stages.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { teamArchetypes } from '../../src/core/systems/archetype.ts'
import { runBattle, simulateBattle } from '../../src/core/systems/battle.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { describeStageMechanics, stageCounter } from '../../src/core/systems/mechanics.ts'
import { getHero } from '../../src/core/config/heroes/index.ts'
import { tacticalHighlight } from '../../src/core/systems/partner-battle.ts'
import { counterHint } from '../../src/presentation/utils/team-view.ts'
import { buildTeam, FORMED_TEAMS, LOOSE_TEAMS } from '../../tools/balance/reference-build.ts'
import type { ArchetypeId, BattleLogEntry, BattleUnit, BossMechanic, SkillEffect } from '../../src/core/model/types.ts'
import { makeBattleUnit } from './helpers.ts'

const ctx = { mode: 'pve' as const, seed: 47 }
const skill = (effects: SkillEffect[]) => [
  {
    id: 'normal', name: '测试', kind: 'normal' as const, desc: '', target: effects[0].target, effects,
    ratio: 1, cooldown: 0, unlockLevel: 1, unlockStar: 1,
  },
]
const MAKE: Record<ArchetypeId, SkillEffect> = {
  designate: { type: 'designate', target: 'enemy' },
  dot: { type: 'dot', kind: 'burn', target: 'enemy', turns: 3, ratio: 0.2 },
  stun: { type: 'control', kind: 'stun', target: 'enemy', turns: 1 },
  shield: { type: 'shield', target: 'ally', ratio: 0.3 },
}
/** 一人制造、一人引爆，每回合都引爆一次 */
function battle(id: ArchetypeId, mech: BossMechanic, others: BattleUnit[] = []) {
  const maker = makeBattleUnit({ id: 'm', skills: skill([MAKE[id]]), makes: [id], hp: 1e6, maxHp: 1e6 })
  maker.stats.spd = 300
  const user = makeBattleUnit({
    id: 'u', slot: 1, skills: skill([{ type: 'damage', target: 'enemy', ratio: 1 }]), detonates: [id], hp: 1e6, maxHp: 1e6,
  })
  const boss = makeBattleUnit({
    id: 'boss', side: 'enemy', slot: 0, name: '首领', skills: [], hp: 5e6, maxHp: 1e7, bossMechanic: mech,
  })
  const units = [maker, user, boss, ...others]
  return { units, log: simulateBattle([maker, user], [boss, ...others], ctx, ctx.seed).log }
}
const fight = (...args: Parameters<typeof battle>) => battle(...args).log
const cues = (log: BattleLogEntry[], cue: BattleLogEntry['bossCue']) => log.filter((e) => e.bossCue === cue)
const minion = () => makeBattleUnit({ id: 'minion', side: 'enemy', slot: 1, skills: [], hp: 1e6, maxHp: 1e6, summoned: true })

describe('首领机制被对口流派克制', () => {
  it('护甲在对口引爆后立刻失效，那一次重击就吃满伤害', () => {
    const armor = (counter: ArchetypeId): BossMechanic => ({ type: 'armor', name: '重甲', ratio: 0.4, counter })
    const log = fight('designate', armor('designate'))
    expect(cues(log, 'eased')).toHaveLength(1)
    expect(cues(log, 'eased')[0].text).toBe('首领的重甲碎裂，2 回合内不再减伤')
    const start = log.indexOf(cues(log, 'eased')[0])
    expect(log.slice(0, start).some((e) => e.guarded)).toBe(true)
    expect(log.slice(start).some((e) => e.guarded)).toBe(false)
    // 不对口的流派照样引爆，但护甲一直在
    const other = fight('designate', armor('shield'))
    expect(other.some((e) => e.detonate)).toBe(true)
    expect(cues(other, 'eased')).toHaveLength(0)
    expect(other.filter((e) => e.kind === 'damage' && e.targetId === 'boss').every((e) => e.guarded)).toBe(true)
  })
  it('克制持续到下一回合末，恢复时有战报，之后重新减伤', () => {
    const maker = makeBattleUnit({ id: 'm', skills: skill([MAKE.designate]), makes: ['designate'], hp: 1 })
    maker.stats.spd = 300
    const user = makeBattleUnit({
      id: 'u', slot: 1, skills: skill([{ type: 'damage', target: 'enemy', ratio: 1 }]), detonates: ['designate'], hp: 1e6, maxHp: 1e6,
    })
    const boss = makeBattleUnit({
      id: 'boss', side: 'enemy', name: '首领', skills: skill([{ type: 'damage', target: 'enemy', ratio: 1 }]), hp: 1e7, maxHp: 1e7,
      bossMechanic: { type: 'armor', name: '冰甲', ratio: 0.3, counter: 'designate' },
    })
    const { log } = simulateBattle([maker, user], [boss], ctx, ctx.seed)
    const [eased] = cues(log, 'eased'), [restored] = cues(log, 'restored')
    expect(restored.round - eased.round).toBe(BOSS_COUNTER.ROUNDS - 1)
    expect(restored.text).toBe('首领重新凝起冰甲')
    const hits = log.filter((e) => e.actorId === 'u' && e.kind === 'damage' && !e.detonate)
    for (const hit of hits) expect(!!hit.guarded, `第 ${hit.round} 回合`).toBe(hit.round === 1 || hit.round > restored.round)
  })
  it('援军在场时首领才减伤，对口引爆打开庇护', () => {
    const mech: BossMechanic = { type: 'summon', everyTurns: 99, enemyId: 'sand_mirage', count: 1, guard: 0.4, counter: 'dot' }
    const alone = fight('dot', mech)
    expect(alone.some((e) => e.guarded)).toBe(false)
    expect(cues(alone, 'eased')).toHaveLength(0)
    const log = fight('dot', mech, [minion()])
    expect(log.find((e) => e.guarded)?.text).toContain('援军庇护挡下')
    expect(cues(log, 'eased')[0].text).toBe('首领失去援军庇护，2 回合内不再减伤')
  })
  it('再生回血按配置减少', () => {
    const mech = (counter: ArchetypeId): BossMechanic => ({ type: 'regen', ratio: 0.02, counter })
    const heal = (log: BattleLogEntry[]) => cues(log, 'regen').map((e) => e.amount)
    const full = heal(fight('designate', mech('stun')))
    const eased = heal(fight('designate', mech('designate')))
    expect(full[0]).toBeCloseTo(2e5)
    expect(eased.every((n) => Math.abs(n - full[0] * BOSS_COUNTER.REGEN_LEFT) < 1)).toBe(true)
  })
  it('狂暴前的引爆不算克制，狂暴后加攻减少', () => {
    const mech = (threshold: number): BossMechanic => ({ type: 'enrage', threshold, atkBonus: 2, counter: 'stun' })
    expect(cues(fight('stun', mech(0)), 'eased')).toHaveLength(0)
    const log = fight('stun', mech(0.9))
    const [rage] = cues(log, 'enrage'), [eased] = cues(log, 'eased')
    expect(log.indexOf(eased)).toBeGreaterThan(log.indexOf(rage))
    expect(eased.text).toBe('首领的狂暴被压住，2 回合内加攻减少 70%')
  })
  it('荆棘被压平期间不反伤', () => {
    const log = fight('designate', { type: 'thorns', ratio: 0.1, counter: 'designate' })
    const start = log.indexOf(cues(log, 'eased')[0])
    expect(log.slice(0, start).some((e) => e.bossCue === 'thorns')).toBe(true)
    expect(log.slice(start).some((e) => e.bossCue === 'thorns')).toBe(false)
  })
  it('护盾流先引爆再算反伤，盾不会被自己的反伤打碎', () => {
    const log = fight('shield', { type: 'thorns', ratio: 1e5, counter: 'shield' })
    expect(cues(log, 'eased')[0].round).toBe(1)
    expect(cues(log, 'thorns')).toHaveLength(0)
  })
  it('连续引爆只延长，不重复刷战报，结算写明克制次数', () => {
    const { log, units } = battle('designate', { type: 'armor', name: '重甲', ratio: 0.4, counter: 'designate' })
    expect(log.filter((e) => e.detonate && e.kind === 'damage').length).toBeGreaterThan(10)
    expect(cues(log, 'eased')).toHaveLength(1)
    expect(cues(log, 'restored')).toHaveLength(0)
    expect(tacticalHighlight(log, units)).toContain('克制首领 1 次')
  })
})

describe('真实关卡里的克制', () => {
  const team = (id: ArchetypeId, level: number) => {
    const ids = FORMED_TEAMS.find((t) => teamArchetypes(t.map(getHero)).find((a) => a.id === id)?.formed)!
    return buildTeam(ids, { level, star: 3, skill: 30, relic: 40 })
  }
  const bosses = STAGES.filter((s) => s.isBoss && stageCounter(stageEncounter(s).enemies))
  it('八位首领各有一个对口流派，四个流派各克制两位', () => {
    expect(bosses.map((s) => s.chapter)).toEqual([2, 3, 4, 5, 6, 7, 8, 9])
    for (const { id } of ARCHETYPE_LIST)
      expect(bosses.filter((s) => stageCounter(stageEncounter(s).enemies)!.id === id)).toHaveLength(2)
  })
  it.each(bosses.map((s) => [s.chapter, s] as const))('第 %i 章首领会被对口流派克制，散队不会', (_, stage) => {
    const { enemies, enemySlots } = stageEncounter(stage)
    const id = stageCounter(enemies)!.id
    for (const seed of [1, 2, 3, 4, 5]) {
      const run = (allies: ReturnType<typeof buildTeam>) =>
        runBattle({ allies, enemies, enemySlots, enemyScale: stage.enemyScale, ctx: { mode: 'pve', seed } }).log
      const level = stage.chapter * 24
      expect(cues(run(team(id, level)), 'eased').length, '种子 ' + seed).toBeGreaterThan(0)
      expect(cues(run(buildTeam(LOOSE_TEAMS[0], { level, star: 3, skill: 30, relic: 40 })), 'eased')).toHaveLength(0)
    }
  })
  it('关卡页写明机制的数值、对口流派和当前队伍的情况', () => {
    const boss = getEnemy('boss_magma')
    const rules = describeStageMechanics([boss]).join()
    expect(rules).toContain('重甲')
    expect(rules).toContain('护盾流')
    expect(describeStageMechanics([getEnemy('boss_tide')]).join(), '不能四舍五入成 2%').toContain('恢复 1.8%')
    expect(stageCounter([boss])!.id).toBe('shield')
    expect(stageCounter([getEnemy('wanderer')])).toBeUndefined()
    const save = createNewSave(0)
    for (const id of FORMED_TEAMS[1]) save.heroes[id] = createHeroState(id, 0)
    const hint = (ids: string[]) => counterHint(save, teamArchetypes(ids.map(getHero)), 'shield')
    expect(hint([...FORMED_TEAMS[1]])).toMatch(/^当前队伍/)
    expect(hint([...FORMED_TEAMS[1]])).not.toBe(hint([]))
    expect(hint([])).toContain('当前队伍没有')
  })
})

describe('敌阵', () => {
  it('一半以上的关卡有两名以上敌人，首领和引导关仍是单人', () => {
    const count = STAGES.filter((s) => stageEncounter(s).enemies.length > 1).length
    expect(count).toBeGreaterThanOrEqual(155)
    expect(STAGES.filter((s) => s.isBoss).every((s) => stageEncounter(s).enemies.length === 1)).toBe(true)
    expect(stageEncounter(getStage(1)).enemies).toHaveLength(1)
  })
  it('没有首领再按属性免疫伤害', () => {
    expect(ENEMIES.map((e) => e.bossMechanic?.type as string)).not.toContain('elementImmunity')
  })
})
