/**
 * 竞技结算幂等（**同一个挑战号只结算一次**）。
 *
 * ## 背景
 *
 * 挑战号（`challengeId`）是**业务层**的挑战身份，与传输层的 `actionId` 不是一回事：
 * `actionId` 客户端每次发请求都新生成 ⇒ 它挡不住「玩家连点两下 ⇒ 打两场 ⇒ 加两次对战分」。
 * 服务端把上一次结算的凭据写进存档（`arena.lastChallenge`），
 * 重放同一挑战号时**直接回放上次的结果**：不再打第二场、不再重复计分。
 *
 * ## 守什么
 *
 * 1. 同一挑战号提交两次 ⇒ 对战分只涨一次、只打一场（随机序列只前进一格）；
 * 2. 重放**一个字节都不改**存档（对战分 / 快照 / 产出都不动）；
 * 3. 重放返回**同一次**的结果（胜负与回合数一致）并带 `replayed` 标记；
 * 4. 换挑战号 ⇒ 正常结算（上一场的凭据不挡新挑战）；
 * 5. 协议层：挑战号必填，字符集与 `actionId` 同口径。
 */
import { describe, expect, it } from 'vitest'
import { applyAction } from '../../src/core/systems/actions.ts'
import { parseActionRequest } from '../../src/core/systems/action-protocol.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { Rng } from '../../src/core/rng.ts'

const NOW = Date.parse('2026-11-08T15:59:59Z')

function arenaSave() {
  const save = createNewSave(NOW, 19)
  save.heroes.xiangyu = createHeroState('xiangyu', 0)
  save.team.slots[0] = 'xiangyu'
  return save
}

function settle(save: ReturnType<typeof arenaSave>, challengeId: string, rng: Rng) {
  return applyAction(save, { type: 'arena.settle', challengeId }, { now: NOW, rng, randomSeed: () => 19 })
}

describe('竞技结算幂等：同一个挑战号只结算一次', () => {
  it('同一挑战号提交两次 ⇒ 对战分只涨一次、只打一场', () => {
    const save = arenaSave()
    const rng = new Rng(19)

    const first = settle(save, 'c-1', rng)
    expect(first.ok).toBe(true)
    const pointsAfterFirst = save.arena.pvpPoints
    expect(pointsAfterFirst).toBeGreaterThan(0)
    // 打一场消耗一格随机序列（战斗种子）
    const counterAfterFirst = rng.snapshot().counter

    const second = settle(save, 'c-1', rng)
    expect(second.ok).toBe(true)
    // ⚠ 对战分**没有**再涨一次（这正是「连点两下」原本会多给的量）
    expect(save.arena.pvpPoints).toBe(pointsAfterFirst)
    // ⚠ 随机序列**没有**再前进一格 ⇒ 没有打第二场
    expect(rng.snapshot().counter).toBe(counterAfterFirst)
  })

  it('重放一个字节都不改存档（快照 / 产出都不动）', () => {
    const save = arenaSave()
    const rng = new Rng(19)
    settle(save, 'c-2', rng)

    const hash = save.arena.snapshotHash
    const defense = save.arena.defenseLoadout
    const medals = save.arena.medals
    const materials = save.arena.arenaMaterials

    settle(save, 'c-2', rng)

    expect(save.arena.snapshotHash).toBe(hash)
    expect(save.arena.defenseLoadout).toBe(defense)
    expect(save.arena.medals).toBe(medals)
    expect(save.arena.arenaMaterials).toBe(materials)
  })

  it('重放返回同一次的结果，并标记为 replayed', () => {
    const save = arenaSave()
    const rng = new Rng(19)
    const first = settle(save, 'c-3', rng)
    const second = settle(save, 'c-3', rng)

    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(second.result.replayed).toBe(true)
    expect(first.result.replayed).toBeUndefined()
    expect(second.result.match.result.win).toBe(first.result.match.result.win)
    expect(second.result.match.result.rounds).toBe(first.result.match.result.rounds)
    expect(second.result.match.challengeId).toBe('c-3')
  })

  it('换挑战号 ⇒ 正常结算（上一场的凭据不挡新挑战）', () => {
    const save = arenaSave()
    const rng = new Rng(19)
    settle(save, 'c-4', rng)
    const pointsAfterFirst = save.arena.pvpPoints

    const second = settle(save, 'c-5', rng)
    expect(second.ok).toBe(true)
    expect(save.arena.pvpPoints).toBeGreaterThan(pointsAfterFirst)
    // 存档里留的是**最新一场**的凭据
    expect(save.arena.lastChallenge?.id).toBe('c-5')
  })

  it('存档里留的是轻量结果（战报已清空，回放走响应的 replay 字段）', () => {
    const save = arenaSave()
    const rng = new Rng(19)
    settle(save, 'c-6', rng)

    const stored = save.arena.lastChallenge
    expect(stored?.id).toBe('c-6')
    expect(stored?.match.result.log).toEqual([])
    // 名册与血量要留着（界面要显示「我方存活 X/6」）
    expect(stored?.match.result.roster.length).toBeGreaterThan(0)
  })

  it('编队为空时既不结算也不留凭据', () => {
    const save = createNewSave(NOW, 19)
    const rng = new Rng(19)
    const res = settle(save, 'c-7', rng)
    expect(res.ok).toBe(false)
    expect(save.arena.lastChallenge).toBeNull()
  })

  it('协议层：挑战号必填且要过字符集校验', () => {
    const ok = parseActionRequest({ actionId: 'a1', action: { type: 'arena.settle', challengeId: 'c-8' } })
    expect(ok.ok).toBe(true)

    // 缺挑战号 ⇒ 拒绝（旧客户端不带这个字段会被服务端 400 拒掉）
    expect(parseActionRequest({ actionId: 'a2', action: { type: 'arena.settle' } }).ok).toBe(false)
    // 非法字符集 ⇒ 拒绝
    expect(
      parseActionRequest({ actionId: 'a3', action: { type: 'arena.settle', challengeId: '挑战 1' } }).ok,
    ).toBe(false)
  })
})
