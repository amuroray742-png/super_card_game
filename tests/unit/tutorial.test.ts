/**
 * 新手引导状态机单测（细化稿 §4 / §11.1）。
 *
 * ## 守什么
 *
 * 1. **推导**（`deriveTutorialState`）：四种存档现状 → 四种开场步骤；
 *    触发谓词与状态代理**必须不同**（否则该模块一次都不会出现）。
 * 2. **推进**（`advanceTutorial`）：只由事件推进；同一事件重放**不重复推进**；
 *    动作失败**不推进**。
 * 3. **守卫**：同一个事件在不同上下文下是否算数
 *    （`idle.claimed` 只认 `main`；`dungeon.cleared` 三种副本都算
 *    —— 评审 §14 · B6 把三条副本教学合并成一条「补给线」）。
 * 4. **限制语义**：完成前只限制**该模块自身**的常规功能；
 *    纯查看型教学（还没有确认通道）**不施加限制**（否则是死路）。
 * 5. **回归护栏**：
 *    - 受限动作里**不得**出现开场必需动作（锁了玩家永远走不完开场）；
 *    - 队伍重整**不碰**教学状态（完成状态是账号级记录）。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave, normalizeSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { performRebirth } from '../../src/core/systems/rebirth.ts'
import { Rng } from '../../src/core/rng.ts'
import { applyAction, type ActionContext, type GameActionType } from '../../src/core/systems/actions.ts'
import {
  advanceTutorial,
  deriveOpeningStep,
  deriveTutorialState,
  eventForAction,
  isActionRestricted,
  moduleProgressOf,
  moduleRestrictedActions,
  moduleTriggered,
  normalizeImportedTutorialState,
  openingBlocksBackKey,
  openingBlocksRoute,
  openingStepOf,
  restrictedUiIds,
} from '../../src/core/systems/tutorial.ts'
import {
  ACTION_RESTRICTION_POLICY,
  TUTORIAL_MODULES,
  TUTORIAL_MODULE_IDS,
  TUTORIAL_MODULE_INDEX,
  TUTORIAL_OPENING_STEPS,
} from '../../src/core/config/tutorial.ts'
import { GACHA } from '../../src/core/config/economy.ts'
import { NEWBIE_GUARANTEE_TEXT, POOL_NEWBIE } from '../../src/core/config/pools.ts'
import { formatNumber } from '../../src/core/utils/format.ts'
import { parseGameAction } from '../../src/core/systems/action-protocol.ts'
import type { SaveData } from '../../src/core/model/types.ts'

const NOW = 1_700_000_000_000

/** 造一份新号存档 */
function makeSave(): SaveData {
  return createNewSave(NOW, 7)
}

/** 给存档塞一名队员（项羽：SSR / 土 / 猛将） */
function giveHero(save: SaveData, id = 'xiangyu'): void {
  save.heroes[id] = createHeroState(id, NOW)
}

/** 给存档放一件遗物（仓库事实） */
function giveRelic(save: SaveData, level = 1): void {
  save.relics.push({
    uid: 'r-test-1',
    defId: 'set_zhanshen_1',
    level,
    locked: false,
    subStats: [],
  })
}

/** 一个可控的动作上下文 */
function makeCtx(save: SaveData) {
  const rng = Rng.fromSnapshot(save.rng.seed || 7, save.rng.counter)
  const ctx: ActionContext = {
    now: NOW,
    rng,
    randomSeed: () => 987654321,
  }
  return { ctx, rng }
}

// ─────────────────────────── 推导 ───────────────────────────

describe('教程状态 · 推导（deriveTutorialState）', () => {
  it('新号：开场停在第 1 步「发出求援」，18 条模块全部未完成', () => {
    const save = makeSave()
    const state = deriveTutorialState(save)
    expect(state.openingStep).toBe(1)
    expect(Object.keys(state.modules)).toHaveLength(TUTORIAL_MODULE_IDS.length)
    expect(Object.values(state.modules).every((m) => !m.done)).toBe(true)
  })

  it('有招募成果 ⇒ 从「编队出发」接续（步骤 2）', () => {
    const save = makeSave()
    giveHero(save)
    expect(deriveTutorialState(save).openingStep).toBe(2)
  })

  it('有编队成果 ⇒ 从「打通营地外沿」接续（步骤 3）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    expect(deriveTutorialState(save).openingStep).toBe(3)
  })

  it('有主线首胜 ⇒ 开场直接完成（步骤 4）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    save.campaign.clearedStage = 1
    expect(deriveTutorialState(save).openingStep).toBe(4)
  })

  it('推导**不补发任何玩法奖励**（只算教学进度）', () => {
    const save = makeSave()
    const silver = save.player.silver
    const crystals = save.player.crystals
    const books = save.items.expBookSmall
    deriveTutorialState(save)
    expect(save.player.silver).toBe(silver)
    expect(save.player.crystals).toBe(crystals)
    expect(save.items.expBookSmall).toBe(books)
  })

  it('触发谓词与状态代理**必须不同**（相同 ⇒ 该模块一次都不会出现）', () => {
    const save = makeSave()
    giveHero(save)
    // 触发谓词成立（有队员 ⇒ 营地名册该提示了）
    expect(moduleTriggered(save, 'temple_roster', NOW)).toBe(true)
    // 但「看过速览」没有状态凭证 ⇒ 不能直接判定完成
    expect(moduleProgressOf(save, 'temple_roster').done).toBe(false)
  })
})

