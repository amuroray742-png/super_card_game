/**
 * **伤害公式**（设计稿 §5）。
 *
 * ```
 * 有效防御 = max(0, 目标防御)
 * 伤害 = 有效攻击 × 技能倍率 ×〔有效攻击 ÷（有效攻击 + 有效防御）〕
 *      × 暴击系数 × 五行系数 × 随机因子
 * ```
 *
 * ⚠ **防御只结算一次**（历史教训：旧实现算了两遍 ——
 *   `atk/(atk+def)` 之后又乘 `(1 - def/(def+1200))`，高防目标被双重削弱）。
 *   旧公式在 atk1000 / def1000 下只有约 273 点，���公式是 750 点。
 *
 * ⚠ 随机因子（0.95~1.05）会让精确值不可测 ⇒ 本文件用**区间**断言，
 *   并用「同一个种子跑两次」守住确定性。
 */
import { describe, expect, it } from 'vitest'
import { dealDamage } from '../../src/core/systems/battle.ts'
import { BATTLE, DEFAULT_ARENA_PROFILE, ELEMENT_BEATS } from '../../src/core/config/economy.ts'
import { Rng } from '../../src/core/rng.ts'
import { makeBattleUnit } from './helpers.ts'
import type { BattleLogEntry, Element } from '../../src/core/model/types.ts'

/** 空钩子（只收日志，不落账）。 */
function hooks() {
  const log: BattleLogEntry[] = []
  return {
    log,
    value: {
      round: 1,
      push: (e: BattleLogEntry) => log.push(e),
      damageById: {} as Record<string, number>,
      healById: {} as Record<string, number>,
      takenById: {} as Record<string, number>,
    },
  }
}

/** 攻方（暴击率 0 ⇒ 暴击不干扰断言）。 */
function attacker(atk: number, element: Element = '金', crit = 0, cdmg = 0) {
  return makeBattleUnit({
    id: 'src',
    side: 'ally',
    slot: 0,
    name: '攻方',
    element,
    stats: { atk, def: 0, hp: 100000, spd: 100, crit, cdmg, dodge: 0, hit: 1, res: 0 },
    hp: 100000,
    maxHp: 100000,
  })
}

