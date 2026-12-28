import { describe, expect, it } from 'vitest'
import { HEROES, getHero } from '../../src/core/config/heroes/index.ts'
import { PARTNERS, type PartnerDef } from '../../src/core/config/partners.ts'
import { getStage, stageEncounter } from '../../src/core/config/stages.ts'
import { ARCHETYPE_PARTNER } from '../../src/core/config/economy.ts'
import { heroArchetypes } from '../../src/core/systems/archetype.ts'
import {
  buildAllyUnits,
  buildEnemyUnits,
  runBattle,
  simulateBattle,
} from '../../src/core/systems/battle.ts'
import { gridTargets } from '../../src/core/systems/battle-grid.ts'
import { makeBattleUnit, makeHero } from './helpers.ts'
import type { ArchetypeId, BattleUnit, SkillDef, SkillEffect } from '../../src/core/model/types.ts'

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
/** 会留下各流派状态的战技 */
const MAKE: Record<ArchetypeId, SkillEffect> = {
  designate: { type: 'designate', target: 'enemy' },
  dot: { type: 'dot', kind: 'burn', target: 'enemy', turns: 3, ratio: 0.2 },
  stun: { type: 'control', kind: 'stun', target: 'enemy', turns: 1 },
  shield: { type: 'shield', target: 'ally', ratio: 0.3 },
}
/** 一人先制造，另一人再出手。辅助搭档则是一人先治疗。 */
function squad({ rule, members }: PartnerDef) {
  const first = rule === 'support' ? members[0] : members.find((id) => heroArchetypes(getHero(id)).makes.includes(rule))!
  const second = members.find((id) => id !== first)!
  const giver = makeBattleUnit({ id: first, slot: 0, hp: 5000, maxHp: 5000 })
  assign(giver, skill([rule === 'support' ? { type: 'heal', target: 'ally', ratio: 0.1 } : MAKE[rule]]))
  if (rule !== 'support') giver.makes = [rule]
  giver.stats.spd = 200
  const taker = makeBattleUnit({ id: second, slot: 1, hp: 4000, maxHp: 5000, skills: [attack] })
  if (rule !== 'support') taker.detonates = [rule]
  taker.stats.spd = 190
  return [giver, taker]
}
const target = (extra: Partial<BattleUnit> = {}) =>
  makeBattleUnit({ id: 'enemy', side: 'enemy', slot: 0, hp: 1e6, maxHp: 1e6, skills: [], ...extra })
const fight = (allies: BattleUnit[], foes = [target()]) => simulateBattle(allies, foes, ctx, ctx.seed).log
const pairOf = (rule: PartnerDef['rule']) => PARTNERS.find((p) => p.rule === rule)!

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
  it('流派搭档一人制造、一人利用，规则与人数对得上', () => {
    const count = (rule: string) => PARTNERS.filter((p) => p.rule === rule).length
    expect(['designate', 'dot', 'stun', 'shield', 'support'].map(count)).toEqual([8, 6, 7, 8, 7])
    for (const { rule, members, desc } of PARTNERS) {
      if (rule === 'support') continue
      const roles = members.map((id) => heroArchetypes(getHero(id)))
      expect(roles.some((r, i) => r.makes.includes(rule) && roles[1 - i].uses.includes(rule)), desc).toBe(true)
    }
  })
  for (const pair of PARTNERS) {
    it(pair.desc + ' · 两人在场才触发，每回合至多一次', () => {
      const triggered = fight(squad(pair)).filter((e) => e.bond)
      expect(triggered[0]).toMatchObject({ round: 1, bond: { name: pair.name } })
      expect(new Set(triggered.map((e) => e.round)).size).toBe(triggered.length)
      expect(fight(squad(pair).slice(0, 1)).some((e) => e.bond)).toBe(false)
      const fallen = squad(pair)
      Object.assign(fallen[1], { alive: false, hp: 0 })
      expect(fight(fallen).some((e) => e.bond)).toBe(false)
    })
  }
})

