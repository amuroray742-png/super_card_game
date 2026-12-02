import { describe, expect, it } from 'vitest'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { PARTNERS, type PartnerDef } from '../../src/core/config/partners.ts'
import { getStage, stageEncounter } from '../../src/core/config/stages.ts'
import {
  buildAllyUnits,
  buildEnemyUnits,
  runBattle,
  simulateBattle,
} from '../../src/core/systems/battle.ts'
import { gridTargets } from '../../src/core/systems/battle-grid.ts'
import { makeBattleUnit, makeHero } from './helpers.ts'
import type { BattleUnit, SkillDef, SkillEffect } from '../../src/core/model/types.ts'

const ctx = { mode: 'pve' as const, seed: 47 }
function skill(effects: SkillEffect[], kind: SkillDef['kind'] = 'battle'): SkillDef {
  return {
    id: kind,
    name: kind,
    kind,
    desc: '测试',
    target: effects[0].target,
    effects,
    ratio: 1,
    cooldown: 0,
    unlockLevel: 1,
    unlockStar: 1,
  }
}
const attack = skill([{ type: 'damage', target: 'enemy', ratio: 1 }], 'normal')
function assign(unit: BattleUnit, ...skills: SkillDef[]) {
  unit.skills = skills
  unit.cooldowns = skills.map(() => 0)
  unit.unlocked = skills.map(() => true)
  unit.skillLevels = skills.map(() => 1)
}
function combat(pair: PartnerDef, mode: 'both' | 'alone' | 'dead') {
  const [a, b] = pair.members.map((id, slot) => makeBattleUnit({ id, slot, skills: [attack] }))
  const enemy = makeBattleUnit({ id: 'enemy', side: 'enemy', slot: 0, skills: [] })
  const rear = makeBattleUnit({ id: 'rear', side: 'enemy', slot: 3, skills: [] })
  const adjacent = makeBattleUnit({ id: 'adjacent', side: 'enemy', slot: 1, skills: [] })
  a.stats.spd = 200
  b.stats.spd = 190
  const heal = skill([{ type: 'heal', target: 'ally', ratio: 0.15 }])
  switch (pair.rule) {
    case 'break':
      enemy.shield = 5
      break
    case 'encircle':
      adjacent.alive = false
      break
    case 'sight':
      assign(a, skill([{ type: 'designate', target: 'rear' }]))
      break
    case 'print':
      b.slot = 3
      assign(a, skill([{ type: 'dot', kind: 'poison', target: 'enemy', turns: 3, ratio: 0.1 }]))
      break
    case 'triage':
      a.hp = 300
      b.hp = 500
      assign(a, heal)
      break
    case 'defend':
      a.shield = 5
      assign(enemy, attack)
      break
    case 'ride':
      enemy.hp = 1
      break
    case 'interrupt':
      assign(a, skill([{ type: 'control', kind: 'stun', turns: 1, target: 'charging' }]))
      assign(enemy, { ...attack, windUp: 1, kind: 'battle', target: 'column' })
      enemy.chargingSkillIndex = 0
      enemy.chargeTurns = 1
      break
    case 'divert':
      b.slot = 3
      assign(enemy, skill([{ type: 'damage', target: 'column', ratio: 1 }]))
      break
    case 'command':
      assign(a, skill([{ type: 'shield', target: 'self', ratio: 0.1 }], 'ultimate'))
      a.charge = a.chargeMax
      assign(b, attack, skill([{ type: 'damage', target: 'enemy', ratio: 1 }]))
      b.cooldowns[1] = 3
      break
    case 'exploit':
      b.slot = 3
      assign(a, skill([{ type: 'debuff', stat: 'def', value: 0.2, turns: 3, target: 'enemy' }]))
      break
    case 'aid':
      a.hp = 300
      a.statuses.push({ kind: 'dot', sourceId: enemy.id, value: 10, turns: 3 })
      assign(a, heal)
      break
  }
  if (mode === 'dead') {
    b.alive = false
    b.hp = 0
  }
  return simulateBattle(mode === 'alone' ? [a] : [a, b], [enemy, rear, adjacent], ctx, ctx.seed)
}