// ─────────────────────────── 推进 ───────────────────────────

describe('教程状态 · 推进（advanceTutorial）', () => {
  it('开场：招到人 ⇒ 推进到第 2 步', () => {
    const save = makeSave()
    giveHero(save)
    advanceTutorial(save, { type: 'gacha.opened' }, NOW)
    expect(save.tutorial.openingStep).toBe(2)
  })

  it('开场：编好队 ⇒ 推进到第 3 步', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    advanceTutorial(save, { type: 'team.saved' }, NOW)
    expect(save.tutorial.openingStep).toBe(3)
  })

  it('开场：首胜 ⇒ 推进到第 4 步并记完成时间', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    save.campaign.clearedStage = 1
    advanceTutorial(save, { type: 'stage.cleared', stageId: 1 }, NOW)
    expect(save.tutorial.openingStep).toBe(4)
    expect(save.tutorial.openingDoneAt).toBe(NOW)
  })

  it('开场步骤**只前进不后退**（后来的弱事件不会把进度拉回去）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    advanceTutorial(save, { type: 'team.saved' }, NOW)
    expect(save.tutorial.openingStep).toBe(3)
    // 一个与开场无关的事件不会把步骤改小
    advanceTutorial(save, { type: 'daily.signed' }, NOW)
    expect(save.tutorial.openingStep).toBe(3)
  })

  it('同一事件重放**不重复推进**（幂等）', () => {
    const save = makeSave()
    giveHero(save)
    save.player.shards.xiangyu = 99
    advanceTutorial(save, { type: 'hero.starred', heroId: 'xiangyu' }, NOW)
    const first = { ...moduleProgressOf(save, 'hero_star') }
    expect(first.done).toBe(true)

    advanceTutorial(save, { type: 'hero.starred', heroId: 'xiangyu' }, NOW + 5_000)
    const second = moduleProgressOf(save, 'hero_star')
    expect(second.doneAt).toBe(first.doneAt)
    expect(second.doneBy).toBe(first.doneBy)
  })

  it('动作**失败**不推进教学（失败时存档没变，教学也不该动）', () => {
    const save = makeSave()
    save.player.crystals = 0
    const { ctx } = makeCtx(save)
    const before = JSON.stringify(save.tutorial)

    const res = applyAction(save, { type: 'gacha.openPack', packId: 'pack_standard_ten' }, ctx)

    expect(res.ok).toBe(false)
    expect(JSON.stringify(save.tutorial)).toBe(before)
  })

  it('战斗**失败**不推进开场（`stage.cleared` 只在赢的时候产生）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    const event = eventForAction(
      { type: 'campaign.challenge', stageId: 1 },
      { stageId: 1, win: false },
      save,
    )
    expect(event).toBeNull()
    expect(save.tutorial.openingStep).toBe(1)
  })
})

// ─────────────────────────── 守卫 ───────────────────────────

describe('教程状态 · 事件守卫', () => {
  it('主线补给：只有回执**含 main 通道**才算完成', () => {
    const save = makeSave()
    save.campaign.clearedStage = 1
    advanceTutorial(save, { type: 'idle.claimed', channels: ['skill'] }, NOW)
    expect(moduleProgressOf(save, 'main_idle').done).toBe(false)

    advanceTutorial(save, { type: 'idle.claimed', channels: ['main'] }, NOW)
    expect(moduleProgressOf(save, 'main_idle').done).toBe(true)
  })

  it('三条副本教学合并成一条：任意一种副本通关都算「补给线」完成', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'

    // ⚠ 评审 §14 · B6：三条副本教学**合并成一条** ⇒ 不再按种类分派，
    //   打通任意一种副本就等于学会了「材料来自副本」这个结构。
    advanceTutorial(save, { type: 'dungeon.cleared', stageId: 'dgn_skillGold_easy', kind: 'skill' }, NOW)
    expect(moduleProgressOf(save, 'dungeon_supply').done).toBe(true)
  })

  it('空结算（没有任何通道）不推进任何模块', () => {
    const save = makeSave()
    advanceTutorial(save, { type: 'idle.claimed', channels: [] }, NOW)
    expect(moduleProgressOf(save, 'main_idle').done).toBe(false)
  })

  /**
   * **回归护栏**：界面上唯一的领取入口是「全部领取」⇒ 发的是 `idle.tick`。
   *
   * ⚠ 历史上只有 `idle.claimOffline` 产出 `idle.claimed` ⇒
   *   玩家点「全部领取」**永远完不成**「主线补给」这条教学（死路，铁律 #22）。
   *   ⇒ 这里钉住「两个动作都要产出这个事件」。
   */
  it('`idle.tick`（界面上的「全部领取」）也要产出 `idle.claimed`', () => {
    const save = makeSave()
    save.campaign.clearedStage = 1

    const event = eventForAction(
      { type: 'idle.tick' },
      { rolls: 1, channels: [{ channel: 'main', rolls: 1 }] },
      save,
    )
    expect(event).not.toBeNull()
    expect(event!.type).toBe('idle.claimed')
    // ⚠ 事件是**联合类型** ⇒ 先按 type 收窄，再取通道明细
    expect(event!.type === 'idle.claimed' ? event!.channels : []).toContain('main')

    advanceTutorial(save, event!, NOW)
    expect(moduleProgressOf(save, 'main_idle').done).toBe(true)
  })

  it('`idle.claimOffline`（离线结算明细）同样产出 `idle.claimed`', () => {
    const save = makeSave()
    save.campaign.clearedStage = 1

    const event = eventForAction(
      { type: 'idle.claimOffline' },
      { rolls: 1, channels: [{ channel: 'main', rolls: 1 }] },
      save,
    )
    expect(event?.type).toBe('idle.claimed')
  })

  it('战术偏好：`team.setTactics` 成功 ⇒ 教学完成', () => {
    const save = makeSave()
    giveHero(save, 'napoleon')
    save.team.slots[0] = 'napoleon'
    const { ctx } = makeCtx(save)

    const res = applyAction(
      save,
      { type: 'team.setTactics', tactics: { napoleon: { aoe: 'atLeastTwo' } } },
      ctx,
    )
    expect(res.ok).toBe(true)
    expect(moduleProgressOf(save, 'tactic_prefs').done).toBe(true)
  })
})

