/**
 * 「确认落库」通道（`tutorial.ack`）单测（细化稿 §12 R9 的落地方案）。
 *
 * ## 为什么有这条通道
 *
 * 四条**纯查看型**教学（营地名册 / 背包物资 / 图鉴 / 队伍重整）在服务端
 * **没有**对应业务动作 —— 服务端不知道「玩家看了哪个界面」。
 * 而教学进度必须落库（铁律 #11：只有服务端能写存档）⇒ 需要一条确认通道：
 * **客户端声明 + 服务端校验归属**。
 *
 * ## 守什么
 *
 * 1. **配置**：四条纯查看型教学都有确认通道，其余 16 条没有；
 *    通道的事件类型与模块的 `completeOn` 对得上。
 * 2. **协议层**：负载形状校验（模块 id / 目标 id）。
 * 3. **服务端校验**：四条拒绝理由各拒一次
 *    —— 模块不存在 / 没有确认通道 / 前置条件不成立 / 目标不属于玩家。
 * 4. **落库**：确认后进度真的写进存档（`done` / `doneBy` / `doneAt`），
 *    幂等（重复确认不重复写），失败**不写**存档。
 * 5. **死路护栏**：确认通道自身**永不受限**（锁了玩家就永远确认不了）。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { Rng } from '../../src/core/rng.ts'
import { applyAction, type ActionContext, type TutorialAckResult } from '../../src/core/systems/actions.ts'
import { parseGameAction } from '../../src/core/systems/action-protocol.ts'
import { moduleProgressOf, moduleTriggered } from '../../src/core/systems/tutorial.ts'
import {
  ACTION_RESTRICTION_POLICY,
  TUTORIAL_MODULES,
  TUTORIAL_MODULE_INDEX,
  type TutorialModuleId,
} from '../../src/core/config/tutorial.ts'
import type { SaveData } from '../../src/core/model/types.ts'

const NOW = 1_700_000_000_000

/** 四条纯查看型教学（服务端没有对应业务动作的那几条） */
const VIEW_ONLY_MODULES: TutorialModuleId[] = ['temple_roster', 'backpack_items', 'codex', 'rebirth']

function makeSave(): SaveData {
  return createNewSave(NOW, 7)
}

/** 给存档塞一名队员（项羽：SSR / 土 / 猛将） */
function giveHero(save: SaveData, id = 'xiangyu'): void {
  save.heroes[id] = createHeroState(id, NOW)
}

/** 造一个可执行动作的上下文 */
function makeCtx(save: SaveData): ActionContext {
  return {
    now: NOW,
    rng: Rng.fromSnapshot(save.rng.seed || 7, save.rng.counter),
    randomSeed: () => 987654321,
  }
}

/** 走真实动作链路发一次确认 */
function ack(save: SaveData, moduleId: string, targetId?: string) {
  return applyAction(save, { type: 'tutorial.ack', moduleId, targetId }, makeCtx(save))
}

// ─────────────────────────── 配置 ───────────────────────────

describe('确认通道 · 配置', () => {
  it('四条纯查看型教学都有确认通道，其余 16 条没有', () => {
    const withAck = TUTORIAL_MODULES.filter((m) => m.ack).map((m) => m.id)
    expect(withAck.sort()).toEqual([...VIEW_ONLY_MODULES].sort())
  })

  it('通道的事件类型与模块的 completeOn 对得上（否则确认了也不会完成）', () => {
    for (const id of VIEW_ONLY_MODULES) {
      const def = TUTORIAL_MODULE_INDEX.get(id)!
      expect(def.ack).toBeTruthy()
      expect(def.completeOn).toContain(def.ack!.event)
    }
  })

  it('通道的目标类型与事件类型匹配（hero 型 ⇒ 事件带 heroId，item 型 ⇒ 事件带 itemId）', () => {
    const expectTarget: Record<string, string> = {
      'temple.rosterViewed': 'hero',
      'codex.viewed': 'hero',
      'item.viewed': 'item',
      'rebirth.explained': 'none',
    }
    for (const id of VIEW_ONLY_MODULES) {
      const def = TUTORIAL_MODULE_INDEX.get(id)!
      expect(def.ack!.target).toBe(expectTarget[def.ack!.event])
    }
  })

  it('确认通道自身**永不受限**（锁了玩家就确认不了 ⇒ 死路）', () => {
    expect(ACTION_RESTRICTION_POLICY['tutorial.ack']).toBe('never')
  })

  it('限制闸门已在 P2 逐条打开（确认通道接线后），且确认通道自身永不受限', () => {
    const save = makeSave()
    giveHero(save)
    for (const id of VIEW_ONLY_MODULES) {
      expect(TUTORIAL_MODULE_INDEX.get(id)!.restrictionPending).toBe(false)
    }
    // `rebirth.do` 是 `rebirth` 教学唯一会锁的动作 ⇒ 教学完成前它真的被锁
    expect(TUTORIAL_MODULE_INDEX.get('rebirth')!.restricted).toContain('rebirth.do')
    // ⚠ **确认通道本身永不受限** ⇒ 玩家发得出确认（否则锁住就是死路，铁律 #22）
    expect(ACTION_RESTRICTION_POLICY['tutorial.ack']).toBe('never')
  })
})

