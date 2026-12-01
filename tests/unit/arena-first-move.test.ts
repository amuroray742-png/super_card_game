/**
 * **竞技场先手偏差整改**（Phase 11 决策闸门 G4 · 设计稿 `artifacts/arena-first-move-fairness.md`）。
 *
 * ## 背景：为什么竞技要「同时结算」
 *
 * 行动顺序按速度降序排；同速时按 id 字典序排，而竞技的 id 是 `a_<英灵>` / `e_<英灵>`
 * ⇒ **同一速度档里先手方的单位连续先出**，后手方的随后再出。
 *
 * 后果是**单向**的：
 * - 先手方的击杀发生在受害者行动**之前** ⇒ 对方**被剥夺一次行动**；
 * - 后手方的击杀发生在受害者行动**之后** ⇒ 不剥夺。
 *
 * 于是先手方每轮白赚对方一次行动 ⇒ 对方输出少 11% ⇒ 对方死得更多
 * ⇒ 逐轮放大成雪崩（实测镜像先手值 **40.00pp**，闸门 G4 的 ✗）。
 *
 * **同时结算**（伤害在本回合内立即生效，死亡延后到回合末统一判定）
 * 让这个连带效应在双方之间**对称** ⇒ 先手值回落到 ~3pp。
 *
 * ⚠ 本文件守的是**语义**（死亡何时结算、同归于尽怎么判、先手偏差的量级），
 *   不是某个具体数值。数值改动后本文件会直接报错 —— 那正是它该做的事。
 */
import { describe, expect, it } from 'vitest'
import { buildArenaLoadout, resolveArenaMatch, arenaContext } from '../../src/core/systems/arena.ts'
import { simulateBattle, decideMutualWipe } from '../../src/core/systems/battle.ts'
import { ARENA_CAPS, DEFAULT_ARENA_PROFILE } from '../../src/core/config/economy.ts'
import { makeBattleUnit } from './helpers.ts'
import type { BattleUnit, SkillDef } from '../../src/core/model/types.ts'