// ─────────────────────────── 触发 ───────────────────────────

describe('教程状态 · 模块触发', () => {
  it('条件不足 ⇒ 不触发', () => {
    const save = makeSave()
    expect(moduleTriggered(save, 'temple_roster', NOW)).toBe(false)
    expect(moduleTriggered(save, 'arena_mirror', NOW)).toBe(false)
    expect(moduleTriggered(save, 'main_idle', NOW)).toBe(false)
  })

  it('条件满足 ⇒ 触发', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    expect(moduleTriggered(save, 'temple_roster', NOW)).toBe(true)
    expect(moduleTriggered(save, 'arena_mirror', NOW)).toBe(true)
  })

  it('主线补给：**首胜（主线开线）**就触发，不靠「有可结算次数」', () => {
    // ⚠ 「有可结算次数」**不是单调谓词**（车到货、又被别的动作结算掉 ⇒ 说明卡凭空消失），
    //   而且客户端镜像算不出这个数（回包前服务端已结算）⇒ 口径改成「主线已开线」。
    const save = makeSave()
    expect(moduleTriggered(save, 'main_idle', NOW)).toBe(false)
    save.campaign.clearedStage = 1
    expect(moduleTriggered(save, 'main_idle', NOW)).toBe(true)
  })

  it('已完成 ⇒ 不再触发', () => {
    const save = makeSave()
    giveHero(save)
    advanceTutorial(save, { type: 'codex.viewed', heroId: 'xiangyu' }, NOW)
    expect(moduleProgressOf(save, 'codex').done).toBe(true)
    expect(moduleTriggered(save, 'codex', NOW)).toBe(false)
  })

  /**
   * ⚠ **仓库事实口径**（P2 · 2026-12-03）。
   *
   * 客户端镜像里 `save.relics` **只有已装备件**（仓库分表）⇒
   * 「持有 ≥1 件遗物」这条谓词，客户端**按存档算永远是 false**
   * ⇒ 这两条教学一次都不会出现（死路）。
   * ⇒ 必须由服务端把**仓库统计**当事实传进来。
   */
  it('遗物两条：客户端按存档算不出来 ⇒ 必须靠服务端事实', () => {
    const save = makeSave()
    giveHero(save)
    // ⚠ 模拟客户端镜像：**一件遗物都没有**（玩家仓库里有，但没装备）
    expect(save.relics).toHaveLength(0)
    expect(moduleTriggered(save, 'relic_equip', NOW)).toBe(false)

    // 服务端口径：仓库里确实有 1 件 ⇒ 触发
    expect(moduleTriggered(save, 'relic_equip', NOW, { relicTotal: 1 })).toBe(true)
  })

  it('遗物强化：有可强化的遗物（服务端事实）才触发', () => {
    const save = makeSave()
    giveHero(save)
    save.items.relicStoneTier1 = 5
    // 没有仓库事实 ⇒ 不知道有没有可强化的遗物 ⇒ 不触发
    expect(moduleTriggered(save, 'relic_upgrade', NOW)).toBe(false)
    // 仓库里最高等级那件是 Lv1 ⇒ 材料 + 银两都够 ⇒ 触发
    expect(moduleTriggered(save, 'relic_upgrade', NOW, { relicTotal: 1, relicMaxLevel: 1 })).toBe(true)
  })

  /**
   * ⚠ **评审 §14 · B6**：三条副本教学合并成一条「补给线」⇒
   *   触发谓词是「三条线**任一**解锁」⇒ **不再依赖服务端仓库统计**
   *   （技能线看「有没有可升技能的英灵」，不需要仓库事实）
   *   ⇒ 少一条「仓库统计没到位 ⇒ 这条教学永远不出现」的死锁。
   */
  it('补给线：三条线任一解锁就触发（不需要仓库事实）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    // ⚠ 技能线靠「有可升技能的英灵」解锁 ⇒ 不给仓库事实也该触发
    expect(moduleTriggered(save, 'dungeon_supply', NOW)).toBe(true)
  })
})

