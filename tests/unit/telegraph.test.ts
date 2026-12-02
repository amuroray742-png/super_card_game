/**
 * **敌方蓄力 / 预告 / 打断**（设计稿 §4 / §6）。
 *
 * 规则：
 * - 带 `windUp` 的技能**先蓄力 N 回合**再发动，期间发一条 `telegraph` 预告；
 * - 预告必须写清**作用范围**与**执行时点**（关卡详情页与战报同一份口径）；
 * - 蓄力期间被施加控制效果 ⇒ **取消**这次蓄力（`interrupt` 事件）。
 *
 * ⚠ 为什么必须单测：机制空转时战报与界面都「看起来正常」，
 *   `npm run balance` 只比战力数字，**看不出机制没跑**（历史教训同铁律 #18）。
 */
import { describe, expect, it } from 'vitest'
import { simulateBattle } from '../../src/core/systems/battle.ts'
import { describeEnemyMechanics, describeStageMechanics } from '../../src/core/systems/mechanics.ts'
import { ENEMY_INDEX, getEnemy } from '../../src/core/config/enemies.ts'
import { makeBattleUnit } from './helpers.ts'
import type { EnemyDef, SkillDef } from '../../src/core/model/types.ts'

describe('配置层：蓄力重击挂在真实敌人身上', () => {
  it('已登记敌人带预告重击', () => {
    const withWindUp = [...ENEMY_INDEX.values()].filter((e) =>
      e.skills.some((s) => (s.windUp ?? 0) > 0),
    )
    const ids = withWindUp.map((e) => e.id).sort()
    expect(ids).toEqual(['abyss_lurker', 'boss_abyss', 'boss_storm', 'dust_shade', 'ice_guard', 'spore_drake', 'star_shard', 'tide_construct', 'void_echo'])
  })

  it('预告技能都带作用范围与蓄力回合', () => {
    for (const enemy of ENEMY_INDEX.values()) {
      for (const skill of enemy.skills) {
        if ((skill.windUp ?? 0) <= 0) continue
        expect(skill.windUp).toBeGreaterThan(0)
        expect(['enemy', 'allEnemies', 'middleColumn', 'rear', 'column']).toContain(skill.target)
        expect(skill.effects[0].target).toBe(skill.target)
      }
    }
  })
})

describe('机制文案（关卡详情页与战报同一份口径）', () => {
  it('预告必须写明作用范围与执行时点', () => {
    const lines = describeEnemyMechanics(getEnemy('boss_storm'))
    expect(lines.length).toBeGreaterThan(0)
    const line = lines.find((l) => l.includes('落雷重击'))
    expect(line).toBeDefined()
    // 作用范围
    expect(line).toContain('单体')
    // 执行时点
    expect(line).toContain('2 回合')
    // 可被打断
    expect(line).toContain('打断')
  })

  it('群体预告写「全体敌人」', () => {
    const lines = describeEnemyMechanics(getEnemy('boss_abyss'))
    const line = lines.find((l) => l.includes('沉渊凝视'))
    expect(line).toBeDefined()
    expect(line).toContain('全体敌人')
  })

  it('没有机制 ⇒ 没有文案', () => {
    expect(describeEnemyMechanics(getEnemy('wanderer'))).toEqual([])
  })

  it('关卡汇总会去重', () => {
    const list: EnemyDef[] = [getEnemy('boss_storm'), getEnemy('boss_storm')]
    const lines = describeStageMechanics(list)
    expect(new Set(lines).size).toBe(lines.length)
  })
})

describe('战斗里的预告与打断', () => {
  const heavy: SkillDef = {
    id: 'windup_heavy',
    name: '重击',
    kind: 'battle',
    desc: '',
    ratio: 2,
    target: 'enemy',
    effects: [{ type: 'damage', ratio: 2, target: 'enemy' }],
    cooldown: 4,
    unlockStar: 1,
    unlockLevel: 1,
    windUp: 2,
    priority: 1,
  }

  const control: SkillDef = {
    id: 'control',
    name: '震慑',
    kind: 'battle',
    desc: '',
    ratio: 0,
    target: 'enemy',
    effects: [{ type: 'control', kind: 'stun', turns: 1, target: 'enemy' }],
    cooldown: 0,
    unlockStar: 1,
    unlockLevel: 1,
  }

  /** 蓄力怪（快）与一名沉默的我方单位。 */
  function scenario(withControl: boolean) {
    const hero = makeBattleUnit({
      id: 'a_hero',
      side: 'ally',
      slot: 3,
      name: '我方',
      skills: withControl ? [control] : [],
      stats: { atk: 100, def: 0, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    const foe = makeBattleUnit({
      id: 'foe#0',
      side: 'enemy',
      slot: 0,
      name: '蓄力怪',
      skills: [heavy],
      stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100000,
      maxHp: 100000,
    })
    return simulateBattle([hero], [foe], { mode: 'pve', seed: 5 }, 5)
  }

  it('蓄力开始 ⇒ 产生预告条目（含范围与执行时点）', () => {
    const result = scenario(false)
    const telegraph = result.log.find((e) => e.kind === 'telegraph')
    expect(telegraph).toBeDefined()
    expect(telegraph?.telegraph?.scope).toBe('enemy')
    expect(telegraph?.telegraph?.executeAtRound).toBe(telegraph!.round + 2)
    // 文案里也要写清范围与时点
    expect(telegraph?.text).toContain('单体敌人')
    expect(telegraph?.text).toContain(`第 ${telegraph!.round + 2} 回合发动`)
  })

  it('蓄力到点 ⇒ 按预告的回合发动', () => {
    const result = scenario(false)
    const telegraph = result.log.find((e) => e.kind === 'telegraph')!
    const release = result.log.find(
      (e) => e.kind === 'skill' && e.actorId === 'foe#0' && e.round === telegraph.telegraph!.executeAtRound,
    )
    expect(release).toBeDefined()
    expect(release?.text).toContain('重击')
  })

  it('蓄力期间被控制 ⇒ 蓄力取消（打断）', () => {
    const result = scenario(true)
    const interrupt = result.log.find((e) => e.kind === 'interrupt')
    expect(interrupt).toBeDefined()
    expect(interrupt?.actorId).toBe('a_hero')
    expect(interrupt?.targetId).toBe('foe#0')
    // 被打断后不再有「重击」发动
    const released = result.log.find((e) => e.kind === 'skill' && e.text.includes('重击'))
    expect(released).toBeUndefined()
  })

  it('没有控制手段 ⇒ 蓄力照常走到发动', () => {
    const result = scenario(false)
    expect(result.log.some((e) => e.kind === 'interrupt')).toBe(false)
    expect(result.log.some((e) => e.kind === 'skill' && e.text.includes('重击'))).toBe(true)
  })
})
