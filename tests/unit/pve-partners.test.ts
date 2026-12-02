import { describe, expect, it } from 'vitest'
import { HEROES, HERO_INDEX } from '../../src/core/config/heroes/index.ts'
import { PARTNERS, type PartnerDef } from '../../src/core/config/partners.ts'
import { getStage, stageEncounter } from '../../src/core/config/stages.ts'
import { ENEMIES } from '../../src/core/config/enemies.ts'
import { ENEMY_TRAITS } from '../../src/core/config/traits.ts'
import { PVE_TACTICS as P } from '../../src/core/config/economy.ts'
import {
  buildAllyUnits,
  buildEnemyUnits,
  runBattle,
  simulateBattle,
} from '../../src/core/systems/battle.ts'
import { gridTargets } from '../../src/core/systems/battle-grid.ts'
import { resolveGuardTarget } from '../../src/core/systems/traits.ts'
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

/**
 * **三条「空壳」羁绊的机制后果**（设计稿 `artifacts/bond-mechanics-fix.md`）。
 *
 * ⚠ 这三条规则此前**配置齐全、行为空转**：
 *   - 「相济」：全项目**没有任何玩法**给我方挂持续伤害 ⇒ `cleanse()` 永远返回 false
 *     ⇒ 羁绊条目都不会出现（实测 930 场真实战斗，友方身上的持续伤害条目 = 0）。
 *   - 「合围」：敌方**从不援护** ⇒ `denyNextGuard` 挂上了永远不会被读。
 *   - 「传令」：战技冷却 3 与终结技固定第 4 回合释放恰好重合
 *     ⇒ 传令到达时**没有冷却可忽略**。
 *
 * ⚠ 本组单测钉的是**机制后果**（不是「羁绊条目出现过」）：
 *   配置写对了 ≠ 行为真的发生（历史教训同铁律 #18 / #22 / #87）。
 */