describe('五条搭档规则的后果', () => {
  const first = (rule: PartnerDef['rule']) => {
    const [giver, taker] = squad(pairOf(rule))
    const log = fight([giver, taker]).filter((e) => e.round === 1)
    const at = log.findIndex((e) => e.bond)
    return { giver, taker, log, bond: log[at], after: log.slice(at + 1) }
  }
  it('标定：引爆的人立刻再补一击', () => {
    const { taker, bond, after } = first('designate')
    expect(bond.bond).toMatchObject({ initiator: taker.id })
    expect(after[0]).toMatchObject({ kind: 'damage', actorId: taker.id, targetId: 'enemy' })
    expect(after[0].detonate).toBeUndefined()
  })
  it('灼毒：引爆后敌人防御降低，下一次受伤更重', () => {
    const armored = () => {
      const foe = target()
      foe.stats.def = 400
      return foe
    }
    const hits = (allies: BattleUnit[]) =>
      fight(allies, [armored()])
        .filter((e) => e.kind === 'damage' && !e.detonate && e.actorId === allies[1].id && !e.crit)
        .map((e) => e.amount)
    const linked = hits(squad(pairOf('dot')))
    const stranger = squad(pairOf('dot'))
    stranger[0].id = 'stranger'
    // 同样的两人，换掉其中一个的身份就没有搭档效果
    expect(linked[1] / linked[0]).toBeGreaterThan((hits(stranger)[1] / hits(stranger)[0]) * 1.1)
  })
  it('震慑：两人各得蓄力，搭档那份写进战报', () => {
    const { giver, taker, bond, log } = first('stun')
    expect(bond.chargeGain).toEqual({ id: giver.id, cur: ARCHETYPE_PARTNER.CHARGE, max: giver.chargeMax })
    expect(log.find((e) => e.kind === 'skill' && e.actorId === taker.id)?.charge?.cur).toBe(ARCHETYPE_PARTNER.CHARGE)
  })
  it('护盾：引爆用掉的盾立刻补上，下回合还能引爆', () => {
    const { giver, taker, after } = first('shield')
    expect(after[0]).toMatchObject({
      kind: 'shield',
      actorId: giver.id,
      targetId: taker.id,
      amount: Math.round(giver.maxHp * ARCHETYPE_PARTNER.SHIELD),
    })
  })
  it('通用辅助：帮到队友后鼓舞攻击最高的人，只顾自己不算', () => {
    const { bond, taker } = first('support')
    expect(bond.targetId).toBe(bond.text.includes(`鼓舞${taker.name}`) ? taker.id : bond.actorId)
    const [giver, other] = squad(pairOf('support'))
    assign(giver, skill([{ type: 'shield', target: 'self', ratio: 0.1 }]))
    expect(fight([giver, other]).some((e) => e.bond)).toBe(false)
  })
  it('搭档留下的状态优先留给搭档，别的利用者不抢', () => {
    const [giver, taker] = squad(pairOf('designate'))
    const rival = makeBattleUnit({ id: 'rival', slot: 2, skills: [attack], detonates: ['designate'] })
    rival.stats.spd = 195
    const log = fight([giver, taker, rival]).filter((e) => e.round === 1 && e.detonate)
    expect(log[0].actorId).toBe(taker.id)
    // 搭档不在时，别人照常引爆
    expect(fight([squad(pairOf('designate'))[0], rival]).find((e) => e.detonate)?.actorId).toBe('rival')
  })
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
        ...stageEncounter(stage), enemyScale: stage.enemyScale, ctx: { mode: 'pve', seed: 5 },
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
        pair.members.map((id, i) => makeHero(id, { level: 1, star: 1 }, i * 3)),
        ctx,
      )
      for (const unit of allies) {
        unit.maxHp = 100000
        unit.hp = 60000
      }
      const foe = target({ skills: [{ ...attack, kind: 'battle', windUp: 1 }] })
      foe.stats.atk = 20
      expect(fight(allies, [foe]).some((e) => e.bond?.name === pair.name)).toBe(true)
    })
  }
})

describe('敌人的持续伤害与援护在真实关卡里会发生', () => {
  function realBattle(team: readonly string[], stageId: number, level: number, seed: number) {
    const stage = getStage(stageId)
    const { enemies, enemySlots } = stageEncounter(stage)
    const allies = buildAllyUnits(
      team.map((id, slot) => makeHero(id, { level, star: 1, skillLevels: [1, 1, 1] }, slot)),
      ctx,
    )
    return simulateBattle(allies, buildEnemyUnits(enemies, stage.enemyScale, 0, { slots: enemySlots }), ctx, seed).log
  }
  it('第 141 关的毒雾会落到我方身上', () => {
    const team = ['fanli', 'sunwu', 'nangdengel', 'jeannedarc', 'zhangliang', 'hanxin']
    for (const seed of [47, 3, 11]) {
      const log = realBattle(team, 141, 80, seed)
      expect(log.some((e) => e.kind === 'dot' && e.amount > 0 && team.includes(e.targetId))).toBe(true)
    }
  })
  it('第 189 关前排的守卫会替同列后排挡刀', () => {
    const team = ['hanxin', 'banchao', 'nangdengel', 'libai', 'zhugeliang', 'xiangyu']
    for (const seed of [47, 3, 11]) {
      expect(realBattle(team, 189, 150, seed).some((e) => e.kind === 'guard')).toBe(true)
    }
  })
})
