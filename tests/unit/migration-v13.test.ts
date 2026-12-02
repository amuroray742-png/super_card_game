/**
 * 旧档迁移 v12 → v13（**战术偏好**：玩家在战前决定施法偏好）。
 *
 * ## 这次改了什么
 *
 * - 新增 `save.team.tactics`：当前队伍的**战术偏好**（英灵 id → 偏好），
 *   它是**权威副本**；
 * - `TeamPreset.tactics`：预设里的偏好**快照**（与 `slots` 同构）。
 *
 * ## 守什么
 *
 * 1. 迁移后版本号 = `SAVE_VERSION`（13）；
 * 2. ⚠ **旧档一律没有偏好** ⇒ 迁移后 `team.tactics` 是空对象，
 *    预设的 `tactics` 也是空对象 —— 缺省时按**卡牌默认**开战
 *    （设计稿 §7「缺省时按卡牌默认策略开战」）；
 * 3. ⚠ **编队槽位与已有养成一个字都不能动**（迁移链上多写一条不该有的赋值，
 *    玩家就会静默丢资产 —— 同铁律 #22）；
 * 4. ⚠ **非法枚举值被丢弃**（导入路径是玩家上传的数据）。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave, migrate, normalizeSave, SAVE_VERSION } from '../../src/core/save/schema.ts'
import type { SaveData } from '../../src/core/model/types.ts'

const NOW = 1_700_000_000_000

/** 造一份 **v12 形态**的存档（没有战术偏好字段）。 */
function legacyV12Save(): SaveData {
  const save = createNewSave(NOW, 7)
  save.version = 12
  // ⚠ v12 还没有 `team.tactics`，预设也没有 `tactics` ⇒ 必须真的删掉，
  //   否则测的是「v13 档再迁移一次」，不是真正的 v12 档。
  delete (save.team as unknown as Record<string, unknown>).tactics
  for (const preset of save.team.presets) {
    delete (preset as unknown as Record<string, unknown>).tactics
  }
  save.team.slots = ['xiangyu', 'hanxin', null, 'libai', null, null]
  save.heroes = {
    xiangyu: {
      id: 'xiangyu', level: 120, exp: 0, star: 5, skillLevels: [15, 15, 10],
      shards: 40, coreAwakened: true, obtainedAt: NOW,
    },
  }
  save.team.presets = [
    { id: 'preset_old', name: '旧预设', slots: ['xiangyu', null, null, null, null, null] },
  ]
  return save
}

describe('v12 → v13 迁移', () => {
  it('存档版本升到当前版本（v13 的迁移跑完后继续往上走到 v14）', () => {
    expect(SAVE_VERSION).toBe(14)
    expect(migrate(legacyV12Save()).version).toBe(14)
  })

  it('旧档没有偏好 ⇒ 迁移后是空对象（缺省按卡牌默认开战）', () => {
    const save = migrate(legacyV12Save())
    expect(save.team.tactics).toEqual({})
    for (const preset of save.team.presets) {
      expect(preset.tactics ?? {}).toEqual({})
    }
  })

  it('编队槽位与已有养成原样保留（迁移不许动玩家资产）', () => {
    const save = migrate(legacyV12Save())
    expect(save.team.slots).toEqual(['xiangyu', 'hanxin', null, 'libai', null, null])
    expect(save.heroes['xiangyu'].level).toBe(120)
    expect(save.heroes['xiangyu'].star).toBe(5)
    expect(save.heroes['xiangyu'].skillLevels).toEqual([15, 15, 10])
    expect(save.team.presets[0].slots).toEqual(['xiangyu', null, null, null, null, null])
  })

  it('非法枚举值被丢弃（导入的是玩家上传的数据）', () => {
    const legacy = legacyV12Save()
    ;(legacy.team as unknown as Record<string, unknown>).tactics = {
      xiangyu: { aoe: 'nonsense', interrupt: 'yes' },
    }
    const save = migrate(legacy)
    // ⚠ 两个字段都非法 ⇒ 整条偏好被丢弃（不留「半条」偏好）
    expect(save.team.tactics).toEqual({})
  })

  it('部分字段非法时只丢掉非法的那一个', () => {
    const legacy = legacyV12Save()
    ;(legacy.team as unknown as Record<string, unknown>).tactics = {
      xiangyu: { aoe: 'atLeastTwo', interrupt: 'yes' },
    }
    const save = migrate(legacy)
    expect(save.team.tactics).toEqual({ xiangyu: { aoe: 'atLeastTwo' } })
  })

  it('normalizeSave 也会补齐缺失的偏好字段', () => {
    const raw = JSON.parse(JSON.stringify(legacyV12Save())) as Record<string, unknown>
    const normalized = normalizeSave(raw)
    expect(normalized.team.tactics).toEqual({})
    expect(normalized.team.presets[0].tactics).toEqual({})
  })
})
