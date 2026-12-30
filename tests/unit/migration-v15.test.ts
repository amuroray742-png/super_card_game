/**
 * 旧档迁移 v14 → v15（**新手引导状态** `save.tutorial` 入存档）。
 *
 * ## 这次改了什么
 *
 * - 新增 `save.tutorial`：开场任务「荒原之息」的步骤 + 20 条模块教学的进度。
 *
 * ## 守什么
 *
 * 1. 迁移后版本号 = `SAVE_VERSION`（15）；
 * 2. ⚠ **按存档现状推导**，不是一刀切「全部已完成」——
 *    四种现状（全新 / 有招募 / 有编队 / 有首胜）各对应一个开场步骤；
 * 3. ⚠ **迁移不许动玩家资产**（银两 / 结晶 / 道具 / 队员原样保留）；
 * 4. ⚠ **有可靠凭证的模块直接认定通过**（旧档里已经做过的事不该再教一遍）；
 * 5. ⚠ `normalizeSave` 对畸形教学状态**逐字段兜底**，未知模块 id 一律丢弃。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave, migrate, normalizeSave, SAVE_VERSION } from '../../src/core/save/schema.ts'
import { restoreSave, type SaveBody } from '../../src/core/save/serialize.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { TUTORIAL_MODULE_IDS } from '../../src/core/config/tutorial.ts'
import type { SaveData } from '../../src/core/model/types.ts'

const NOW = 1_700_000_000_000

/** 造一份 **v14 形态**的存档（没有 `tutorial`）。 */
function legacyV14Save(): SaveData {
  const save = createNewSave(NOW, 7)
  save.version = 14
  // ⚠ v14 还没有 `tutorial` ⇒ 必须真的删掉，
  //   否则测的是「v15 档再迁移一次」，不是真正的 v14 档。
  delete (save as unknown as Record<string, unknown>).tutorial
  save.player.silver = 12_345
  save.player.crystals = 6_000
  save.items.expBookSmall = 7
  return save
}

/** 旧档：只有招募成果 */
function withHero(save: SaveData): SaveData {
  save.heroes.xiangyu = createHeroState('xiangyu', NOW)
  return save
}

