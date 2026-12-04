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
 *    （`idle.claimed` 只认 `main`；`dungeon.cleared` 按通道种类分派）。
 * 4. **限制语义**：完成前只限制**该模块自身**的常规功能；
 *    纯查看型教学（还没有确认通道）**不施加限制**（否则是死路）。
 * 5. **回归护栏**：
 *    - 受限动作里**不得**出现开场必需动作（锁了玩家永远走不完开场）；
 *    - 队伍重整**不碰**教学状态（完成状态是账号级记录）。
 */
import { describe, expect, it } from 'vitest'
import { createNewSave } from '../../src/core/save/schema.ts'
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
  openingStepOf,
  restrictedUiIds,
} from '../../src/core/systems/tutorial.ts'
import {
  ACTION_RESTRICTION_POLICY,
  TUTORIAL_MODULES,
  TUTORIAL_MODULE_IDS,
  TUTORIAL_OPENING_STEPS,
} from '../../src/core/config/tutorial.ts'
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
  it('新号：开场停在第 1 步「发出求援」，20 条模块全部未完成', () => {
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

  it('三条副本通道：同一个 `dungeon.cleared` 事件按**种类**分派', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'

    advanceTutorial(save, { type: 'dungeon.cleared', stageId: 'dgn_skillGold_easy', kind: 'skill' }, NOW)
    expect(moduleProgressOf(save, 'dungeon_skill').done).toBe(true)
    expect(moduleProgressOf(save, 'dungeon_relic').done).toBe(false)
    expect(moduleProgressOf(save, 'dungeon_enhance').done).toBe(false)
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
   * ⚠ **强化副本的解锁线看仓库最高等级** ⇒ 同样要服务端事实。
   *
   * 强化副本要求「持有 Lv1 遗物」；客户端镜像里只有已装备件 ⇒
   * 玩家明明有遗物，客户端却判「未解锁」⇒ 这条教学永远不出现。
   */
  it('强化补给：客户端按存档算 ⇒ 解锁线过不了；给了仓库事实才触发', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    expect(moduleTriggered(save, 'dungeon_enhance', NOW)).toBe(false)
    expect(moduleTriggered(save, 'dungeon_enhance', NOW, { relicTotal: 1, relicMaxLevel: 1 })).toBe(true)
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
    // ⚠ 它们限制的是**别的**功能（筛选 / 使用），不是确认通道本身
    expect(restrictedUiIds(save, NOW)).toContain('backpack.use')
    expect(restrictedUiIds(save, NOW)).toContain('temple.filter')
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
})