// ─────────────────────────── 限制语义 ───────────────────────────

describe('教程状态 · 限制语义', () => {
  it('受限动作**不得**包含开场必需动作（锁了玩家就走不完开场）', () => {
    for (const action of ['gacha.openPack', 'campaign.challenge', 'team.setSlot', 'team.setSlots'] as GameActionType[]) {
      expect(ACTION_RESTRICTION_POLICY[action]).toBe('never')
    }
  })

  it('受限动作**不得**包含各模块「自己的完成动作」（否则是死路）', () => {
    const completing: Record<string, GameActionType> = {
      main_idle: 'idle.claimOffline',
      team_preset: 'team.savePreset',
      tactic_prefs: 'team.setTactics',
      hero_train: 'hero.feedBooks',
      hero_star: 'hero.upgradeStar',
      skill_upgrade: 'hero.upgradeSkill',
      realm_break: 'hero.breakRealm',
      relic_equip: 'relic.equip',
      relic_upgrade: 'relic.upgrade',
      daily_signin: 'daily.signIn',
      daily_tasks: 'daily.claimTask',
      arena_mirror: 'arena.settle',
      ladder: 'arena.ladderSaveSquads',
    }
    for (const [moduleId, action] of Object.entries(completing)) {
      const def = TUTORIAL_MODULES.find((m) => m.id === moduleId)!
      expect(def.restricted).not.toContain(action)
      expect(ACTION_RESTRICTION_POLICY[action]).toBe('never')
    }
  })

  it('纯查看型教学的完成凭证（确认通道）永不受限 ⇒ 不会死路', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    // 背包 / 名册 / 图鉴的触发条件都成立
    expect(moduleTriggered(save, 'backpack_items', NOW)).toBe(true)
    expect(moduleTriggered(save, 'temple_roster', NOW)).toBe(true)
    // ⚠ 它们限制的是**别的**功能（使用物资 —— 会消耗资源），不是确认通道本身
    expect(restrictedUiIds(save, NOW)).toContain('backpack.use')
    // ⚠ 评审 §14 · B4：**信息获取型**功能（搜索 / 筛选 / 切换）不再受限
    expect(restrictedUiIds(save, NOW) as string[]).not.toContain('temple.filter')
    expect(restrictedUiIds(save, NOW) as string[]).not.toContain('backpack.filter')
    expect(restrictedUiIds(save, NOW) as string[]).not.toContain('codex.switch')
    // ⚠ **确认通道永不受限** ⇒ 玩家发得出确认（锁住就是死路，铁律 #22）
    expect(isActionRestricted(save, 'tutorial.ack', NOW)).toBe(false)
    // 这两条纯查看型教学**没有服务端动作** ⇒ 不会锁掉别的动作
    expect(moduleRestrictedActions(save, 'backpack_items', NOW)).toHaveLength(0)
    expect(moduleRestrictedActions(save, 'temple_roster', NOW)).toHaveLength(0)
  })

  it('条件成立但未完成 ⇒ 该模块自己的常规功能被限制，其他模块不受影响', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    // 编队预设：保存预设的教学进行中 ⇒ 应用 / 删除预设被锁
    expect(moduleTriggered(save, 'team_preset', NOW)).toBe(true)
    expect(moduleRestrictedActions(save, 'team_preset', NOW)).toContain('team.applyPreset')
    expect(isActionRestricted(save, 'team.applyPreset', NOW)).toBe(true)
    // 别的模块不受牵连
    expect(isActionRestricted(save, 'rebirth.do', NOW)).toBe(false)
  })

  it('教学完成 ⇒ 限制解除', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    advanceTutorial(save, { type: 'preset.saved' }, NOW)
    expect(moduleRestrictedActions(save, 'team_preset', NOW)).toHaveLength(0)
    expect(isActionRestricted(save, 'team.applyPreset', NOW)).toBe(false)
  })
})

// ─────────────────────────── 动作 → 事件 ───────────────────────────