// ─────────────────────────── 协议层 ───────────────────────────

describe('确认通道 · 协议层', () => {
  it('合法负载能解析', () => {
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'temple_roster', targetId: 'xiangyu' })).toEqual({
      type: 'tutorial.ack',
      moduleId: 'temple_roster',
      targetId: 'xiangyu',
    })
  })

  it('目标可以省略（`target: "none"` 的教学不需要目标）', () => {
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'rebirth' })).toEqual({
      type: 'tutorial.ack',
      moduleId: 'rebirth',
    })
  })

  it('缺模块 id / 模块 id 超长 / 目标 id 为空串 ⇒ 协议级拒绝', () => {
    expect(parseGameAction({ type: 'tutorial.ack' })).toBeNull()
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'x'.repeat(65) })).toBeNull()
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'codex', targetId: '' })).toBeNull()
  })
})

// ─────────────────────────── 服务端校验 ───────────────────────────

describe('确认通道 · 服务端校验', () => {
  it('模块不存在 ⇒ NOT_FOUND', () => {
    const save = makeSave()
    const res = ack(save, 'no_such_module')
    expect(res.ok).toBe(false)
    expect(res.ok ? null : res.code).toBe('NOT_FOUND')
  })

  it('该教学**没有**确认通道 ⇒ TUTORIAL_ACK_INVALID（ack 不能给普通模块走捷径）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    const res = ack(save, 'team_preset')
    expect(res.ok).toBe(false)
    expect(res.ok ? null : res.code).toBe('TUTORIAL_ACK_INVALID')
  })

  it('该教学**当前未触发** ⇒ TUTORIAL_ACK_INVALID（前置条件不成立）', () => {
    const save = makeSave()
    // 一名队员都没有 ⇒ `temple_roster` 的触发谓词不成立
    const res = ack(save, 'temple_roster', 'xiangyu')
    expect(res.ok).toBe(false)
    expect(res.ok ? null : res.code).toBe('TUTORIAL_ACK_INVALID')
  })

  it('确认目标**不是玩家的队员** ⇒ TUTORIAL_ACK_INVALID', () => {
    const save = makeSave()
    giveHero(save)
    const res = ack(save, 'temple_roster', 'not_owned_hero')
    expect(res.ok).toBe(false)
    expect(res.ok ? null : res.code).toBe('TUTORIAL_ACK_INVALID')
  })

  it('确认目标**不是玩家的物资** ⇒ TUTORIAL_ACK_INVALID', () => {
    const save = makeSave()
    save.items.expBookSmall = 3
    const res = ack(save, 'backpack_items', 'not_owned_item')
    expect(res.ok).toBe(false)
    expect(res.ok ? null : res.code).toBe('TUTORIAL_ACK_INVALID')
  })

  it('目标型教学**不给目标** ⇒ TUTORIAL_ACK_INVALID', () => {
    const save = makeSave()
    giveHero(save)
    const res = ack(save, 'temple_roster')
    expect(res.ok).toBe(false)
    expect(res.ok ? null : res.code).toBe('TUTORIAL_ACK_INVALID')
  })

  it('校验失败时**存档一个字节都没变**（不写教学进度）', () => {
    const save = makeSave()
    giveHero(save)
    const before = JSON.stringify(save.tutorial)
    const res = ack(save, 'temple_roster', 'not_owned_hero')
    expect(res.ok).toBe(false)
    expect(JSON.stringify(save.tutorial)).toBe(before)
    expect(moduleProgressOf(save, 'temple_roster').done).toBe(false)
  })

  it('通道事件类型与 completeOn 对不上时**拒绝**（否则点了「知道了」却什么都没发生 ⇒ 死路）', () => {
    const save = makeSave()
    giveHero(save)
    const def = TUTORIAL_MODULE_INDEX.get('temple_roster')!
    const original = def.completeOn
    // 临时改坏配置：通道指向一个这条模块不完成的事件
    ;(def as unknown as { completeOn: readonly string[] }).completeOn = ['hero.fed']
    try {
      const res = ack(save, 'temple_roster', 'xiangyu')
      expect(res.ok).toBe(false)
      expect(res.ok ? null : res.code).toBe('TUTORIAL_ACK_INVALID')
    } finally {
      ;(def as unknown as { completeOn: readonly string[] }).completeOn = original
    }
  })
})