describe('PvE 全名册与指定搭档', () => {
  it('每位英灵恰好加入一对，Lv1 首轮战技执行并留下具体效果', () => {
    expect(PARTNERS.flatMap((p) => p.members).sort()).toEqual(HEROES.map((h) => h.id).sort())
    for (const hero of HEROES) {
      const [unit] = buildAllyUnits([makeHero(hero.id, { level: 1, star: 1 })], ctx)
      const foe = makeBattleUnit({
        id: 'dummy',
        side: 'enemy',
        slot: 1,
        hp: 100000,
        maxHp: 100000,
        skills: [attack],
      })
      unit.hp /= 2
      foe.stats.atk = 1
      const support = makeBattleUnit({ id: 'support', slot: 3, hp: 500, skills: [] })
      const report = simulateBattle([unit, support], [foe], ctx, ctx.seed)
      const cast = report.log.find((e) => e.kind === 'skill' && e.actorId === hero.id)
      expect(cast?.text, hero.name).toContain(hero.skills[1].name)
      const effects = report.log.filter((e) => e.actionId === cast?.actionId && e.kind !== 'skill')
      expect(
        effects.some((e) => e.actorId === unit.id && !!e.targetId),
        hero.name,
      ).toBe(true)
    }
  })
  for (const pair of PARTNERS) {
    it(pair.desc + ' · 两人在场才触发，每回合至多一次', () => {
      const result = combat(pair, 'both')
      const triggered = result.log.filter((e) => e.bond?.name === pair.name)
      expect(triggered[0]?.round).toBe(1)
      expect(new Set(triggered.map((e) => e.round)).size).toBe(triggered.length)
      expect(combat(pair, 'alone').log.some((e) => e.bond)).toBe(false)
      expect(combat(pair, 'dead').log.some((e) => e.bond)).toBe(false)
      if (pair.rule === 'sight')
        expect(
          result.log.some(
            (e) => e.impact?.actual.includes('rear') || (e.kind === 'damage' && e.targetId === 'rear'),
          ),
        ).toBe(true)
      if (pair.rule === 'print')
        expect(result.log.some((e) => e.kind === 'dot' && e.targetId === 'adjacent' && e.amount > 0)).toBe(
          true,
        )
      if (pair.rule === 'command')
        expect(
          result.log.some(
            (e) => e.round === 1 && e.actorId === pair.members[1] && e.text.includes('「battle」'),
          ),
        ).toBe(true)
    })
  }
})

describe('固定种子换位与代表战', () => {
  function incoming(stage: number, rearSlot: number) {
    const encounter = stageEncounter(getStage(stage))
    const hero = makeHero('hanxin', {}, 1)
    const allies = buildAllyUnits([hero, makeHero('libai', {}, rearSlot)], ctx)
    for (const unit of allies) {
      assign(unit)
      unit.hp = unit.maxHp = 100000
    }
    const enemies = buildEnemyUnits(encounter.enemies, 1, 0, { slots: encounter.enemySlots })
    return simulateBattle(allies, enemies, ctx, ctx.seed)
  }
  it('同种子中列贯穿命中两人，移开后排只中一人；越阵反而需要站回援护列', () => {
    for (const [slot, expected] of [
      [4, ['hanxin', 'libai']],
      [3, ['hanxin']],
    ] as const) {
      const report = incoming(2, slot)
      expect(report.log.find((e) => e.impact?.scope === 'middleColumn')?.impact?.actual).toEqual(expected)
      expect(report.log.find((e) => e.kind === 'telegraph')?.telegraph).toMatchObject({
        column: 1,
        executeAtRound: 2,
      })
    }
    expect(incoming(3, 4).log.find((e) => e.impact?.scope === 'rear')?.impact?.actual).toEqual(['hanxin'])
    expect(incoming(3, 3).log.find((e) => e.impact?.scope === 'rear')?.impact?.actual).toEqual(['libai'])
    const foe = makeBattleUnit({ id: 'foe', side: 'enemy', slot: 1 })
    const front = makeBattleUnit({ id: 'front', slot: 1 })
    const back = makeBattleUnit({ id: 'back', slot: 4 })
    expect(gridTargets(foe, [front, back], 'enemy')).toEqual([front])
    front.slot = 0
    expect(gridTargets(foe, [front, back], 'enemy')).toEqual([back])
    foe.lockedColumn = 2
    expect(gridTargets(foe, [front, back], 'column')).toEqual([])
  })
  it('第 2 关裸装 Lv1 韩信与李白换一格，李白能活到终结技并获胜', () => {
    const stage = getStage(2)
    function challenge(slot: number) {
      return runBattle({
        allies: [makeHero('hanxin', { level: 1 }, 1), makeHero('libai', { level: 1 }, slot)],
        ...stageEncounter(stage), enemyScale: stage.enemyScale, ctx: { mode: 'pve', seed: 1 },
      })
    }
    const stacked = challenge(4)
    expect(stacked.log.find(e => e.kind === 'death' && e.targetId === 'libai')?.round).toBe(2)
    expect(stacked.win).toBe(false)
    const spread = challenge(3)
    expect(spread.log.find(e => e.impact?.scope === 'middleColumn')?.impact?.actual).toEqual(['hanxin'])
    expect(spread.log.find(e => e.kind === 'skill' && e.text.includes('「诗剑」'))?.round).toBe(4)
    expect(spread.win).toBe(true)
  })
  it('黄忠独自射击正面，伽利略先标定后才能越过前排', () => {
    function firstShot(paired: boolean) {
      const heroes = paired ? ['galileo', 'huangzhong'] : ['huangzhong']
      const allies = buildAllyUnits(
        heroes.map((id) => makeHero(id)),
        ctx,
      )
      if (paired) allies[0].stats.spd = 500
      const enemies = [0, 3].map((slot) =>
        makeBattleUnit({
          id: 'foe' + slot,
          side: 'enemy',
          slot,
          hp: 50000,
          maxHp: 50000,
          skills: [],
        }),
      )
      const report = simulateBattle(allies, enemies, ctx, ctx.seed)
      return report.log.find((e) => e.actorId === 'huangzhong' && e.kind === 'damage')?.targetId
    }
    expect(firstShot(false)).toBe('foe0')
    expect(firstShot(true)).toBe('foe3')
  })
  it('项羽在真实荒原巨影的护盾上触发追击', () => {
    const result = runBattle({
      allies: [makeHero('xiangyu', { level: 24 })],
      ...stageEncounter(getStage(31)),
      enemyScale: 1,
      ctx,
    })
    expect(result.log.some((e) => e.kind === 'followup' && e.targetId === 'boss_wasteland#0')).toBe(true)
  })
  it('真实战技完成蔡文姬削防、李白收割与转击', () => {
    const units = buildAllyUnits([makeHero('caiwenji'), makeHero('libai')], ctx)
    units[0].stats.spd = 300
    const foes = buildEnemyUnits(stageEncounter(getStage(3)).enemies, 1, 0, { slots: [0, 3] })
    foes[1].hp = 1
    const result = simulateBattle(units, foes, ctx, ctx.seed)
    expect(result.log.some((e) => e.kind === 'debuff' && e.targetId === foes[1].id)).toBe(true)
    expect(result.log.some((e) => e.kind === 'followup' && e.targetId === foes[0].id)).toBe(true)
  })
  it('毕昇的墨印在真实召唤关扩散，援军使用空格与独立序号', () => {
    const [unit] = buildAllyUnits([makeHero('bisheng')], ctx)
    unit.hp = unit.maxHp = 1000000
    const enemies = buildEnemyUnits(stageEncounter(getStage(62)).enemies, 8, 0)
    const report = simulateBattle([unit], enemies, ctx, ctx.seed)
    const summon = report.log.find((e) => e.kind === 'summon')
    expect(summon).toBeDefined()
    expect(
      report.log.some((e) => e.targetId === summon?.targetId && e.kind === 'dot' && e.amount > 0),
    ).toBe(true)
    expect(report.roster.find((u) => u.id === summon?.targetId)?.slot).not.toBe(enemies[0].slot)
  })
})