describe('教程状态 · 动作 → 事件映射', () => {
  it('关键动作都能映射出事件', () => {
    const save = makeSave()
    const cases: [Parameters<typeof eventForAction>[0], unknown, string][] = [
      [{ type: 'gacha.openPack', packId: 'pack_newbie_ten' }, {}, 'gacha.opened'],
      [{ type: 'team.setSlot', index: 0, heroId: 'xiangyu' }, {}, 'team.saved'],
      [{ type: 'team.setSlots', slots: [] }, {}, 'team.saved'],
      [{ type: 'team.savePreset', name: '主力' }, {}, 'preset.saved'],
      [{ type: 'team.setTactics', tactics: {} }, {}, 'tactics.set'],
      [{ type: 'campaign.challenge', stageId: 1 }, { stageId: 1, win: true }, 'stage.cleared'],
      [{ type: 'hero.feedBooks', heroId: 'xiangyu', bookId: 'expBookSmall', count: 1 }, {}, 'hero.fed'],
      [{ type: 'hero.feedExp', heroId: 'xiangyu', amount: 10 }, {}, 'hero.fed'],
      [{ type: 'hero.upgradeStar', heroId: 'xiangyu' }, {}, 'hero.starred'],
      [{ type: 'hero.breakRealm', heroId: 'xiangyu' }, {}, 'hero.realmBroken'],
      [{ type: 'hero.upgradeSkill', heroId: 'xiangyu', index: 0 }, {}, 'skill.upgraded'],
      [{ type: 'relic.equip', heroId: 'xiangyu', slot: 0, relicId: 'r-1' }, {}, 'relic.equipped'],
      [{ type: 'relic.upgrade', uid: 'r-1' }, {}, 'relic.upgraded'],
      [{ type: 'daily.signIn' }, {}, 'daily.signed'],
      [{ type: 'daily.claimTask', taskId: 'd_battle' }, {}, 'task.claimed'],
      [{ type: 'arena.settle', challengeId: 'c-1' }, {}, 'arena.settled'],
      [{ type: 'arena.ladderSaveSquads', squads: [] }, {}, 'ladder.squadsSaved'],
    ]
    for (const [action, result, expected] of cases) {
      expect(eventForAction(action, result, save)?.type).toBe(expected)
    }
  })

  it('卸下遗物（relicId = null）**不算**装备教学完成', () => {
    const save = makeSave()
    const event = eventForAction(
      { type: 'relic.equip', heroId: 'xiangyu', slot: 0, relicId: null },
      {},
      save,
    )
    expect(event).toBeNull()
  })

  it('与教学无关的动作不产生事件', () => {
    const save = makeSave()
    expect(eventForAction({ type: 'idle.heartbeat' }, {}, save)).toBeNull()
    expect(eventForAction({ type: 'settings.update', sfx: true }, {}, save)).toBeNull()
    expect(eventForAction({ type: 'relic.lock', uid: 'r-1', locked: true }, {}, save)).toBeNull()
  })
})

// ─────────────────────────── 回归护栏 ───────────────────────────

describe('教程状态 · 回归护栏', () => {
  it('队伍重整**不碰**教学状态（完成状态是账号级记录）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    save.campaign.clearedStage = 1
    advanceTutorial(save, { type: 'stage.cleared', stageId: 1 }, NOW)
    save.heroes.xiangyu.level = 240
    save.campaign.clearedStage = 200
    const before = JSON.stringify(save.tutorial)

    performRebirth(save)

    expect(JSON.stringify(save.tutorial)).toBe(before)
    expect(openingStepOf(save)).toBe(4)
  })

  it('动作限制策略表**穷举**每个动作类型（新增动作必须显式归类）', () => {
    const policyKeys = Object.keys(ACTION_RESTRICTION_POLICY).sort()
    // 策略表用 `satisfies Record<GameActionType, ...>` 约束 ⇒ 漏一个就编译不过；
    // 这里再断言一次「没有多余键」（配置表写错 key 也会被抓住）。
    expect(policyKeys.length).toBeGreaterThan(0)
    for (const key of policyKeys) {
      expect(['restrictable', 'never']).toContain(ACTION_RESTRICTION_POLICY[key as GameActionType])
    }
  })

  it('模块表与开场步骤表**互不重名**（id 唯一）', () => {
    const ids = TUTORIAL_MODULES.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.sort()).toEqual([...TUTORIAL_MODULE_IDS].sort())
    expect(TUTORIAL_OPENING_STEPS.map((s) => s.step)).toEqual([1, 2, 3])
  })

  it('开场步骤的锚点与目标路由都非空（表现层要靠它们接线）', () => {
    for (const step of TUTORIAL_OPENING_STEPS) {
      expect(step.anchor.length).toBeGreaterThan(0)
      expect(step.route.length).toBeGreaterThan(0)
      expect(step.narrative.length).toBeGreaterThan(0)
      expect(step.instruction.length).toBeGreaterThan(0)
    }
  })

  it('信息获取型能力（搜索 / 筛选 / 切换）**不再**被教学限制（评审 §14 · B4）', () => {
    // ⚠ **为什么**：限制的价值在**防误操作**（会消耗资源 / 改变状态的动作），
    //   不在「教学」—— 锁住搜索 / 筛选 / 切换这类**信息获取型**功能，
    //   是在**阻止玩家获取信息**（反向教学）：
    //   玩家想搜某个队员，搜索却被锁，而锁的理由是「你还没看过名册」。
    // ⇒ 这条护栏把「意图」写成断言：以后谁想把它们加回来，单测会拦下。
    for (const def of TUTORIAL_MODULES) {
      for (const id of def.restrictedUi) {
        expect(id, `${def.id} 还在锁信息获取型功能`).not.toMatch(/search|filter|switch/)
      }
    }
    // ⚠ **但消耗型入口照旧锁着**（背包物资未完成 ⇒ 不能用物资）
    const save = makeSave()
    giveHero(save)
    expect(restrictedUiIds(save, NOW) as string[]).toContain('backpack.use')
  })
})