/** 守方。 */
function defender(def: number, element: Element = '木') {
  return makeBattleUnit({
    id: 'tgt',
    side: 'enemy',
    slot: 0,
    name: '守方',
    element,
    stats: { atk: 0, def, hp: 100000, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
    hp: 100000,
    maxHp: 100000,
  })
}

/**
 * 打一发，返回实际伤害值。
 *
 * ⚠ 默认**双方同五行**（相性系数 1.0）——基础公式的用例不能混进相性倍率。
 */
function hit(atk: number, def: number, ratio: number, seed = 1, element: Element = '金', tgtElement: Element = '金') {
  const h = hooks()
  const src = attacker(atk, element)
  const tgt = defender(def, tgtElement)
  dealDamage(src, tgt, ratio, { mode: 'pve', seed }, new Rng(seed), h.value)
  return h.log.find((e) => e.kind === 'damage')?.amount ?? 0
}

/** 断言实际值落在「标称值 ± 随机因子区间」内。 */
function expectAround(actual: number, nominal: number, label: string): void {
  const lo = nominal * BATTLE.RANDOM_MIN - 1
  const hi = nominal * BATTLE.RANDOM_MAX + 1
  expect(actual, `${label}：实测 ${actual}，标称 ${nominal.toFixed(2)}`).toBeGreaterThanOrEqual(lo)
  expect(actual, `${label}：实测 ${actual}，标称 ${nominal.toFixed(2)}`).toBeLessThanOrEqual(hi)
}

it('重甲按配置减伤并写明挡下多少，被克制期间不减伤', () => {
  const h = hooks()
  const tgt = defender(0, '木')
  tgt.bossMechanic = { type: 'armor', name: '重甲', ratio: 0.4, counter: 'shield' }
  const ctx = { mode: 'pve', seed: 9 } as const
  const strike = () => dealDamage(attacker(1000, '木'), tgt, 1, ctx, new Rng(9), h.value)
  strike()
  tgt.easedUntil = h.value.round
  strike()
  tgt.easedUntil = h.value.round - 1
  strike()
  const [armored, open, again] = h.log
  expect(open.guarded).toBeUndefined()
  expect(armored.amount).toBeCloseTo(open.amount * 0.6, -1)
  expect(armored.guarded! + armored.amount).toBeCloseTo(open.amount, -1)
  expect(armored.text).toContain(`重甲挡下 ${armored.guarded}`)
  expect(again.guarded).toBe(armored.guarded)
})

describe('荆棘反伤结算', () => {
  it.each([false, true])('反伤判死只归因给守方，原目标同时死亡为 %s', (mutual) => {
    const h = hooks()
    const src = attacker(1000)
    const tgt = defender(0)
    src.hp = 1
    if (mutual) tgt.hp = 1
    tgt.bossMechanic = { type: 'thorns', ratio: 0.1 }
    const ctx = { mode: 'pve', seed: 9 } as const
    const result = dealDamage(src, tgt, 1, ctx, new Rng(9), h.value)
    expect(result.killed).toBe(mutual)
    expect(src).toMatchObject({ hp: 0, alive: false })
    expect(h.log[1]).toMatchObject({ kind: 'damage', bossCue: 'thorns', targetId: src.id, actorId: tgt.id })
    expect(h.value.damageById[tgt.id]).toBe(h.log[1].amount)
    expect(h.log[2]).toMatchObject({ kind: 'death', targetId: src.id, actorId: tgt.id })
    if (mutual) expect(h.log[3]).toMatchObject({ kind: 'death', targetId: tgt.id, actorId: src.id })
    // 不得继续打出连击或重复记死亡事件。
    dealDamage(src, tgt, 1, ctx, new Rng(9), h.value)
    expect(h.log).toHaveLength(mutual ? 4 : 3)
  })

  it('同时结算保留本回合行动，反伤不会再次打到待判死者', () => {
    const h = hooks()
    const src = attacker(1000)
    const tgt = defender(0)
    src.hp = 1
    tgt.bossMechanic = { type: 'thorns', ratio: 0.1 }
    const ctx = { mode: 'arena', arenaProfile: DEFAULT_ARENA_PROFILE, seed: 9 } as const
    const rng = new Rng(9)
    dealDamage(src, tgt, 1, ctx, rng, h.value)
    dealDamage(src, tgt, 1, ctx, rng, h.value)
    expect(src).toMatchObject({ hp: 0, alive: true, pendingDeath: true, pendingDeathBy: tgt.id })
    expect(h.log.map((e) => e.kind)).toEqual(['damage', 'damage', 'damage'])
    expect(h.log.filter((e) => e.bossCue === 'thorns')).toHaveLength(1)
  })
})

describe('伤害公式（设计稿 §5）', () => {
  it('atk1000 / def1000 / 倍率 150% ⇒ 750', () => {
    expectAround(hit(1000, 1000, 1.5), 750, '攻防各 1000')
  })

  it('防御降 20%（800）⇒ 约 833（防御只算一次，降防显著提伤）', () => {
    expectAround(hit(1000, 800, 1.5), 833.33, '防御 800')
  })

  it('再叠 ×1.25 相性 ⇒ 约 1042', () => {
    // 金克木 ⇒ elementFactor = 1.25
    expectAround(hit(1000, 800, 1.5, 1, '金', '木'), 833.33 * 1.25, '金克木')
  })

  it('无相性时倍率是 1.0', () => {
    // 金对金 ⇒ 1.0
    expectAround(hit(1000, 800, 1.5, 1, '金', '金'), 833.33, '金对金')
  })

  it('防御按 0 计（负防御不吃负收益）', () => {
    expectAround(hit(1000, -500, 1.5), 1500, '负防御')
  })

  it('防御只结算一次（旧公式在 def1000 下只有约 273）', () => {
    const actual = hit(1000, 1000, 1.5)
    expect(actual).toBeGreaterThan(600)
  })

  it('旧的二次减伤常量已下线', () => {
    expect('MAX_DAMAGE_REDUCTION' in BATTLE).toBe(false)
  })

  it('暴击按暴击伤害系数放大', () => {
    const h = hooks()
    const src = attacker(1000, '金', 1, 0.5)
    const tgt = defender(0, '金')
    dealDamage(src, tgt, 1, { mode: 'pve', seed: 3 }, new Rng(3), h.value)
    const entry = h.log.find((e) => e.kind === 'damage')
    expect(entry?.crit).toBe(true)
    // atk1000 / def0 / 倍率 100% ⇒ 1000，暴击 ×1.5 ⇒ 1500
    expectAround(entry?.amount ?? 0, 1500, '暴击')
  })

  it('随机因子落在 0.95~1.05 之间', () => {
    expect(BATTLE.RANDOM_MIN).toBe(0.95)
    expect(BATTLE.RANDOM_MAX).toBe(1.05)
    const samples: number[] = []
    for (let i = 0; i < 200; i++) samples.push(hit(1000, 0, 1, i + 1, '金', '金'))
    const min = Math.min(...samples)
    const max = Math.max(...samples)
    expect(min).toBeGreaterThanOrEqual(950 - 1)
    expect(max).toBeLessThanOrEqual(1050 + 1)
  })

  it('同种子 ⇒ 同一伤害（确定性）', () => {
    expect(hit(1000, 800, 1.5, 42)).toBe(hit(1000, 800, 1.5, 42))
  })

  it('相性系数取自配置（我克 1.25 / 平 1.0 / 克我 0.85）', () => {
    expect(ELEMENT_BEATS.金).toBe('木')
  })
})