describe('36 对搭档使用名册中的实际技能联动', () => {
  for (const pair of PARTNERS) {
    it(pair.desc, () => {
      const allies = buildAllyUnits(
        pair.members.map((id, i) =>
          makeHero(id, { level: 1, star: 1 }, i === 0 ? 0 : pair.rule === 'encircle' ? 1 : 3),
        ),
        ctx,
      )
      const [front, back] = allies
      const enemy = makeBattleUnit({
        id: 'target',
        side: 'enemy',
        slot: 0,
        hp: 100000,
        maxHp: 100000,
        skills: [attack],
      })
      const reserves = makeBattleUnit({
        id: 'reserve',
        side: 'enemy',
        slot: pair.rule === 'ride' ? 3 : 1,
        hp: 100000,
        maxHp: 100000,
        skills: [],
      })
      enemy.stats.spd = 400
      enemy.stats.atk = 20
      for (const unit of allies) {
        unit.maxHp = 100000
        unit.hp = 20000
      }
      const foes = ['print', 'ride', 'sight'].includes(pair.rule) ? [enemy, reserves] : [enemy]
      if (pair.rule === 'ride') enemy.hp = 1
      if (pair.rule === 'break') enemy.shield = 1
      if (pair.rule === 'defend') front.shield = 1
      if (pair.rule === 'interrupt') assign(enemy, { ...attack, kind: 'battle', windUp: 1 })
      if (pair.rule === 'divert') assign(enemy, skill([{ type: 'damage', target: 'column', ratio: 1 }]))
      if (pair.rule === 'exploit')
        assign(enemy, skill([{ type: 'damage', target: 'allEnemies', ratio: 1 }]))
      if (pair.rule === 'aid') {
        for (const unit of [front, back])
          unit.statuses.push({ kind: 'dot', value: 1, turns: 4, sourceId: 'target' })
      }
      const result = simulateBattle(allies, foes, ctx, ctx.seed)
      expect(result.log.some((e) => e.bond?.name === pair.name)).toBe(true)
    })
  }
})