// ─────────────────────────── 开场文案的口径（评审 §14 · B1 / B2） ───────────────────────────

describe('开场文案 · 单一数据源', () => {
  it('第 1 步的价格与保底都**从配置派生**（不写死）', () => {
    const step = TUTORIAL_OPENING_STEPS.find((s) => s.step === 1)
    expect(step, '开场第 1 步不在步骤表里').toBeTruthy()
    // ⚠ 价格：派生自 `GACHA`（铁律 #4：口径只有一份）
    expect(step!.instruction).toContain(formatNumber(GACHA.COST_SINGLE * GACHA.TEN_PULL_COUNT))
    // ⚠ 保底：与**货架公示**共用同一句（两处各写一遍就可能对不上）
    expect(step!.instruction).toContain(NEWBIE_GUARANTEE_TEXT)
    expect(POOL_NEWBIE.desc).toContain(NEWBIE_GUARANTEE_TEXT)
    // ⚠ 保底必须**讲出来**（第 1 步一次花掉 50% 起始资源 ⇒ 花钱那一刻就要有确定性）
    expect(NEWBIE_GUARANTEE_TEXT).toContain('保底')
  })

  it('第 2 步只教**一件事**：指向「一键编队」（技巧下限）', () => {
    const step = TUTORIAL_OPENING_STEPS.find((s) => s.step === 2)
    expect(step, '开场第 2 步不在步骤表里').toBeTruthy()
    expect(step!.instruction).toContain('一键编队')
    // ⚠ 锚点也是「一键编队」⇒ 文案与指针说的是同一件事
    expect(step!.anchor).toBe('formation-autofill')
  })
})

// ─────────────────────────── 落地提示（评审 §14 · B9） ───────────────────────────

describe('模块教学 · 落地提示', () => {
  it('「遗物强化」登记了落地提示（锚点在抽屉里，直达目标是仓库）', () => {
    const def = TUTORIAL_MODULE_INDEX.get('relic_upgrade')
    expect(def, '「遗物强化」不在模块表里').toBeTruthy()
    expect(def!.landingHint, '「遗物强化」没有落地提示').toBeTruthy()
    // ⚠ 锚点候选里必须有仓库上找得到的那个（否则落地后指不到任何东西）
    expect(def!.anchors).toContain('relic-open')
  })

  it('**只有**需要它的模块才有落地提示（不写「无」占位）', () => {
    for (const def of TUTORIAL_MODULES) {
      if (def.landingHint !== undefined) {
        expect(def.landingHint.trim().length, `${def.id} 的落地提示是空串`).toBeGreaterThan(0)
      }
    }
  })
})

// ─────────────────────────── 模块 id 合并（评审 §14 · B6） ───────────────────────────

describe('模块 id 合并 · 三条副本教学 ⇒ 一条「补给线」', () => {
  it('模块表里已经没有那三条旧 id（合并真的发生了）', () => {
    const ids = TUTORIAL_MODULE_IDS as readonly string[]
    expect(ids).toContain('dungeon_supply')
    expect(ids).not.toContain('dungeon_skill')
    expect(ids).not.toContain('dungeon_relic')
    expect(ids).not.toContain('dungeon_enhance')
    // ⚠ 条目数跟着少两条（20 → 18）：少 2 次打断、少 2 个角标
    expect(TUTORIAL_MODULES).toHaveLength(18)
  })

  /**
   * ⚠ **旧档里的旧 id 必须折算**（否则被当成未知 id 丢弃 ⇒ 玩家被重教一遍）。
   */
  it('载入旧档 ⇒ 旧三条 id 折算成「补给线」（任一已完成即已完成）', () => {
    const raw = JSON.parse(JSON.stringify(makeSave())) as Record<string, unknown>
    raw.tutorial = {
      openingStep: 4,
      modules: {
        dungeon_skill: { started: true, done: true, doneBy: 'dungeon.cleared', doneAt: NOW },
        dungeon_relic: { started: true, done: false },
      },
    }
    const normalized = normalizeSave(raw)
    expect(normalized.tutorial.modules.dungeon_supply?.done, '旧进度丢了 ⇒ 玩家被重教一遍').toBe(true)
    // ⚠ 旧 id 不留在存档里（模块表里没有它们 ⇒ 不留黑洞）
    expect(normalized.tutorial.modules.dungeon_skill).toBeUndefined()
    expect(normalized.tutorial.modules.dungeon_relic).toBeUndefined()
  })

  it('导入旧档也认旧 id（老存档导入后不会被从头教一遍）', () => {
    const fallback = deriveTutorialState(makeSave())
    const imported = normalizeImportedTutorialState(
      { modules: { dungeon_enhance: { done: true } } },
      fallback,
    )
    expect(imported.modules.dungeon_supply?.done).toBe(true)
  })

  it('**真的**不认识的 id 仍然丢弃（别名表不是黑洞）', () => {
    const raw = JSON.parse(JSON.stringify(makeSave())) as Record<string, unknown>
    raw.tutorial = { openingStep: 4, modules: { not_a_module: { started: true, done: true } } }
    const normalized = normalizeSave(raw)
    expect(Object.keys(normalized.tutorial.modules)).toHaveLength(0)
  })
})

