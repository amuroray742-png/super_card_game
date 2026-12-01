/**
 * **逐效果目标解析**（设计稿 §2）。
 *
 * ⚠ 为什么必须单测（历史教训）：
 *   旧的目标选择函数**完全忽略** `target` ⇒ 声明「横扫全体敌人」的技能
 *   实际只打中一个。这类缺陷在配置层看不出任何异常（目标字段写得对），
 *   只有真跑一场战斗、核对「这一击打到了几个敌人」才暴露。
 *
 * 规则：
 * - **每个效果自己声明目标**（`SkillEffect.target`），逐效果选人；
 * - 技能级的 `SkillDef.target` 只是**展示口径**，复合技必须逐效果选人；
 * - BOSS 存活时，我方**单体**攻击锁定 BOSS（否则援军会一直抢走集火注意力）。
 */
import { describe, expect, it } from 'vitest'
import { simulateBattle } from '../../src/core/systems/battle.ts'
import { makeBattleUnit } from './helpers.ts'
import type { SkillDef } from '../../src/core/model/types.ts'

/** 单体普攻（默认测试用）。 */
const singleAttack: SkillDef = {
  id: 'atk_single',
  name: '扑击',
  kind: 'normal',
  desc: '测试用单体攻击。',
  ratio: 1,
  target: 'enemy',
  effects: [{ type: 'damage', ratio: 1, target: 'enemy' }],
  cooldown: 0,
  unlockStar: 1,
  unlockLevel: 1,
}

