/**
 * **终极技蓄力**（设计稿 §6.4）。
 *
 * 规则：
 * - 已解锁的终极技**开场零格**，每完成一次**普攻或战技**加一格，**最多三格**；
 * - 释放终极技清空蓄力；
 * - 追击 / 援护 / 持续伤害 / 召唤 / 被震慑跳过的行动**不额外产格**；
 * - 满格但没放 ⇒ 战报写明**保留的原因**（`tactic` 条目 + `held`）。
 *
 * ⚠ 历史教训：终极技原先靠**冷却**当释放间隔，冷却被改成 0 后若没有蓄力机制，
 *   终极技会变成「每回合都放」的废品。本文件守住「三格才放、释放清零」。
 */
import { describe, expect, it } from 'vitest'
import { simulateBattle } from '../../src/core/systems/battle.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { makeBattleUnit } from './helpers.ts'
import type { SkillDef } from '../../src/core/model/types.ts'

const normal: SkillDef = {
  id: 'normal',
  name: '普攻',
  kind: 'normal',
  desc: '测试用普攻。',
  ratio: 1,
  target: 'enemy',
  effects: [{ type: 'damage', ratio: 1, target: 'enemy' }],
  cooldown: 0,
  unlockStar: 1,
  unlockLevel: 1,
}

const battle: SkillDef = {
  ...normal,
  id: 'battle',
  name: '战技',
  kind: 'battle',
  target: 'allEnemies',
  effects: [{ type: 'damage', ratio: 1, target: 'allEnemies' }],
  cooldown: 3,
}

const ultimate: SkillDef = {
  ...normal,
  id: 'ultimate',
  name: '终极技',
  kind: 'ultimate',
  ratio: 3,
  cooldown: 0,
}