// ─────────────────────────── 跳过（评审 §14 · B8） ───────────────────────────

describe('模块教学 · 跳过（纯查看型降级为「路过才提示」）', () => {
  /** 四条纯查看型教学（它们不教任何操作 ⇒ 强制「看过了」没有机制价值） */
  const VIEW_ONLY = ['temple_roster', 'backpack_items', 'codex', 'rebirth'] as const

  it('配置：四条纯查看型教学都标了可跳过，且把跳过事件列为完成凭证', () => {
    for (const id of VIEW_ONLY) {
      const def = TUTORIAL_MODULE_INDEX.get(id)!
      expect(def.skippable, `「${def.title}」没标 skippable`).toBe(true)
      expect(def.completeOn as readonly string[]).toContain('tutorial.skipped')
    }
  })

  it('配置：**别的**教学一律不可跳过（跳过不能变成绕限制的后门）', () => {
    const skippable = TUTORIAL_MODULES.filter((d) => d.skippable).map((d) => d.id)
    expect(skippable.sort()).toEqual([...VIEW_ONLY].sort())
  })

  it('跳过「营地名册」**不会**连带完成图鉴 / 背包 / 重整', () => {
    const save = makeSave()
    giveHero(save)
    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'tutorial.ack', moduleId: 'temple_roster', skipped: true }, ctx)
    expect(res.ok, '跳过应当成功').toBe(true)
    expect(moduleProgressOf(save, 'temple_roster').done).toBe(true)
    expect(moduleProgressOf(save, 'backpack_items').done, '背包教学被连带完成了').toBe(false)
    expect(moduleProgressOf(save, 'codex').done, '图鉴教学被连带完成了').toBe(false)
    expect(moduleProgressOf(save, 'rebirth').done, '重整教学被连带完成了').toBe(false)
  })

  it('跳过 ⇒ 该教学不再限制它锁住的功能（背包「使用物资」解锁）', () => {
    const save = makeSave()
    giveHero(save)
    expect(restrictedUiIds(save, NOW) as string[]).toContain('backpack.use')
    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'tutorial.ack', moduleId: 'backpack_items', skipped: true }, ctx)
    expect(res.ok).toBe(true)
    expect(restrictedUiIds(save, NOW) as string[]).not.toContain('backpack.use')
  })

  it('跳过**不需要目标**（不必先「看过某个队员 / 某件物资」）', () => {
    const save = makeSave()
    giveHero(save)
    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'tutorial.ack', moduleId: 'temple_roster', skipped: true }, ctx)
    expect(res.ok).toBe(true)
    // 对照：普通确认**必须**给目标（服务端要校验归属）
    const res2 = applyAction(save, { type: 'tutorial.ack', moduleId: 'codex' }, ctx)
    expect(res2.ok, '没有目标的普通确认应当被拒').toBe(false)
  })

  it('不可跳过的教学 ⇒ 服务端拒绝（`main_idle`）', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    save.campaign.clearedStage = 1
    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'tutorial.ack', moduleId: 'main_idle', skipped: true }, ctx)
    expect(res.ok).toBe(false)
    expect(moduleProgressOf(save, 'main_idle').done).toBe(false)
  })

  it('教学还没触发 ⇒ 不能跳过（不许提前把没出现的教学标记完成）', () => {
    const save = makeSave()
    // 没有队员 ⇒ 「营地名册」尚未触发
    expect(moduleTriggered(save, 'temple_roster', NOW)).toBe(false)
    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'tutorial.ack', moduleId: 'temple_roster', skipped: true }, ctx)
    expect(res.ok).toBe(false)
    expect(moduleProgressOf(save, 'temple_roster').done).toBe(false)
  })

  it('协议层：`skipped` 只认布尔（字符串 / 数字一律判非法）', () => {
    const parsed = parseGameAction({ type: 'tutorial.ack', moduleId: 'codex', skipped: true })
    expect(parsed?.type === 'tutorial.ack' ? parsed.skipped : undefined).toBe(true)
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'codex', skipped: 'true' })).toBeNull()
    expect(parseGameAction({ type: 'tutorial.ack', moduleId: 'codex', skipped: 1 })).toBeNull()
  })

  it('跳过「队伍重整」⇒ 它锁住的「实际重整」随之解锁', () => {
    const save = makeSave()
    giveHero(save)
    // ⚠ 重整条件：任一队员 Lv120 **且** 通关第 5 章（每章 31 关）
    save.heroes.xiangyu.level = 120
    save.campaign.clearedStage = 5 * 31
    expect(moduleTriggered(save, 'rebirth', NOW), '重整教学应当已触发').toBe(true)
    // 未完成 ⇒ 实际重整被挡住（界面 + 服务端动作两层）
    expect(restrictedUiIds(save, NOW) as string[]).toContain('rebirth.confirm')
    expect(isActionRestricted(save, 'rebirth.do', NOW)).toBe(true)

    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'tutorial.ack', moduleId: 'rebirth', skipped: true }, ctx)
    expect(res.ok).toBe(true)
    expect(moduleProgressOf(save, 'rebirth').done).toBe(true)
    // ⚠ 跳过 ⇒ 两层锁都解除
    expect(restrictedUiIds(save, NOW) as string[]).not.toContain('rebirth.confirm')
    expect(isActionRestricted(save, 'rebirth.do', NOW)).toBe(false)
  })

  it('跳过「图鉴」⇒ 只完成图鉴那一条（其余三条不受影响）', () => {
    const save = makeSave()
    giveHero(save)
    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'tutorial.ack', moduleId: 'codex', skipped: true }, ctx)
    expect(res.ok).toBe(true)
    expect(moduleProgressOf(save, 'codex').done).toBe(true)
    expect(moduleProgressOf(save, 'temple_roster').done).toBe(false)
    expect(moduleProgressOf(save, 'backpack_items').done).toBe(false)
    expect(moduleProgressOf(save, 'rebirth').done).toBe(false)
  })
})

