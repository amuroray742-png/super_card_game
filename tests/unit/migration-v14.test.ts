/**
 * 旧档迁移 v13 → v14（**竞技结算幂等**：`arena.lastChallenge` 入存档）。
 *
 * ## 这次改了什么
 *
 * - 新增 `save.arena.lastChallenge`：上一次竞技结算的凭据
 *   （挑战号 + 轻量对局结果 + 本次产出）。
 *
 * ## 守什么
 *
 * 1. 迁移后版本号 = `SAVE_VERSION`（14）；
 * 2. ⚠ **旧档没有凭据 ⇒ 迁移后是 `null`**（不是空串！空串会让任何挑战号
 *    都误命中成「重放」，玩家的第一场挑战就打不出对战分）；
 * 3. ⚠ **迁移不许动玩家资产**（竞技段位分 / 对战分 / 天梯进度原样保留）；
 * 4. 规范化时形状不合法一律丢弃成 `null`（宁可没有凭据，也不能留半截的）；
 * 5. ⚠ 存档里**不留整份战报**（`log` 一律清空，回放走响应的 `replay` 字段）。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave, migrate, normalizeSave, SAVE_VERSION } from '../../src/core/save/schema.ts'
import type { SaveData } from '../../src/core/model/types.ts'

const NOW = 1_700_000_000_000

/** 造一份 **v13 形态**的存档（没有 `arena.lastChallenge`）。 */
function legacyV13Save(): SaveData {
  const save = createNewSave(NOW, 7)
  save.version = 13
  // ⚠ v13 还没有 `arena.lastChallenge` ⇒ 必须真的删掉，
  //   否则测的是「v14 档再迁移一次」，不是真正的 v13 档。
  delete (save.arena as unknown as Record<string, unknown>).lastChallenge
  save.arena.tierPoints = 320
  save.arena.pvpPoints = 45
  save.arena.ladder.seasonPoints = 12
  return save
}

describe('v13 → v14 迁移', () => {
  it('存档版本升到当前版本（v15）', () => {
    expect(SAVE_VERSION).toBe(15)
    expect(migrate(legacyV13Save()).version).toBe(15)
  })

  it('旧档没有凭据 ⇒ 迁移后是 null（不是空串）', () => {
    const save = migrate(legacyV13Save())
    expect(save.arena.lastChallenge).toBeNull()
  })

  it('竞技进度原样保留（迁移不许动玩家资产）', () => {
    const save = migrate(legacyV13Save())
    expect(save.arena.tierPoints).toBe(320)
    expect(save.arena.pvpPoints).toBe(45)
    expect(save.arena.ladder.seasonPoints).toBe(12)
  })

  it('normalizeSave 也会补齐缺失的凭据字段', () => {
    const raw = JSON.parse(JSON.stringify(legacyV13Save())) as Record<string, unknown>
    expect(normalizeSave(raw).arena.lastChallenge).toBeNull()
  })

  it('形状不合法一律丢弃成 null（宁可没凭据，也不能留半截的）', () => {
    const raw = JSON.parse(JSON.stringify(legacyV13Save())) as Record<string, unknown>
    const arena = raw.arena as Record<string, unknown>
    arena.lastChallenge = { id: 'c-1' } // 缺 match
    expect(normalizeSave(raw).arena.lastChallenge).toBeNull()

    arena.lastChallenge = { id: '', match: { result: {} } } // 空挑战号
    expect(normalizeSave(raw).arena.lastChallenge).toBeNull()

    arena.lastChallenge = 'not-an-object'
    expect(normalizeSave(raw).arena.lastChallenge).toBeNull()
  })

  it('合法凭据保留，但战报一律清空', () => {
    const raw = JSON.parse(JSON.stringify(legacyV13Save())) as Record<string, unknown>
    const arena = raw.arena as Record<string, unknown>
    arena.lastChallenge = {
      id: 'c-2',
      match: { challengeId: 'c-2', result: { win: true, rounds: 7, log: [{ id: 1 }] } },
      reward: { medals: 3, arenaMaterials: 2 },
    }
    const stored = normalizeSave(raw).arena.lastChallenge
    expect(stored?.id).toBe('c-2')
    expect(stored?.match.result.log).toEqual([])
    expect(stored?.reward).toEqual({ medals: 3, arenaMaterials: 2 })
  })
})