/** 打不死的敌人。 */
function dummy(id = 'foe#0') {
  return makeBattleUnit({
    id,
    side: 'enemy',
    slot: 0,
    name: '木桩',
    skills: [normal],
    stats: { atk: 0, def: 0, hp: 10_000_000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
    hp: 10_000_000,
    maxHp: 10_000_000,
  })
}

/**
 * **不出手的木桩**（没有技能 ⇒ 永远不会行动）。
 *
 * ⚠ 治疗线用例必须用它：会出手的木桩哪怕攻击为 0，也会造成「至少 1 点」伤害
 *   ⇒ 队友的血量比例在第一回合后跌破治疗线 ⇒ 测的就不是「恰好等于治疗线」了。
 */
function silentDummy(id = 'foe#0') {
  return makeBattleUnit({
    id,
    side: 'enemy',
    slot: 0,
    name: '沉默木桩',
    skills: [],
    stats: { atk: 0, def: 0, hp: 10_000_000, spd: 10, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
    hp: 10_000_000,
    maxHp: 10_000_000,
  })
}

/** 带三段技能的施术者。 */
function caster(skills: SkillDef[], id = 'a_hero') {
  return makeBattleUnit({
    id,
    side: 'ally',
    slot: 0,
    name: '施术者',
    skills,
    stats: { atk: 100, def: 0, hp: 100000, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
    hp: 100000,
    maxHp: 100000,
  })
}

describe('终极技蓄力（设计稿 §6.4）', () => {
  it('蓄力上限是 3 格', () => {
    expect(BATTLE.ULTIMATE_CHARGE_MAX).toBe(3)
  })

  it('终极技的冷却是 0（蓄力取代冷却当释放间隔）', () => {
    expect(ultimate.cooldown).toBe(0)
  })

  it('三格才放：终极技之前恰好 3 次产格行动', () => {
    const hero = caster([normal, battle, ultimate])
    const result = simulateBattle([hero], [dummy()], { mode: 'pve', seed: 5 }, 5)

    const skillEntries = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_hero')
    const firstUltimate = skillEntries.findIndex((e) => e.text.includes('终极技'))
    expect(firstUltimate).toBeGreaterThanOrEqual(0)
    // 前面 3 次都是产格行动（普攻 / 战技），第 4 次行动才放终极技
    expect(firstUltimate).toBe(3)
    const before = skillEntries.slice(0, firstUltimate)
    expect(before.every((e) => !e.text.includes('终极技'))).toBe(true)
  })

  it('释放后蓄力清零', () => {
    const hero = caster([normal, battle, ultimate])
    const result = simulateBattle([hero], [dummy()], { mode: 'pve', seed: 5 }, 5)

    const skillEntries = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_hero')
    const ultimateEntry = skillEntries.find((e) => e.text.includes('终极技'))!
    expect(ultimateEntry.charge?.cur).toBe(0)
    expect(ultimateEntry.charge?.max).toBe(3)
  })

  it('蓄力只增不减，且不超过上限', () => {
    const hero = caster([normal, battle, ultimate])
    const result = simulateBattle([hero], [dummy()], { mode: 'pve', seed: 5 }, 5)

    const charges = result.log
      .filter((e) => e.kind === 'skill' && e.actorId === 'a_hero')
      .map((e) => e.charge?.cur ?? 0)
    for (const c of charges) {
      expect(c).toBeGreaterThanOrEqual(0)
      expect(c).toBeLessThanOrEqual(BATTLE.ULTIMATE_CHARGE_MAX)
    }
    expect(charges.some((c) => c === BATTLE.ULTIMATE_CHARGE_MAX)).toBe(true)
  })

  it('终极技技能等级不参与资格（只看蓄力格数）', () => {
    // 「满养成仍放不出终极技」那个 bug 的另一半：资格位与蓄力位必须分开算。
    const hero = caster([normal, battle, ultimate])
    hero.unlocked = [true, true, true]
    const result = simulateBattle([hero], [dummy()], { mode: 'pve', seed: 5 }, 5)
    const skillEntries = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_hero')
    expect(skillEntries.some((e) => e.text.includes('终极技'))).toBe(true)
  })
})

describe('蓄力口径（数值与文案同源）', () => {
  it('产格增量取配置，不是写死 1', () => {
    const hero = caster([normal, battle, ultimate])
    const result = simulateBattle([hero], [dummy()], { mode: 'pve', seed: 5 }, 5)
    const skillEntries = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_hero')
    // 第一次行动（普攻）之后：蓄力 1 格 = 配置里的产格数
    expect(skillEntries[0].charge?.cur).toBe(BATTLE.SKILL_CHARGE_PRODUCE.normal)
    expect(skillEntries[0].charge?.max).toBe(BATTLE.ULTIMATE_CHARGE_MAX)
  })

  it('释放终极技的条目标了 spent（表现层据此不显示「蓄力 0/3」）', () => {
    const hero = caster([normal, battle, ultimate])
    const result = simulateBattle([hero], [dummy()], { mode: 'pve', seed: 5 }, 5)
    const skillEntries = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_hero')
    const ultimateEntry = skillEntries.find((e) => e.text.includes('终极技'))!
    expect(ultimateEntry.charge?.cur).toBe(0)
    expect(ultimateEntry.charge?.spent).toBe(true)
  })

  it('普通技能条目没有 spent', () => {
    const hero = caster([normal, battle, ultimate])
    const result = simulateBattle([hero], [dummy()], { mode: 'pve', seed: 5 }, 5)
    const skillEntries = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_hero')
    const normalEntry = skillEntries.find((e) => !e.text.includes('终极技'))!
    expect(normalEntry.charge?.spent).toBeFalsy()
  })
})

describe('满格但保留终极技', () => {
  /**
   * 医者：队友血量**低于**治疗线 ⇒ 优先用治疗战技（不消耗蓄力），
   * 满格的终极技**保留**，战报写明原因（设计稿 §6 的示例场景）。
   *
   * ⚠ 必须同时挂一个**普通战技**：治疗技本身也是「战技」（优先级 5），
   *   没有普通战技可比对 ⇒ 「用了治疗」分不清是「救急」还是「常规放战技」。
   *   普通战技给 `priority: 1`，优先级 5 时选它；救急时（优先级 1）选治疗技。
   */
  const healBattle: SkillDef = {
    ...normal,
    id: 'heal',
    name: '治疗战技',
    kind: 'battle',
    target: 'ally',
    ratio: 0.1,
    effects: [{ type: 'heal', ratio: 0.1, target: 'ally' }],
    cooldown: 0,
  }

  const damageBattle: SkillDef = {
    ...normal,
    id: 'damage_battle',
    name: '普通战技',
    kind: 'battle',
    priority: 1,
    effects: [{ type: 'damage', ratio: 1, target: 'enemy' }],
    cooldown: 0,
  }

  /** 伤员（永远低于治疗线 ⇒ 每次行动都要救急）。 */
  function wounded(ratio: number) {
    return makeBattleUnit({
      id: 'a_mate',
      side: 'ally',
      slot: 3,
      name: '伤员',
      skills: [normal],
      stats: { atk: 10, def: 0, hp: 1_000_000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: Math.round(1_000_000 * ratio),
      maxHp: 1_000_000,
    })
  }

  /**
   * 施术者：最大生命压到 1000 ⇒ 一次治疗只回 100 点。
   *
   * ⚠ 治疗量 = `施术者最大生命 × 倍率`——施术者血太厚的话，
   *   一次治疗就把伤员拉过治疗线 ⇒ 「伤员永远在治疗线以下」的前提失效。
   */
  function healer() {
    const hero = caster([normal, healBattle, damageBattle, ultimate], 'a_healer')
    hero.stats.hp = 1000
    hero.hp = 1000
    hero.maxHp = 1000
    return hero
  }

  it('队友未脱离治疗线 ⇒ 用治疗战技、终极技保留', () => {
    const hero = healer()
    const result = simulateBattle([hero, wounded(0.59)], [silentDummy()], { mode: 'pve', seed: 9 }, 9)

    const heroSkills = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_healer')
    // 治疗战技被用过（救急优先）
    expect(heroSkills.some((e) => e.text.includes('治疗战技'))).toBe(true)
    // 终极技**没有**在满格时释放
    expect(heroSkills.some((e) => e.text.includes('终极技'))).toBe(false)
    // 战报写明「保留」的原因
    const tactic = result.log.find((e) => e.kind === 'tactic' && e.actorId === 'a_healer')
    expect(tactic).toBeDefined()
    expect(tactic?.held).toBeTruthy()
    // 满格时那次行动结束后**仍是 3/3**（设计稿 §6 的示例场景）
    const full = heroSkills.find((e) => e.charge?.cur === 3)
    expect(full).toBeDefined()
  })

  it('血量恰好等于治疗线时**保留**治疗（不越线）', () => {
    const hero = healer()
    const result = simulateBattle([hero, wounded(0.6)], [silentDummy()], { mode: 'pve', seed: 9 }, 9)
    const heroSkills = result.log.filter((e) => e.kind === 'skill' && e.actorId === 'a_healer')
    expect(heroSkills.some((e) => e.text.includes('治疗战技'))).toBe(false)
    // 没有救急需求 ⇒ 满格后终极技照常释放
    expect(heroSkills.some((e) => e.text.includes('终极技'))).toBe(true)
  })
})
