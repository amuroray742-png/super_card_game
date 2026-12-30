/** 新手引导的规则：从存档推断进度、由事件推进、何时提示、锁住哪些动作。 */
import { describe, expect, it } from 'vitest'
import { createNewSave, normalizeSave } from '../../src/core/save/schema.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { performRebirth } from '../../src/core/systems/rebirth.ts'
import { Rng } from '../../src/core/rng.ts'
import { applyAction, type ActionContext, type GameActionType } from '../../src/core/systems/actions.ts'
import {
  actionLockHint,
  advanceTutorial,
  deriveOpeningStep,
  deriveTutorialState,
  eventForAction,
  moduleProgressOf,
  moduleTriggered,
  normalizeImportedTutorialState,
  openingBlocksBackKey,
  openingBlocksRoute,
  openingStepOf,
} from '../../src/core/systems/tutorial.ts'
import {
  TUTORIAL_MODULES,
  TUTORIAL_MODULE_IDS,
  TUTORIAL_MODULE_INDEX,
  TUTORIAL_OPENING_STEPS,
} from '../../src/core/config/tutorial.ts'
import { POOL_NEWBIE } from '../../src/core/config/pools.ts'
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
  it('新号：开场停在第 1 步「招募远征队」，模块引导全部未完成', () => {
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
    // 触发谓词成立（有队员 ⇒ 该提示排天梯阵容了）
    expect(moduleTriggered(save, 'ladder', NOW)).toBe(true)
    // 但还没存过天梯阵容 ⇒ 不能直接判定完成
    expect(moduleProgressOf(save, 'ladder').done).toBe(false)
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
    expect(moduleTriggered(save, 'ladder', NOW)).toBe(false)
    expect(moduleTriggered(save, 'arena_mirror', NOW)).toBe(false)
    expect(moduleTriggered(save, 'main_idle', NOW)).toBe(false)
  })

  it('条件满足 ⇒ 触发', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    expect(moduleTriggered(save, 'ladder', NOW)).toBe(true)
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
    advanceTutorial(save, { type: 'ladder.squadsSaved' }, NOW)
    expect(moduleProgressOf(save, 'ladder').done).toBe(true)
    expect(moduleTriggered(save, 'ladder', NOW)).toBe(false)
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

// ─────────────────────────── 锁 ───────────────────────────

describe('教程状态 · 锁', () => {
  it('只锁分解遗物和队伍重整，并说明要先做什么', () => {
    const locked = TUTORIAL_MODULES.filter((m) => m.lock)
    expect(locked.map((m) => m.id)).toEqual(['relic_equip', 'rebirth'])
    expect(locked.flatMap((m) => m.lock!.actions)).toEqual([
      'relic.decompose', 'relic.decomposeBatch', 'relic.decomposeByFilter', 'rebirth.do',
    ])
    for (const m of locked) expect(m.lock!.hint).toMatch(/先/)
  })

  it('第一次装上遗物前不能分解，装上后解除', () => {
    const save = makeSave()
    giveHero(save)
    expect(actionLockHint(save, 'relic.decompose', NOW)).toBeNull()
    expect(actionLockHint(save, 'relic.decompose', NOW, { relicTotal: 1 })).toContain('装上一件遗物')
    advanceTutorial(save, { type: 'relic.equipped', heroId: 'xiangyu', slot: 0 }, NOW)
    expect(actionLockHint(save, 'relic.decompose', NOW, { relicTotal: 1 })).toBeNull()
  })

  it('引导没做完时，服务端拒绝重整并说明原因，看过说明后放行', () => {
    const save = makeSave()
    giveHero(save)
    save.heroes.xiangyu.level = 120
    save.campaign.clearedStage = 5 * 31
    const { ctx } = makeCtx(save)
    const res = applyAction(save, { type: 'rebirth.do' }, ctx)
    expect(res).toMatchObject({ ok: false, code: 'TUTORIAL_RESTRICTED', message: expect.stringContaining('看过了') })
    expect(applyAction(save, { type: 'tutorial.ack', moduleId: 'rebirth' }, ctx).ok).toBe(true)
    expect(applyAction(save, { type: 'rebirth.do' }, ctx).ok).toBe(true)
  })

  it('其他功能在引导期间都能用', () => {
    const save = makeSave()
    giveHero(save)
    save.team.slots[0] = 'xiangyu'
    save.campaign.clearedStage = 1
    const free: GameActionType[] = [
      'idle.setChannel', 'team.applyPreset', 'team.removePreset', 'relic.autoEquip', 'relic.upgradeBatch',
      'arena.ladderChallenge', 'hero.feedBooks', 'dungeon.challenge',
    ]
    for (const action of free) expect(actionLockHint(save, action, NOW, { relicTotal: 1, relicMaxLevel: 1 })).toBeNull()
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

// ─────────────────────────── 气泡文案 ───────────────────────────

describe('气泡文案', () => {
  it('只写一句短操作，没有句号', () => {
    for (const { title, instruction } of [...TUTORIAL_OPENING_STEPS, ...TUTORIAL_MODULES]) {
      expect(instruction.length, title).toBeGreaterThan(0)
      expect(instruction.length, title).toBeLessThanOrEqual(16)
      expect(instruction, title).not.toMatch(/[。；]/)
    }
  })

  it('新手保底写在货架的卡池说明里', () => {
    expect(POOL_NEWBIE.desc).toContain('首次十连享 1 位传说队员保底')
  })

  it('第 2 步的文字和指向都是一键编队', () => {
    expect(TUTORIAL_OPENING_STEPS[1]).toMatchObject({ anchor: 'formation-autofill', instruction: expect.stringContaining('一键编队') })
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

  it('不认识的和已下线的 id 都丢弃', () => {
    const raw = JSON.parse(JSON.stringify(makeSave())) as Record<string, unknown>
    raw.tutorial = { openingStep: 4, modules: { not_a_module: { started: true, done: true }, codex: { started: true, done: true } } }
    const normalized = normalizeSave(raw)
    expect(Object.keys(normalized.tutorial.modules)).toHaveLength(0)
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

  it('即使跳过影片，第一步也要交代缺水和跨时代求援', () => {
    for (const step of TUTORIAL_OPENING_STEPS) {
      expect(step.narrative.length, `开场第 ${step.step} 步的引子被改动了`).toBeGreaterThan(0)
    }
    expect(TUTORIAL_OPENING_STEPS[0].narrative).toMatch(/断水.*跨越时代的援军.*招募远征队.*闸板送到上游/)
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