// ─────────────────────────── 落库 ───────────────────────────

describe('确认通道 · 落库', () => {
  it('确认成功 ⇒ 教学完成并写进存档（含完成凭证与时间戳）', () => {
    const save = makeSave()
    giveHero(save)
    const res = ack(save, 'temple_roster', 'xiangyu')
    expect(res.ok).toBe(true)
    expect(res.ok ? res.result : null).toEqual({ moduleId: 'temple_roster', completed: true })

    const progress = moduleProgressOf(save, 'temple_roster')
    expect(progress.done).toBe(true)
    expect(progress.started).toBe(true)
    expect(progress.doneBy).toBe('temple.rosterViewed')
    expect(progress.doneAt).toBe(NOW)
  })

  it('确认完成后该教学**不再触发**', () => {
    const save = makeSave()
    giveHero(save)
    expect(moduleTriggered(save, 'temple_roster', NOW)).toBe(true)
    ack(save, 'temple_roster', 'xiangyu')
    expect(moduleTriggered(save, 'temple_roster', NOW)).toBe(false)
  })

  it('**幂等**：重复确认不重复写（completed 变 false，完成时间戳不变）', () => {
    const save = makeSave()
    giveHero(save)
    ack(save, 'temple_roster', 'xiangyu')
    const first = moduleProgressOf(save, 'temple_roster')
    const res = ack(save, 'temple_roster', 'xiangyu')
    expect(res.ok).toBe(true)
    expect(res.ok ? (res.result as TutorialAckResult).completed : null).toBe(false)
    const second = moduleProgressOf(save, 'temple_roster')
    expect(second.doneAt).toBe(first.doneAt)
    expect(second.doneBy).toBe(first.doneBy)
  })

  it('物资型教学：确认自己拥有的物资即可完成', () => {
    const save = makeSave()
    save.items.expBookSmall = 3
    const res = ack(save, 'backpack_items', 'expBookSmall')
    expect(res.ok).toBe(true)
    expect(moduleProgressOf(save, 'backpack_items').doneBy).toBe('item.viewed')
  })

  it('说明型教学（`target: "none"`）：不需要目标，前置条件成立即可确认', () => {
    const save = makeSave()
    giveHero(save)
    // 队伍重整的触发条件：任一队员 ≥ 120 级 且 通关第 5 章
    save.heroes.xiangyu.level = 120
    save.campaign.clearedStage = 155
    const res = ack(save, 'rebirth')
    expect(res.ok).toBe(true)
    expect(moduleProgressOf(save, 'rebirth').doneBy).toBe('rebirth.explained')
  })

  it('确认一条教学**不影响其它教学**', () => {
    const save = makeSave()
    giveHero(save)
    save.items.expBookSmall = 3
    ack(save, 'temple_roster', 'xiangyu')
    expect(moduleProgressOf(save, 'temple_roster').done).toBe(true)
    expect(moduleProgressOf(save, 'codex').done).toBe(false)
    expect(moduleProgressOf(save, 'backpack_items').done).toBe(false)
    expect(moduleProgressOf(save, 'rebirth').done).toBe(false)
  })

  it('确认**不产生任何资源变化**（教学不给资源、不改战力）', () => {
    const save = makeSave()
    giveHero(save)
    const silver = save.player.silver
    const crystals = save.player.crystals
    const items = JSON.stringify(save.items)
    ack(save, 'temple_roster', 'xiangyu')
    expect(save.player.silver).toBe(silver)
    expect(save.player.crystals).toBe(crystals)
    expect(JSON.stringify(save.items)).toBe(items)
  })
})
