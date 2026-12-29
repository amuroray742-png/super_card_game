/**
 * **出手顺序预览**（设计稿 §6「编队与预设」入口）。
 *
 * ⚠ 核心口径：编队页的「预计首回合顺序」**必须**与实战一致——
 *   预览与实战共用 `computeTurnOrder`（`core/systems/battle.ts`），
 *   两处各写一套排序规则 ⇒ 玩家按预览排的队，实战完全不是那么回事。
 */
import { describe, expect, it } from 'vitest'
import { computeTurnOrder, runBattle } from '../../src/core/systems/battle.ts'
import {
  orderImpact,
  previewSupportLinks,
  previewTeamOrder,
} from '../../src/core/systems/formation-preview.ts'
import { PVE_TACTICS } from '../../src/core/config/economy.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { buildPveContext, buildTeam } from '../../src/core/systems/derive.ts'
import { getEnemy } from '../../src/core/config/enemies.ts'
import { makeBattleUnit } from './helpers.ts'
import type { SaveData } from '../../src/core/model/types.ts'

/** 造一份带队伍与等级的存档。 */
function makeSave(ids: string[], level = 60, star = 4): SaveData {
  const save = createNewSave(1_700_000_000_000, 12345)
  ids.forEach((id, i) => {
    const state = createHeroState(id, 1_700_000_000_000)
    state.level = level
    state.star = star
    save.heroes[id] = state
    save.team.slots[i] = id
  })
  return save
}

describe('预览顺序 = 实战顺序', () => {
  it('编队预览的首回合顺序与实战一致', () => {
    const save = makeSave(['xiangyu', 'hanxin', 'zhugeliang', 'jeannedarc'])
    const preview = previewTeamOrder(save)

    const ctx = buildPveContext(save, 7)
    const result = runBattle({
      // ⚠ `runBattle` 收的是**英灵运行时 + 敌人定义**，内部装配战斗单位——
      //   预览那边用的是同一个 `buildAllyUnits`（同一份口径）。
      allies: buildTeam(save),
      enemies: [getEnemy('wanderer')],
      enemyScale: 1,
      // ⚠ 必须用 `buildPveContext`（含羁绊 / 永久加成）——预览与实战用的是同一份上下文，
      //   少了羁绊修正的话速度不同 ⇒ 顺序会差一格。
      ctx,
    })
    // 实战首回合我方的行动顺序（按日志出现顺序取我方行动者）
    const allyIds = new Set(result.roster.filter((u) => u.side === 'ally').map((u) => u.id))
    const firstRoundActors: string[] = []
    for (const entry of result.log) {
      if (entry.round !== 1) continue
      if (entry.kind !== 'skill') continue
      if (!allyIds.has(entry.actorId)) continue
      if (!firstRoundActors.includes(entry.actorId)) firstRoundActors.push(entry.actorId)
    }

    const previewIds = preview.map((p) => p.id)
    // 预览顺序里先出现的人，在实战第一回合里也应该先出手
    const firstPreview = previewIds[0]
    expect(firstRoundActors[0]).toBe(firstPreview)
    // 每一对相邻的预览顺序，实战里也保持先后
    for (let i = 0; i + 1 < previewIds.length; i++) {
      const a = firstRoundActors.indexOf(previewIds[i])
      const b = firstRoundActors.indexOf(previewIds[i + 1])
      if (a < 0 || b < 0) continue
      expect(a, `${previewIds[i]} 与 ${previewIds[i + 1]} 的实战先后与预览不一致`).toBeLessThan(b)
    }
    const allies = result.roster.filter((u) => u.side === 'ally')
    expect(allies.length).toBe(preview.length)
  })

  it('预览带出真实槽位与前/后排', () => {
    const save = makeSave(['xiangyu', 'hanxin', 'zhugeliang'])
    const preview = previewTeamOrder(save)
    // ⚠ 预览是**按出手顺序**排的 ⇒ 槽位要另行排序后比对
    const bySlot = [...preview].sort((a, b) => a.slot - b.slot)
    expect(bySlot.map((p) => p.slot)).toEqual([0, 1, 2])
    expect(bySlot.every((p) => p.row === 'front')).toBe(true)
    expect(preview.every((p) => p.spd > 0)).toBe(true)
  })

  it('空编队 ⇒ 空预览', () => {
    expect(previewTeamOrder(createNewSave(1_700_000_000_000, 1))).toEqual([])
  })
})

describe('换装影响', () => {
  it('顺序没变 ⇒ 没有受影响的人', () => {
    const save = makeSave(['xiangyu', 'hanxin', 'zhugeliang'])
    const before = previewTeamOrder(save)
    const after = previewTeamOrder(save)
    const impact = orderImpact(before, after)
    expect(impact.changed).toBe(false)
    expect(impact.swapped).toBeNull()
  })

  it('两个人换位 ⇒ 报告出来', () => {
    const a = { id: 'a', name: 'A', spd: 100, slot: 0, row: 'front' as const }
    const b = { id: 'b', name: 'B', spd: 200, slot: 1, row: 'front' as const }
    const before = [b, a]
    const after = [a, b]
    const impact = orderImpact(before, after)
    expect(impact.changed).toBe(true)
    expect(impact.swapped).not.toBeNull()
  })
})

describe('排序规则（唯一出处）', () => {
  it('按有效速度降序', () => {
    const slow = makeBattleUnit({
      id: 'slow',
      side: 'ally',
      slot: 0,
      stats: { atk: 1, def: 0, hp: 100, spd: 50, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100,
      maxHp: 100,
    })
    const fast = makeBattleUnit({
      id: 'fast',
      side: 'ally',
      slot: 1,
      stats: { atk: 1, def: 0, hp: 100, spd: 200, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
      hp: 100,
      maxHp: 100,
    })
    const order = computeTurnOrder([slow, fast], true)
    expect(order[0].id).toBe('fast')
  })

  it('同速按 id 稳定排序（可复现）', () => {
    const mk = (id: string) =>
      makeBattleUnit({
        id,
        side: 'ally',
        slot: 0,
        stats: { atk: 1, def: 0, hp: 100, spd: 100, crit: 0, cdmg: 0, dodge: 0, hit: 1, res: 0 },
        hp: 100,
        maxHp: 100,
      })
    const a = computeTurnOrder([mk('bbb'), mk('aaa')], true)
    const b = computeTurnOrder([mk('aaa'), mk('bbb')], true)
    expect(a.map((u) => u.id)).toEqual(b.map((u) => u.id))
  })
})

describe('相生支援链预览', () => {
  it('只列真正相生的链', () => {
    const save = makeSave(['napoleon', 'xiangyu', 'libai'])
    const links = previewSupportLinks(save)
    const names = links.map((l) => `${l.sourceName}->${l.targetName}`)
    // 拿破仑（火）→ 项羽（土）相生；→ 李白（火）不相生
    expect(names).toContain('拿破仑->项羽')
    expect(names).not.toContain('拿破仑->李白')
  })

  it('相生链给出标称量 → 实际量', () => {
    const save = makeSave(['napoleon', 'xiangyu'])
    const links = previewSupportLinks(save)
    const link = links.find((l) => l.targetName === '项羽')
    expect(link).toBeDefined()
    expect(link!.factor).toBe(1.2)
    expect(link!.unit).toBe('percent')
    expect(link!.amount).toBeCloseTo(PVE_TACTICS.boost * 1.2)
  })

  it('队伍里没有支援技 ⇒ 没有链', () => {
    const save = makeSave(['xiangyu', 'hanxin'])
    expect(previewSupportLinks(save).length).toBe(0)
  })
})