/** 打不动的敌人（当靶子用）。 */
function dummy(id: string, side: 'ally' | 'enemy', hp = 1_000_000, spd = 10): ReturnType<typeof makeBattleUnit> {
  return makeBattleUnit({
    id,
    side,
    slot: side === 'ally' ? 0 : 0,
    name: id,
    skills: [singleAttack],
    stats: { atk: 0, def: 0, hp, spd, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
    hp,
    maxHp: hp,
  })
}

describe('逐效果目标解析', () => {
  it('群体伤害效果打中**所有**敌人', () => {
    const aoe: SkillDef = {
      ...singleAttack,
      id: 'atk_aoe',
      name: '横扫',
      kind: 'battle',
      target: 'allEnemies',
      effects: [{ type: 'damage', ratio: 1, target: 'allEnemies' }],
    }
    const attacker = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '攻方',
      skills: [aoe],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foes = [dummy('foe#0', 'enemy'), dummy('foe#1', 'enemy'), dummy('foe#2', 'enemy')]
    const result = simulateBattle([attacker], foes, { mode: 'pve', seed: 7 }, 7)

    const hit = new Set(
      result.log
        .filter((e) => e.kind === 'damage' && e.actorId === 'a_hero')
        .map((e) => e.targetId),
    )
    expect(hit.size).toBe(3)
    expect([...hit].sort()).toEqual(['foe#0', 'foe#1', 'foe#2'])
  })

  it('**技能级目标与效果级目标不一致时，以效果级为准**', () => {
    // 技能级写着单体（展示口径），效果级写着全体 ⇒ 必须打全体。
    // 旧实现只看技能级 ⇒ 只打一个（这正是「横扫只打中一个」那个 bug 的形态）。
    const mismatch: SkillDef = {
      ...singleAttack,
      id: 'atk_mismatch',
      name: '口径不一致',
      kind: 'battle',
      target: 'enemy',
      effects: [{ type: 'damage', ratio: 1, target: 'allEnemies' }],
    }
    const attacker = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '攻方',
      skills: [mismatch],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foes = [dummy('foe#0', 'enemy'), dummy('foe#1', 'enemy')]
    const result = simulateBattle([attacker], foes, { mode: 'pve', seed: 11 }, 11)

    const hit = new Set(
      result.log
        .filter((e) => e.kind === 'damage' && e.actorId === 'a_hero')
        .map((e) => e.targetId),
    )
    expect(hit.size).toBe(2)
  })

  it('单体伤害只打一个敌人', () => {
    const attacker = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '攻方',
      skills: [singleAttack],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foes = [dummy('foe#0', 'enemy'), dummy('foe#1', 'enemy'), dummy('foe#2', 'enemy')]
    const result = simulateBattle([attacker], foes, { mode: 'pve', seed: 13 }, 13)

    const firstTurnHits = result.log.filter(
      (e) => e.kind === 'damage' && e.actorId === 'a_hero' && e.round === 1,
    )
    expect(firstTurnHits.length).toBe(1)
  })

  it('自身增益只作用在自己身上', () => {
    const selfBuff: SkillDef = {
      ...singleAttack,
      id: 'buff_self',
      name: '振作',
      kind: 'battle',
      target: 'self',
      effects: [{ type: 'buff', stat: 'atk', value: 0.2, turns: 2, target: 'self' }],
    }
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '主角',
      skills: [selfBuff],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const mate = makeBattleUnit({
      id: 'a_mate',
      side: 'ally',
      slot: 3,
      name: '队友',
      skills: [singleAttack],
      stats: { atk: 100, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const result = simulateBattle([hero, mate], [dummy('foe#0', 'enemy')], { mode: 'pve', seed: 17 }, 17)

    const buffs = result.log.filter((e) => e.kind === 'buff' && e.actorId === 'a_hero')
    expect(buffs.length).toBeGreaterThan(0)
    expect(buffs.every((b) => b.targetId === 'a_hero')).toBe(true)
  })

  it('全体友方增益作用在**每一个**友方身上', () => {
    const allBuff: SkillDef = {
      ...singleAttack,
      id: 'buff_all',
      name: '整军',
      kind: 'battle',
      target: 'allAllies',
      effects: [{ type: 'buff', stat: 'atk', value: 0.2, turns: 2, target: 'allAllies' }],
    }
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '统帅',
      skills: [allBuff],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const mate = makeBattleUnit({
      id: 'a_mate',
      side: 'ally',
      slot: 3,
      name: '队友',
      skills: [singleAttack],
      stats: { atk: 100, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const result = simulateBattle([hero, mate], [dummy('foe#0', 'enemy')], { mode: 'pve', seed: 19 }, 19)

    const targets = new Set(
      result.log
        .filter((e) => e.kind === 'buff' && e.actorId === 'a_hero')
        .map((e) => e.targetId),
    )
    expect(targets.has('a_hero')).toBe(true)
    expect(targets.has('a_mate')).toBe(true)
  })
})

describe('BOSS 锁定（单体攻击不许绕开 BOSS）', () => {
  it('BOSS 存活时，单体攻击锁定 BOSS（哪怕小怪血更低）', () => {
    // 召唤型 BOSS 的援军血量必然低于 BOSS ⇒ 若还按「集火最低血」，
    // 队伍会永远打小怪 ⇒ BOSS 永远不死 ⇒ 召唤机制变成活门。
    const attacker = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 0,
      name: '攻方',
      skills: [singleAttack],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const boss = makeBattleUnit({
      id: 'boss#0',
      side: 'enemy',
      slot: 0,
      name: 'BOSS',
      skills: [singleAttack],
      stats: { atk: 0, def: 0, hp: 100000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
      bossMechanic: { type: 'enrage', threshold: 0.3, atkBonus: 0.5 },
    })
    const minion = makeBattleUnit({
      id: 'foe#1',
      side: 'enemy',
      slot: 1,
      name: '援军',
      skills: [singleAttack],
      stats: { atk: 0, def: 0, hp: 500, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 500,
      maxHp: 500,
    })
    const result = simulateBattle([attacker], [boss, minion], { mode: 'pve', seed: 23 }, 23)

    const firstTurn = result.log.filter(
      (e) => e.kind === 'damage' && e.actorId === 'a_hero' && e.round === 1,
    )
    expect(firstTurn.length).toBeGreaterThan(0)
    expect(firstTurn.every((e) => e.targetId === 'boss#0')).toBe(true)
  })
})