describe('三条「空壳」羁绊的机制后果（真实 PvE 可观测）', () => {
  /**
   * 用**真实关卡 + 真实英灵 + 真实敌方配置**打一场。
   *
   * ⚠ 走 `runBattle`（存档 → 编队 → 战斗）而不是手工造单位：
   *   手工单位会绕开「敌方配置 ⇒ 敌方战技 ⇒ 我方真的带毒」这条链路。
   */
  function realBattle(
    team: readonly (readonly [string, number])[],
    stageId: number,
    level: number,
    seed: number,
  ) {
    const stage = getStage(stageId)
    const { enemies, enemySlots } = stageEncounter(stage)
    const allies = buildAllyUnits(
      team.map(([id, slot]) => makeHero(id, { level, star: 1, skillLevels: [1, 1, 1] }, slot)),
      ctx,
    )
    const foes = buildEnemyUnits(enemies, stage.enemyScale, 0, { slots: enemySlots })
    return simulateBattle(allies, foes, ctx, seed)
  }

  describe('相济：敌方持续伤害是真实前提，搭档真的会把它清掉', () => {
    // 敌方孢雾翼的毒雾（关 141「幽林·枯木 2」）
    const AID_TEAM = [
      ['fanli', 0],
      ['xianfuren', 1],
      ['zhangliang', 2],
      ['hanxin', 3],
      ['xiangyu', 4],
      ['libai', 5],
    ] as const
    const AID_STAGE = 141

    it('敌方配置里真的有持续伤害战技（给友方挂毒的引擎能力已存在）', () => {
      // 敌人里至少有一只会挂持续伤害，且战技的目标作用域落在**施法者的敌方**（我方）
      const withDot = ENEMIES.filter((e) =>
        e.skills.some((s) => s.effects.some((f) => f.type === 'dot')),
      )
      expect(withDot.length, '没有任何敌人会挂持续伤害 ⇒「相济」不可能触发').toBeGreaterThan(0)
      for (const enemy of withDot) {
        const dotSkill = enemy.skills.find((s) => s.effects.some((f) => f.type === 'dot'))!
        expect(dotSkill.kind, '持续伤害必须是主动战技（能被敌方选中释放）').toBe('battle')
        // ⚠ 目标作用域写 'weak'（相对施法者的敌方）⇒ 敌人放这个效果，命中的就是我方
        expect(dotSkill.target).toBe('weak')
        expect(dotSkill.effects.some((f) => f.type === 'dot' && f.target === 'weak')).toBe(true)
      }
    })

    it('真实战斗里我方真的带上持续伤害，且「相济」触发后被净化者当回合不再掉毒', () => {
      const allyIds = new Set<string>(AID_TEAM.map(([id]) => id))
      let bonds = 0
      for (const seed of [47, 3, 11, 29, 101]) {
        const result = realBattle(AID_TEAM, AID_STAGE, 80, seed)
        // 前提：我方身上真的带毒（敌方孢雾翼的毒雾）
        const poisoned = result.log.filter(
          (e) => e.kind === 'dot' && e.amount > 0 && allyIds.has(e.targetId ?? ''),
        )
        expect(poisoned.length, `第 ${seed} 个种子：我方一次都没中持续伤害`).toBeGreaterThan(0)
        // 后果：相济条目出现，且被净化者**净化当回合不再掉毒**（毒被清掉了）
        for (const bond of result.log.filter((e) => e.bond?.name === '相济')) {
          bonds++
          expect(bond.text).toContain('净化')
          const before = poisoned.filter(
            (d) => d.targetId === bond.targetId && d.round < bond.round,
          )
          expect(before.length, '相济的前提是被支援者身上带着持续伤害').toBeGreaterThan(0)
          expect(
            poisoned.filter((d) => d.targetId === bond.targetId && d.round === bond.round),
            '相济净化之后，被净化者当回合不该再掉持续伤害',
          ).toHaveLength(0)
        }
      }
      expect(bonds, '「相济」在这几个种子下必须真的触发').toBeGreaterThan(0)
    })

    it('没有搭档时毒照样上、支援照样发生，但零羁绊条目', () => {
      const solo = [
        ['fanli', 0],
        ['sunwu', 1],
        ['nangdengel', 2],
        ['jeannedarc', 3],
        ['zhangliang', 4],
        ['hanxin', 5],
      ] as const
      const allyIds = new Set<string>(solo.map(([id]) => id))
      for (const seed of [47, 3, 11]) {
        const result = realBattle(solo, AID_STAGE, 80, seed)
        // 反例必须证明「前置真的发生」——否则「没触发」证明不了任何事
        expect(
          result.log.filter((e) => e.kind === 'dot' && e.amount > 0 && allyIds.has(e.targetId ?? ''))
            .length,
          '没有搭档时，敌方那层毒雾照样会挂上来',
        ).toBeGreaterThan(0)
        expect(
          result.log.filter((e) => e.kind === 'heal' && e.actorId === 'fanli' && e.amount > 0).length,
          '没有搭档时，支援者照样会治疗队友',
        ).toBeGreaterThan(0)
        expect(result.log.filter((e) => e.bond?.name === '相济')).toHaveLength(0)
      }
    })
  })

  describe('合围：敌方真的会援护，被封住时战报点名', () => {
    const ENC_STAGE = 189
    const ENC_TEAM = [
      ['hanxin', 0],
      ['zhangliang', 1],
      ['banchao', 2],
      ['nangdengel', 3],
      ['libai', 4],
      ['zhugeliang', 5],
    ] as const

    it('第 189 关的敌方布局是「前排 + 同列后排」（敌方援护的前提）', () => {
      const { enemySlots, enemies } = stageEncounter(getStage(ENC_STAGE))
      expect(enemySlots, '关卡布局必须有一只敌人在后排').toContain(4)
      const front = enemySlots.find((s) => s < 3)!
      expect(front % 3, '前排与后排必须同列才能互相援护').toBe(4 % 3)
      // 援护者还得有「同列相护」特长或 cover 技能
      const guarders = enemies.filter(
        (e, i) => enemySlots[i] < 3 && (e.trait?.kind === 'columnGuard' || e.skills.some((s) => s.id === 'cover')),
      )
      expect(guarders.length, '前排必须有一只带援护能力的敌人').toBeGreaterThan(0)
    })

    it('敌方援护真的发生（没有合围时照常替同列后排挡刀）', () => {
      const solo = [
        ['hanxin', 0],
        ['banchao', 1],
        ['nangdengel', 2],
        ['libai', 3],
        ['zhugeliang', 4],
        ['xiangyu', 5],
      ] as const
      for (const seed of [47, 3, 11]) {
        const result = realBattle(solo, ENC_STAGE, 150, seed)
        expect(
          result.log.filter((e) => e.kind === 'guard').length,
          `第 ${seed} 个种子：敌方一次都没援护 ⇒ 这条用例是空转`,
        ).toBeGreaterThan(0)
      }
    })

    it('合围封住敌方援护 ⇒ 战报点名被封者，且敌方一次都没援护成功', () => {
      for (const seed of [47, 3, 11, 29]) {
        const result = realBattle(ENC_TEAM, ENC_STAGE, 150, seed)
        const bonds = result.log.filter((e) => e.bond?.name === '合围')
        expect(bonds.length, `第 ${seed} 个种子：「合围」没有触发`).toBeGreaterThan(0)
        // 后果：被封住的那次援护必须**留痕**（点名是谁没能挡下）
        const denied = result.log.filter((e) => e.text.includes('援护被封住'))
        expect(denied.length, `第 ${seed} 个种子：没有任何援护被封住`).toBeGreaterThan(0)
        // 被封的应当就是被围的那只敌人
        for (const d of denied) {
          expect(bonds.some((b) => b.targetId === d.actorId), '被封住援护的应当就是被围的那只敌人').toBe(
            true,
          )
        }
        // ⇒ 援护既然被封，敌方这局就不该再援护成功
        expect(
          result.log.filter((e) => e.kind === 'guard'),
          `第 ${seed} 个种子：「合围」生效时敌方不该再援护成功`,
        ).toHaveLength(0)
      }
    })

    it('resolveGuardTarget：被「合围」封住时把被封者报回去，且同列别的援护者仍可顶上', () => {
      // 敌方前排援护者（带同列相护）+ 敌方后排被保护者 + 我方打手
      const denied = makeBattleUnit({
        id: 'foe_guard',
        side: 'enemy',
        slot: 1, // 前排中列
        name: '冻岩守卫',
        trait: ENEMY_TRAITS.ice_guard,
        skills: [],
      })
      const back = makeBattleUnit({
        id: 'foe_back',
        side: 'enemy',
        slot: 4, // 后排中列 ⇒ 与前排同列
        name: '霜寂幽影',
        skills: [],
      })
      const foe = makeBattleUnit({
        id: 'ally_foe',
        side: 'ally',
        slot: 0,
        name: '打手',
        skills: [],
      })
      // ① 正常情况 ⇒ 援护成立
      expect(resolveGuardTarget([denied, back, foe], foe, back).guard?.id).toBe('foe_guard')
      // ② 被「合围」封住 ⇒ 援护不成立，但**被封者要被报回去**（供战报留痕）
      denied.denyNextGuard = true
      const sealed = resolveGuardTarget([denied, back, foe], foe, back)
      expect(sealed.guard, '被封住的那一次援护不该成立').toBeNull()
      expect(sealed.denied?.id, '被封住的援护者必须被报回去').toBe('foe_guard')
      expect(sealed.target.id, '被封住时伤害仍落在原目标身上').toBe('foe_back')
      // ③ 封住的是**那一个单位** ⇒ 同列别的援护者仍可顶上（语义不变）
      denied.denyNextGuard = false
      const other = makeBattleUnit({
        id: 'foe_guard2',
        side: 'enemy',
        slot: 1,
        name: '另一个守卫',
        trait: ENEMY_TRAITS.ice_guard,
        skills: [],
      })
      other.denyNextGuard = true
      const replaced = resolveGuardTarget([other, denied, back, foe], foe, back)
      expect(replaced.guard?.id, '同列别的援护者仍可顶上').toBe('foe_guard')
    })
  })

  describe('传令：搭档战技冷却真的还在，「无视冷却」真的发生', () => {
    it('传令搭档的战技冷却比通用战技长（否则「忽略冷却」无冷却可忽略）', () => {
      const commandIds = new Set(
        PARTNERS.filter((p) => p.rule === 'command').flatMap((p) => [...p.members]),
      )
      expect(commandIds.size, '名单必须从 partners.ts 推导，不能硬编码').toBeGreaterThan(0)
      for (const id of commandIds) {
        const battleSkill = HERO_INDEX.get(id)!.skills.find((s) => s.kind === 'battle')!
        expect(battleSkill.cooldown, `${id} 的战技冷却`).toBe(P.commandCooldown)
      }
      // 其余英灵仍是通用冷却
      const other = HEROES.find((h) => !commandIds.has(h.id))!
      const otherSkill = other.skills.find((s) => s.kind === 'battle')!
      expect(otherSkill.cooldown, '非传令搭档的战技冷却不应被改').toBe(P.cooldown)
      // ⚠ 这条规则的**根因**：冷却必须比通用值长，否则传令到达时冷却已到期
      expect(P.commandCooldown, '传令冷却必须大于通用冷却').toBeGreaterThan(P.cooldown)
    })

    it('真实战斗里传令落下时冷却确实还在 ⇒ 战报出现「无视冷却施展」', () => {
      const team = [
        ['shangyang', 0],
        ['likui', 1],
        ['zhangliang', 2],
        ['hanxin', 3],
        ['nangdengel', 4],
        ['libai', 5],
      ] as const
      for (const seed of [47, 3, 11]) {
        const result = realBattle(team, 124, 150, seed)
        const bonds = result.log.filter((e) => e.bond?.name === '传令')
        expect(bonds.length, `第 ${seed} 个种子：「传令」没有触发`).toBeGreaterThan(0)
        // 后果：搭档**真的绕过了冷却**（战报点名）
        const bypassed = result.log.filter((e) => e.text.includes('无视冷却施展'))
        expect(bypassed.length, `第 ${seed} 个种子：传令没有让搭档无视冷却`).toBeGreaterThan(0)
        // 无视冷却的那一记必须发生在传令**之后**，且主角就是被传令的那位
        for (const b of bypassed) {
          const bond = bonds.find((x) => x.round <= b.round && x.bond!.partner === b.actorId)
          expect(bond, '「无视冷却施展」必须跟在对应的传令之后').toBeTruthy()
        }
      }
    })
  })
})