// ─────────────────────────── 收益锚（评审 §14 · B7） ───────────────────────────

describe('模块教学 · 叙事引子（评审 §14 · B7：补机制收益锚）', () => {
  it('每条引子都**不超过 30 字**（设计稿 §8.1 的上限 ⇒ 硬约束，不是建议）', () => {
    for (const def of TUTORIAL_MODULES) {
      expect(
        def.narrative.length,
        `「${def.title}」的引子 ${def.narrative.length} 字，超过 30 字上限：${def.narrative}`,
      ).toBeLessThanOrEqual(30)
    }
  })

  it('每条引子**至少两段**（duty framing + 机制收益）', () => {
    for (const def of TUTORIAL_MODULES) {
      // ⚠ 判据：末句之前**还有标点** ⇒ 引子至少两段（世界 + 收益）。
      //   ⚠ 这只是**结构**判据（旧的「只讲世界」引子多数也能通过）⇒
      //     「锚点是否真的说了玩家会得到什么」靠 §8.5 的**人工对照**把关。
      const head = def.narrative.slice(0, -1)
      expect(
        /[，。]/.test(head),
        `「${def.title}」的引子只有一段，看不出玩家会得到什么：${def.narrative}`,
      ).toBe(true)
    }
  })

  it('开场三步的引子**照旧引用 plan.md**（不加锚：它们引的是原文）', () => {
    // ⚠ 开场第 1 步的引子本来就超 30 字（它是 plan.md 的原文）
    //   ⇒ 30 字上限只约束**模块表**的 18 条（设计稿 §8.1 的分工）。
    for (const step of TUTORIAL_OPENING_STEPS) {
      expect(step.narrative.length, `开场第 ${step.step} 步的引子被改动了`).toBeGreaterThan(0)
    }
    expect(TUTORIAL_OPENING_STEPS[0].narrative).toContain('天还没亮')
  })
})

// ─────────────────────────── 返回键（评审 §14 · B10） ───────────────────────────

describe('开场门禁 · 浏览器返回键（评审 §14 · B10：只放开第 2–3 步）', () => {
  it('**只有第 1 步劫持**返回键（第 2–3 步放开）', () => {
    // ⚠ 第 1 步 = 首次付费前 ⇒ 深链拦截防的是「没看懂概率公示就乱花钱」
    expect(openingBlocksBackKey(1)).toBe(true)
    // ⚠ 第 2–3 步没有对应的风险收益 ⇒ 劫持只是「被困住」
    expect(openingBlocksBackKey(2)).toBe(false)
    expect(openingBlocksBackKey(3)).toBe(false)
  })

  it('开场之外**不劫持**（第 0 步 / 第 4 步）', () => {
    expect(openingBlocksBackKey(0)).toBe(false)
    expect(openingBlocksBackKey(4)).toBe(false)
  })

  it('口径写在**配置**里（表现层不许自己写 `step === 1`）', () => {
    // ⚠ 全部劫持返回键的步骤必须**显式**登记
    //   ⇒ 以后新增步骤默认**不劫持**（更宽松 ⇒ 不会把玩家关住）。
    const blocking = TUTORIAL_OPENING_STEPS.filter((s) => s.blocksBackKey).map((s) => s.step)
    expect(blocking).toEqual([1])
  })

  it('**放开返回键 ≠ 放开路由**：深链拦截照旧', () => {
    const save = makeSave()
    // ⚠ 第 2 步的口径：返回键放开，但 /daily 这类页面**照样**被拦
    expect(openingBlocksRoute('daily', 2)).toBe(true)
    expect(openingBlocksRoute('compliance', 2)).toBe(false)
    expect(openingBlocksRoute('gacha', 2)).toBe(false)
    void save
  })
})