const attack: SkillDef = {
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

/** 出手一次就能打死对方的攻击者（atk 足够高，spd 更快）。 */
function killer(id: string, side: 'ally' | 'enemy', spd: number, atk: number): BattleUnit {
  return makeBattleUnit({
    id,
    side,
    slot: 0,
    name: '攻击者',
    skills: [attack],
    stats: { atk, def: 0, hp: 100, spd, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
    hp: 100,
    maxHp: 100,
  })
}

/** 会被一击打死的受害者（慢，脆）。 */
function victim(id: string, side: 'ally' | 'enemy', spd: number, atk: number): BattleUnit {
  return makeBattleUnit({
    id,
    side,
    slot: 1,
    name: '受害者',
    skills: [attack],
    stats: { atk, def: 0, hp: 100, spd, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
    hp: 100,
    maxHp: 100,
  })
}

/** 战报里「该单位在第 N 回合的行动」条目（施法或造成伤害）。 */
function actedInRound(log: { round: number; kind: string; actorId: string }[], unitId: string, round: number): boolean {
  return log.some((e) => e.round === round && e.actorId === unitId && (e.kind === 'skill' || e.kind === 'damage'))
}

/** 「该单位在第 N 回合**死亡结算**的条目」的下标（−1 = 没有）。 */
function deathIndex(log: { round: number; kind: string; targetId: string }[], unitId: string, round: number): number {
  return log.findIndex((e) => e.round === round && e.kind === 'death' && e.targetId === unitId)
}

describe('1. 同时结算的开关与范围', () => {
  it('竞技默认开启「同时结算」', () => {
    expect(ARENA_CAPS.SIMULTANEOUS_DEATH).toBe(true)
    expect(DEFAULT_ARENA_PROFILE.simultaneousDeath).toBe(true)
  })

  it('竞技模板血量够扛一轮 AOE（否则同归于尽率会飙到 60%+）', () => {
    // 竞技模板血量 ×1.5 后：同归于尽率 3.8%（A 队）/ 13.6%（B 队）
    expect(DEFAULT_ARENA_PROFILE.templates.猛将.hp).toBe(975)
    expect(DEFAULT_ARENA_PROFILE.templates.统帅.hp).toBe(1268)
  })
})

describe('2. 被打倒的单位本回合仍能行动（竞技）', () => {
  it('先被打倒的一方，仍会在本回合把动作打完', () => {
    const ctx = arenaContext(1)
    const fast = killer('a_fast', 'ally', 200, 2000)
    const slow = victim('e_slow', 'enemy', 10, 1000)
    const result = simulateBattle([fast], [slow], ctx, 1, [])

    // 死亡事件在回合末产出
    const death = deathIndex(result.log, 'e_slow', 1)
    expect(death).toBeGreaterThanOrEqual(0)

    // 受害者在本回合仍有行动，且发生在**死亡结算之前**
    expect(actedInRound(result.log, 'e_slow', 1)).toBe(true)
    const slowAct = result.log.findIndex(
      (e) => e.round === 1 && e.actorId === 'e_slow' && (e.kind === 'skill' || e.kind === 'damage'),
    )
    expect(slowAct).toBeLessThan(death)
  })
})

describe('3. PvE 不受影响（死亡立即生效）', () => {
  it('PvE 里被打倒的单位本回合不再行动', () => {
    const ctx = { mode: 'pve' as const, seed: 1 }
    const fast = killer('a_fast', 'ally', 200, 2000)
    const slow = victim('e_slow', 'enemy', 10, 1000)
    const result = simulateBattle([fast], [slow], ctx, 1, [])

    // 死亡事件在**击杀当场**产出（不是回合末）
    const death = deathIndex(result.log, 'e_slow', 1)
    expect(death).toBeGreaterThanOrEqual(0)
    const killing = result.log.findIndex((e) => e.round === 1 && e.kind === 'damage' && e.targetId === 'e_slow')
    expect(death).toBe(killing + 1)

    // 被打倒后不再行动
    const slowAct = result.log.findIndex(
      (e) => e.round === 1 && e.actorId === 'e_slow' && (e.kind === 'skill' || e.kind === 'damage'),
    )
    expect(slowAct).toBe(-1)
  })
})

describe('4. 双方同归于尽：按本局累计伤害判定', () => {
  it('同归于尽时，累计伤害高的一方取胜', () => {
    const ctx = arenaContext(1)
    const strong = killer('a_strong', 'ally', 200, 2000)
    const weak = victim('e_weak', 'enemy', 10, 1000)
    const result = simulateBattle([strong], [weak], ctx, 1, [])

    // 双方都被清空（同时结算 ⇒ 死者仍把动作打完）
    expect(result.hpById['e_weak']).toBe(0)
    expect(result.hpById['a_strong']).toBe(0)
    // 进攻方累计伤害 2000 > 防守方 1000 ⇒ 进攻方取胜
    expect(result.win).toBe(true)
  })

  it('同归于尽且伤害相同时，先手方取胜（先手由掷签决定，双方各 50%）', () => {
    // ⚠ 走纯函数判定：实战里两次伤害各有随机因子（0.95~1.05），
    //   精确相等几乎不可能发生，这条分支单独守住。
    expect(decideMutualWipe(100, 100, 'ally')).toBe(true)
    expect(decideMutualWipe(100, 100, 'enemy')).toBe(false)
    // 伤害不等时，高者胜（与先手无关）
    expect(decideMutualWipe(120, 100, 'enemy')).toBe(true)
    expect(decideMutualWipe(100, 120, 'ally')).toBe(false)
  })

  it('同归于尽且进攻方伤害更低 ⇒ 进攻方判负', () => {
    const ctx = arenaContext(1)
    const weak = killer('a_weak', 'ally', 200, 1000)
    const strong = victim('e_strong', 'enemy', 10, 2000)
    const result = simulateBattle([weak], [strong], ctx, 1, [])

    expect(result.hpById['e_strong']).toBe(0)
    expect(result.hpById['a_weak']).toBe(0)
    expect(result.win).toBe(false)
  })
})

describe('5. 镜像对局的先手偏差（闸门 G4）', () => {
  const TEAM = ['xiangyu', 'hanxin', 'zhugeliang', 'libai', 'sunwu', 'jeannedarc']

  function mirrorLoadout() {
    return buildArenaLoadout({
      slots: [...TEAM],
      heroes: {},
      relicSetsByHero: {},
      runes: [],
      arenaLevel: 0,
    })
  }

  function playMirror(trials: number) {
    const loadout = mirrorLoadout()
    let firstWins = 0
    let attackerWins = 0
    for (let seed = 1; seed <= trials; seed++) {
      const match = resolveArenaMatch({
        challengeId: `m-${seed}`,
        attacker: loadout,
        defender: loadout,
        attackerId: 'a',
        attackerName: 'A',
        defenderId: 'b',
        defenderName: 'B',
        seed,
      })
      const firstSideWon =
        match.result.initiativeSide === 'ally' ? match.result.win : !match.result.win
      if (firstSideWon) firstWins++
      if (match.result.win) attackerWins++
    }
    return { firstWinRate: firstWins / trials, attackerWinRate: attackerWins / trials }
  }

  it('镜像先手偏差 ≤10pp（闸门 G4 的复审条件；整改前是 40.00pp）', () => {
    const { firstWinRate } = playMirror(240)
    // 先手方胜率 − 后手方胜率 = 2 × (firstWinRate − 0.5)
    const bias = Math.abs(firstWinRate - 0.5) * 2
    expect(bias).toBeLessThanOrEqual(0.1)
  })

  it('镜像进攻方胜率偏差 ≤5pp（聚合口径仍必须五五开）', () => {
    const { attackerWinRate } = playMirror(240)
    expect(Math.abs(attackerWinRate - 0.5)).toBeLessThanOrEqual(0.05)
  })
})