describe('v14 → v15 迁移', () => {
  it('存档版本升到 15', () => {
    expect(SAVE_VERSION).toBe(16)
    expect(migrate(legacyV14Save()).version).toBe(16)
  })

  it('全新旧档 ⇒ 从「招募远征队」接续（步骤 1）', () => {
    const save = migrate(legacyV14Save())
    expect(save.tutorial.openingStep).toBe(1)
  })

  it('有招募成果的旧档 ⇒ 从「编队出发」接续（步骤 2）', () => {
    const save = migrate(withHero(legacyV14Save()))
    expect(save.tutorial.openingStep).toBe(2)
  })

  it('有编队成果的旧档 ⇒ 从「打通营地外沿」接续（步骤 3）', () => {
    const save = withHero(legacyV14Save())
    save.team.slots[0] = 'xiangyu'
    expect(migrate(save).tutorial.openingStep).toBe(3)
  })

  it('有主线首胜的旧档 ⇒ 开场直接完成（步骤 4）', () => {
    const save = withHero(legacyV14Save())
    save.team.slots[0] = 'xiangyu'
    save.campaign.clearedStage = 1
    expect(migrate(save).tutorial.openingStep).toBe(4)
  })

  it('迁移**不许动玩家资产**', () => {
    const save = migrate(withHero(legacyV14Save()))
    expect(save.player.silver).toBe(12_345)
    expect(save.player.crystals).toBe(6_000)
    expect(save.items.expBookSmall).toBe(7)
    expect(Object.keys(save.heroes)).toEqual(['xiangyu'])
  })

  it('迁移**不补发任何原玩法奖励**', () => {
    const save = migrate(legacyV14Save())
    expect(save.player.crystals).toBe(6_000)
    expect(save.campaign.creditedStages).toBe(0)
    expect(save.relics).toHaveLength(0)
  })

  it('有可靠凭证的模块直接认定通过（已经做过的事不该再教一遍）', () => {
    const save = withHero(legacyV14Save())
    // 旧档已经有编队预设 ⇒ 预设教学不用再教
    save.team.presets = [
      { id: 'p1', name: '主力', slots: ['xiangyu', null, null, null, null, null], tactics: {} },
    ]
    const migrated = migrate(save)
    expect(migrated.tutorial.modules.team_preset?.done).toBe(true)
    // 没有凭证的模块仍是未完成
    expect(migrated.tutorial.modules.main_idle?.done).toBe(false)
  })

  it('迁移后 20 条模块教学都有记录', () => {
    const save = migrate(legacyV14Save())
    expect(Object.keys(save.tutorial.modules).sort()).toEqual([...TUTORIAL_MODULE_IDS].sort())
  })

  it('normalizeSave 也会补齐缺失的教学状态', () => {
    const raw = JSON.parse(JSON.stringify(legacyV14Save())) as Record<string, unknown>
    expect(normalizeSave(raw).tutorial.openingStep).toBe(1)
  })

  it('教学状态形状不合法 ⇒ 逐字段兜底', () => {
    const raw = JSON.parse(JSON.stringify(legacyV14Save())) as Record<string, unknown>
    // 步骤越界 ⇒ 回落到 1（宁可从头走一遍，也不能落在非法状态）
    raw.tutorial = { openingStep: 99, modules: {} }
    expect(normalizeSave(raw).tutorial.openingStep).toBe(1)

    // 未知模块 id 一律丢弃（modules 是按 id 索引的表，不能变成黑洞）
    raw.tutorial = { openingStep: 2, modules: { not_a_module: { started: true, done: true } } }
    const normalized = normalizeSave(raw)
    expect(normalized.tutorial.openingStep).toBe(2)
    expect(Object.keys(normalized.tutorial.modules)).toHaveLength(0)

    // 整个字段不是对象 ⇒ 兜底成默认值
    raw.tutorial = 'not-an-object'
    expect(normalizeSave(raw).tutorial.openingStep).toBe(1)
  })

  it('新号建档的教学状态：开场第 1 步，19 条模块全部未完成', () => {
    const save = createNewSave(NOW, 7)
    expect(save.tutorial.openingStep).toBe(1)
    expect(Object.keys(save.tutorial.modules)).toHaveLength(TUTORIAL_MODULE_IDS.length)
    expect(Object.values(save.tutorial.modules).every((m) => !m.done)).toBe(true)
  })

  /**
   * ⚠ **服务端真实载入路径**（`restoreSave` = `normalizeSave` → `migrate`）。
   *
   * 评审 §14 · B6：三条副本教学合并成一条 ⇒ 旧档里的旧 id 必须折算，
   * 否则它们会被当成**未知 id 丢弃** ⇒ 玩家被重教一遍（§6.3「完成即永久」被打破）。
   */
  it('服务端载入路径（restoreSave）也认旧的三条副本 id', () => {
    const body = JSON.parse(JSON.stringify(legacyV14Save())) as Record<string, unknown>
    // ⚠ 已是 v15 ⇒ migrate 不再跑迁移链 ⇒ 教学状态就是 normalizeTutorial 的结果
    body.version = 15
    body.tutorial = {
      openingStep: 4,
      modules: { dungeon_relic: { started: true, done: true, doneBy: 'dungeon.cleared', doneAt: NOW } },
    }
    const restored = restoreSave(body as unknown as SaveBody, [])
    expect(restored.tutorial.modules.dungeon_supply?.done, '旧进度丢了 ⇒ 玩家被重教一遍').toBe(true)
    // ⚠ 旧 id 不留在存档里（模块表里没有它们 ⇒ 不留黑洞）
    expect(restored.tutorial.modules.dungeon_relic).toBeUndefined()
  })
})
