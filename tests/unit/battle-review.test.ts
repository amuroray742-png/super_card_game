/** 战斗评价：达成几项目标就是几档，战败说清原因和差距，数据与战报一致。 */
import { describe, expect, it } from 'vitest'
import { BATTLE_REVIEW } from '../../src/core/config/economy.ts'
import { getEnemy } from '../../src/core/config/enemies.ts'
import { getStage } from '../../src/core/config/stages.ts'
import type { BattleResult, BattleUnitRosterEntry } from '../../src/core/model/types.ts'
import { reviewBattle } from '../../src/core/systems/battle-review.ts'
import { runBattle } from '../../src/core/systems/battle.ts'
import { referenceTeam } from '../../tools/balance/reference-build.ts'

const unit = (id: string, side: 'ally' | 'enemy', extra: Partial<BattleUnitRosterEntry> = {}): BattleUnitRosterEntry => ({
  id, side, slot: 0, name: id, maxHp: 1000, appearRound: 1, defId: id, role: '猛将', element: '金', ...extra,
})
const BOSS = { mechanic: 'thorns' as const }

function battle(over: Partial<BattleResult> & { foe?: Partial<BattleUnitRosterEntry> } = {}): BattleResult {
  const { foe, ...rest } = over
  return {
    win: true,
    rounds: 3,
    log: [],
    damageById: { a: 100, b: 700, foe: 900 },
    healById: { a: 50 },
    takenById: { a: 600, b: 300, foe: 800 },
    hpById: { a: 400, b: 700, foe: 0 },
    initiativeSide: 'ally',
    allyMvpId: 'b',
    survivors: ['a', 'b'],
    roster: [unit('a', 'ally'), unit('b', 'ally'), unit('foe', 'enemy', foe)],
    ...rest,
  }
}

describe('胜利评级', () => {
  const [slow, fast] = BATTLE_REVIEW.GOALS.normal.rounds

  it('达成三、二、一、零项依次是 S、A、B、C', () => {
    const grade = (rounds: number, survivors: string[]) => reviewBattle(battle({ rounds, survivors })).grade
    expect(grade(fast, ['a', 'b'])).toBe('S')
    expect(grade(fast + 1, ['a', 'b'])).toBe('A')
    expect(grade(slow + 1, ['a', 'b'])).toBe('B')
    expect(grade(fast, ['a'])).toBe('A')
    expect(grade(slow + 1, ['a'])).toBe('C')
  })

  it('目标写明回合数，逐项标出有没有达成', () => {
    expect(reviewBattle(battle({ rounds: slow, survivors: ['a'] })).goals).toEqual([
      { text: '全员存活', met: false },
      { text: `${slow} 回合内获胜`, met: true },
      { text: `${fast} 回合内获胜`, met: false },
    ])
  })

  it('首领、天梯和竞技场各用自己的回合线，竞技场允许少量阵亡', () => {
    const rounds = BATTLE_REVIEW.GOALS.boss.rounds[1]
    expect(reviewBattle(battle({ rounds })).grade).toBe('B')
    expect(reviewBattle(battle({ rounds, foe: BOSS })).grade).toBe('S')
    expect(reviewBattle(battle({ rounds: BATTLE_REVIEW.GOALS.ladder.rounds[1] }), 'ladder').grade).toBe('S')
    const arena = reviewBattle(battle({ rounds: BATTLE_REVIEW.GOALS.arena.rounds[1], survivors: ['a'] }), 'arena')
    expect(arena.grade).toBe('S')
    expect(arena.goals[0].text).toBe('最多阵亡 2 人')
  })
})

describe('战败说明', () => {
  const lose = (left: number, survivors: string[] = [], rounds = 30) =>
    reviewBattle(battle({ win: false, rounds, survivors, hpById: { a: 0, b: 0, foe: left } }))

  it('不评级，按敌方剩余生命说明差距', () => {
    expect(lose(100)).toMatchObject({ goals: [], verdict: '只差一点' })
    expect(lose(100).grade).toBeUndefined()
    expect(lose(400).verdict).toBe('还差一截')
    expect(lose(401).verdict).toBe('差距较大')
  })

  it('区分回合用尽和全员倒下', () => {
    expect(lose(250, ['a']).reason).toBe('30 回合用尽，敌方还剩 25.0% 生命')
    expect(lose(250, [], 6).reason).toBe('第 6 回合全员倒下，敌方还剩 25.0% 生命')
  })

  it('剩得再少也不写成 0%，双方同时倒下另作说明', () => {
    const big = reviewBattle(battle({
      win: false, survivors: [], hpById: { foe: 1 }, foe: { maxHp: 1_000_000 },
    }))
    expect(big.reason).toContain('0.1%')
    expect(lose(0).verdict).toBe('同归于尽')
  })

  it('召来的援军不撑大总量', () => {
    const result = battle({ win: false, survivors: [], hpById: { foe: 300, add: 300 } })
    result.roster.push(unit('add', 'enemy', { appearRound: 4 }))
    expect(reviewBattle(result).reason).toContain('60.0%')
  })
})

describe('结算数据', () => {
  it('队员按伤害排序，标出倒下和表现最佳，敌方只列伤害最高的', () => {
    const review = reviewBattle(battle({ survivors: ['b'], rounds: 4 }))
    expect(review.units).toMatchObject([
      { id: 'b', mvp: true, alive: true, damage: 700, taken: 300, healed: 0 },
      { id: 'a', mvp: false, alive: false, damage: 100, taken: 600, healed: 50 },
    ])
    expect(review).toMatchObject({ damage: 800, damagePerRound: 200, threat: { name: 'foe', damage: 900 } })
  })

  it('没有承伤记录的旧结果按 0 处理', () => {
    expect(reviewBattle(battle({ takenById: undefined })).units.every((u) => u.taken === 0)).toBe(true)
  })

  // 反伤、再生、灼毒、护盾都会经过的首领关
  it.each([62, 155, 217, 279])('第 %i 关真实战斗：承伤与战报逐人一致，双方账目相等', (id) => {
    const stage = getStage(id)
    const result = runBattle({
      allies: referenceTeam(Math.min(240, stage.chapter * 24)),
      enemies: stage.enemyIds.map(getEnemy),
      enemyScale: stage.enemyScale,
      ctx: { mode: 'pve', seed: 4242 },
    })
    const fromLog: Record<string, number> = {}
    for (const e of result.log)
      if ((e.kind === 'damage' || e.kind === 'dot') && !e.absorbed)
        fromLog[e.targetId] = (fromLog[e.targetId] ?? 0) + e.amount
    for (const u of result.roster) expect(result.takenById![u.id] ?? 0, u.id).toBe(fromLog[u.id] ?? 0)
    const sum = (map: Record<string, number>) => Object.values(map).reduce((a, b) => a + b, 0)
    expect(sum(result.takenById!)).toBe(sum(result.damageById))
  })
})
