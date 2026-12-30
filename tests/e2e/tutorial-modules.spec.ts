import { test, expect, type Page } from '@playwright/test'
import type { SaveData } from '../../src/core/model/types.ts'
import { TUTORIAL_MODULE_INDEX, type TutorialModuleId } from '../../src/core/config/tutorial.ts'
import { EXP_BOOK } from '../../src/core/config/economy.ts'
import { ITEM_BY_ELEMENT } from '../../src/core/config/items.ts'
import { dungeonStageId } from '../../src/core/config/dungeons.ts'
import { RELIC_INDEX } from '../../src/core/config/relics.ts'
import { makeRelicUid } from '../../src/core/systems/relic.ts'
import {
  E2E_API_BASE,
  cachedSaveOf,
  claimableRolls,
  dismissOfflineReport,
  dismissReplay,
  expectGuideNotCovering,
  giveTeam,
  importFixture,
  markModulesDone,
  openFormationMore,
  pickRelics,
  waitForAction,
} from './helpers'

/**
 * 各处的引导气泡：指对目标、写对话，做完真实操作后服务端记为完成。
 *
 * 操作都走界面，完成与否读服务端存档的镜像。
 * 同一页有几条引导时，用 `markModulesDone` 把不测的先标成完成。
 */
test.setTimeout(180_000)

/** 一支能打赢副本的队伍（Lv60） */
const STRONG_TEAM = ['hanxin', 'luban', 'zhugeliang', 'libai', 'xiangyu', 'chengjisihan'] as const
/** 火系队员（技能副本 / 技能升级用） */
const FIRE_HERO = 'libai'
/** 技能副本 · 火 · 简易 */
const SKILL_EASY = dungeonStageId('skillFire', 'easy')
/** 遗物副本 · 第 1 号 · 简易 */
const RELIC_EASY = dungeonStageId('relicZhanTan', 'easy')
/** 强化副本 · 初阶 · 简易 */
const TIER1_EASY = dungeonStageId('enhanceTier1', 'easy')

// ─────────────────────────── 公共断言 ───────────────────────────

/** 这条模块教学此刻是否已完成（读服务端存档的**镜像**） */
async function moduleDone(
  page: Page,
  accountId: number,
  moduleId: string,
): Promise<boolean> {
  const save = await cachedSaveOf(page, accountId)
  return save?.tutorial?.modules?.[moduleId]?.done === true
}

/** 气泡写的是这条引导的话，圈住的是它自己的目标，也没有压住目标 */
async function expectTeaching(page: Page, moduleId: TutorialModuleId): Promise<void> {
  const def = TUTORIAL_MODULE_INDEX.get(moduleId)!
  // 只在目标露出来时提示，所以先滚到它
  const target = def.anchors.map((id) => `[data-guide-anchor="${id}"], [data-testid="${id}"]`).join(', ')
  await page.locator(target).first().scrollIntoViewIfNeeded()
  await expect(page.getByTestId('guide-instruction')).toHaveText(def.instruction)
  const anchorId = await page.getByTestId('guide-highlight').getAttribute('data-guide-anchor-id')
  expect(def.anchors).toContain(anchorId)
  await expectGuideNotCovering(page, anchorId!)
}

/** 等这条教学完成（服务端存档为准） */
async function expectModuleDone(page: Page, accountId: number, moduleId: string): Promise<void> {
  await expect
    .poll(() => moduleDone(page, accountId, moduleId), { timeout: 15_000 })
    .toBe(true)
}

/** 造一个前置存档（教学处于「未完成」状态） */
async function moduleFixture(
  page: Page,
  prefix: string,
  mutate: (save: SaveData) => void,
): Promise<{ accountId: number; token: string; username: string }> {
  return importFixture(page, prefix, mutate, { tutorialDone: false })
}

/** 新号自带训练手册，队员页会先提示训练，测别的养成引导时要收走 */
function noBooks(save: SaveData): void {
  save.items.expBookSmall = 0
  save.items.expBookLarge = 0
}

/** 往存档里塞一件遗物（**未装备**） */
function giveRelic(save: SaveData, defId = 'set_zhanshen_1', level = 1): string {
  const def = RELIC_INDEX.get(defId)
  const uid = makeRelicUid(save.relics.length + 1)
  save.relics = [
    ...save.relics,
    {
      uid,
      defId,
      level,
      // ⚠ 导入校验要求副词条与词条池**逐字段相等**（stat/kind/zone/value）
      subStats: (def?.subStatPool ?? []).slice(0, 2),
      locked: false,
    },
  ]
  save.relicSeq = save.relics.length
  return uid
}

// ─────────────────────────── 主线补给 ───────────────────────────

test.describe('引导 · 主线补给', () => {
  test('攒够次数后点「领取」⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmIdle', (save) => {
      giveTeam(save, [FIRE_HERO], 60)
      save.campaign.clearedStage = 1
    })

    await page.goto('/#/expedition')
    await expect(page.getByTestId('idle-claim-all')).toBeVisible()
    await dismissOfflineReport(page)

    // ⚠ 挂机**不创造时间**：必须真的等出一个掷奖节奏
    await expect
      .poll(() => claimableRolls(page), { timeout: 60_000, intervals: [500, 1000, 2000] })
      .toBeGreaterThan(0)

    await expectTeaching(page, 'main_idle')

    // 「领取」发的是 `idle.tick` ⇒ 它必须能产出 `idle.claimed` 事件
    // （历史上只挂了 `idle.claimOffline` ⇒ 这条教学**永远完不成**，是死路）
    await waitForAction(page, 'idle.tick', {
      trigger: async () => {
        await page.getByTestId('idle-claim-all').click()
      },
    })

    await expectModuleDone(page, accountId, 'main_idle')
  })
})

// ─────────────────────────── 气泡本身 ───────────────────────────

test.describe('引导气泡', () => {
  test('小屏上完整显示一句话，点气泡不会点到底下的东西', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await moduleFixture(page, 'tmBubble', (save) => giveTeam(save, [FIRE_HERO, 'xiangyu'], 60))
    await page.goto('/#/formation')
    await expectTeaching(page, 'team_preset')

    const box = (await page.getByTestId('guide-card').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
    expect(box.height).toBeLessThanOrEqual(60)
    await page.mouse.click(box.x + 10, box.y + 10)
    await expect(page.locator('.sheet-mask')).toHaveCount(0)
  })

  test('抽屉盖住目标时收起，关掉抽屉后自己回来', async ({ page }) => {
    await moduleFixture(page, 'tmCovered', (save) => giveTeam(save, [FIRE_HERO, 'xiangyu'], 60))
    await page.goto('/#/formation')
    await expect(page.getByTestId('guide-card')).toBeVisible()
    await page.getByTestId('formation-slot-0').click()
    await expect(page.getByTestId('team-picker-sheet')).toBeVisible()
    await expect(page.getByTestId('guide-layer')).toHaveCount(0)
    await page.locator('.sheet-mask').click({ position: { x: 10, y: 10 } })
    await expect(page.getByTestId('guide-card')).toBeVisible()
  })

  test('点 × 后不再弹，也不算完成，从设置页能找回来', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmDismiss', (save) => giveTeam(save, [FIRE_HERO, 'xiangyu'], 60))
    await page.goto('/#/formation')
    await page.getByTestId('guide-dismiss').click()
    await expect(page.getByTestId('guide-layer')).toHaveCount(0)
    await page.getByTestId('tab-temple').click()
    await expect(page.locator('.hero-cell').first()).toBeVisible()
    await page.getByTestId('tab-formation').click()
    await expect(page.getByTestId('formation-power')).toBeVisible()
    // 目标位置每半秒会重查一次，多等一轮确认它没有回来
    await page.waitForTimeout(800)
    await expect(page.getByTestId('guide-layer')).toHaveCount(0)
    expect(await moduleDone(page, accountId, 'team_preset')).toBe(false)

    await page.goto('/#/settings')
    await page.getByTestId('guide-pending-entry').click()
    await page.getByTestId('guide-pending-item-team_preset').click()
    await expectTeaching(page, 'team_preset')
  })
})

// ─────────────────────────── 编队预设 ───────────────────────────

test.describe('引导 · 编队预设', () => {
  test('保存一份阵容预设 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmPreset', (save) => {
      giveTeam(save, [FIRE_HERO, 'xiangyu'], 60)
    })

    await page.goto('/#/formation')
    await expect(page.getByTestId('formation-power')).toBeVisible()
    await expectTeaching(page, 'team_preset')

    await openFormationMore(page, 'preset-open')
    await expect(page.getByTestId('team-preset-sheet')).toBeVisible()
    await page.getByTestId('team-preset-name').fill('教学预设')
    await page.getByTestId('team-preset-save').click()

    await expectModuleDone(page, accountId, 'team_preset')
  })
})

// ─────────────────────────── 战术偏好 ───────────────────────────

test.describe('引导 · 战术偏好', () => {
  test('改一项战术偏好 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmTactic', (save) => {
      giveTeam(save, ['napoleon', 'xiangyu', FIRE_HERO], 60)
      // ⚠ 同页还有「编队预设」⇒ 隔离掉，否则引导层先提示那一条
      markModulesDone(save, ['team_preset'])
    })

    await page.goto('/#/formation')
    await expect(page.getByTestId('formation-power')).toBeVisible()
    await openFormationMore(page, 'preset-open')
    await expect(page.getByTestId('team-preset-sheet')).toBeVisible()

    await expectTeaching(page, 'tactic_prefs')

    await page.getByTestId('team-tactic-napoleon-aoe-atLeastTwo').click()
    await expectModuleDone(page, accountId, 'tactic_prefs')
  })
})

// ─────────────────────────── 队员训练 ───────────────────────────

test.describe('引导 · 队员训练', () => {
  test('用一本训练手册 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmTrain', (save) => {
      giveTeam(save, [FIRE_HERO], 1)
      save.items[EXP_BOOK.small.id] = 5
    })
    await page.goto(`/#/hero/${FIRE_HERO}?train=${EXP_BOOK.small.id}`)
    await expectTeaching(page, 'hero_train')
    await page.getByTestId('feed-books').click()
    await expectModuleDone(page, accountId, 'hero_train')
  })
})

// ─────────────────────────── 队员升星 ───────────────────────────

test.describe('引导 · 队员升星', () => {
  test('同名碎片够了 ⇒ 点「升星」⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmStar', (save) => {
      giveTeam(save, [FIRE_HERO], 1)
      noBooks(save)
      save.player.shards[FIRE_HERO] = 20
    })

    await page.goto(`/#/hero/${FIRE_HERO}`)
    await expect(page.getByTestId('upgrade-star')).toBeVisible()
    await expectTeaching(page, 'hero_star')

    await page.getByTestId('upgrade-star').click()
    await expectModuleDone(page, accountId, 'hero_star')
  })
})

// ─────────────────────────── 技能升级 ───────────────────────────

test.describe('引导 · 技能升级', () => {
  test('材料与银两都够 ⇒ 提升一项技能 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSkill', (save) => {
      giveTeam(save, [FIRE_HERO], 1)
      noBooks(save)
      save.items[ITEM_BY_ELEMENT.火] = 30
    })

    await page.goto(`/#/hero/${FIRE_HERO}`)
    await expect(page.getByTestId('hero-skills')).toBeVisible()
    await expectTeaching(page, 'skill_upgrade')

    await page.locator('[data-guide-anchor="hero-skill-upgrade"]').click()
    await expectModuleDone(page, accountId, 'skill_upgrade')
  })
})

// ─────────────────────────── 训练进阶 ───────────────────────────

test.describe('引导 · 训练进阶', () => {
  test('撞到进阶门槛 ⇒ 确认进阶 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmRealm', (save) => {
      // ⚠ Lv60 = 第一境界上限（**不是** > 60 ⇒ 这条教学没被「现状推导」判成已完成）
      giveTeam(save, [FIRE_HERO], 60)
      noBooks(save)
    })

    await page.goto(`/#/hero/${FIRE_HERO}`)
    await expect(page.getByTestId('break-realm')).toBeVisible()
    await expectTeaching(page, 'realm_break')

    await page.getByTestId('break-realm').click()
    await expectModuleDone(page, accountId, 'realm_break')
  })
})

// ─────────────────────────── 补给线（三条副本教学合并成一条） ───────────────────────────

test.describe('引导 · 补给线（评审 §14 · B6：三条副本教学合并成一条）', () => {
  test('技能通道：打通一个已解锁的技能关卡 ⇒ 这条教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmDgnSupplySkill', (save) => {
      giveTeam(save, STRONG_TEAM, 60)
    })

    await page.goto('/#/dungeon?kind=skill&element=火')
    await expect(page.getByTestId('dungeon-kind-skill')).toBeVisible()
    await expectTeaching(page, 'dungeon_supply')

    await waitForAction(page, 'dungeon.challenge', {
      trigger: async () => {
        await page.getByTestId(`dungeon-challenge-${SKILL_EASY}`).click()
      },
    })
    await dismissReplay(page)

    await expectModuleDone(page, accountId, 'dungeon_supply')
  })

  test('遗物通道：指针落在**遗物通道**的关卡上（不串页），打通后同样完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmDgnSupplyRelic', (save) => {
      giveTeam(save, STRONG_TEAM, 60)
      save.campaign.clearedStage = 1
    })

    await page.goto('/#/dungeon?kind=relic')
    await expect(page.getByTestId('dungeon-kind-relic')).toBeVisible()
    await expectTeaching(page, 'dungeon_supply')

    // ⚠ 三条教学合并成一条，但**锚点仍按通道分列** ⇒ 指针必须落在**当前 tab** 的关卡上
    //   （共用一个锚点会串页：技能通道的指针落到遗物通道的关卡上）。
    const anchorId = await page.getByTestId('guide-highlight').getAttribute('data-guide-anchor-id')
    expect(anchorId, '指针落在了别的通道的锚点上').toContain('dungeon-challenge-relic')

    await waitForAction(page, 'dungeon.challenge', {
      trigger: async () => {
        await page.getByTestId(`dungeon-challenge-${RELIC_EASY}`).click()
      },
    })
    await dismissReplay(page)

    await expectModuleDone(page, accountId, 'dungeon_supply')
  })

  test('强化通道：打通一个已解锁的强化关卡 ⇒ 同样是这**一条**教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmDgnSupplyEnh', (save) => {
      giveTeam(save, STRONG_TEAM, 60)
      // ⚠ 强化副本按「持有 Lv1 遗物」解锁 ⇒ 夹具得先有一件遗物
      giveRelic(save)
    })

    await page.goto('/#/dungeon?kind=enhance')
    await expect(page.getByTestId('dungeon-kind-enhance')).toBeVisible()
    await expectTeaching(page, 'dungeon_supply')

    await waitForAction(page, 'dungeon.challenge', {
      trigger: async () => {
        await page.getByTestId(`dungeon-challenge-${TIER1_EASY}`).click()
      },
    })
    await dismissReplay(page)

    await expectModuleDone(page, accountId, 'dungeon_supply')
  })
})

// ─────────────────────────── 遗物装备与仓库 ───────────────────────────

test.describe('引导 · 遗物装备与仓库', () => {
  test('给一名队员装上一件遗物 ⇒ 引导完成', async ({ page }) => {
    const { accountId, token } = await moduleFixture(page, 'tmRelicEquip', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      giveRelic(save)
    })

    // 夹具里的遗物 uid：从服务端仓库列表里取（导入后客户端镜像里只有已装备件）
    const uid = await firstRelicUidOf(token)

    await page.goto(`/#/relic/${uid}`)
    await expect(page.getByTestId('relic-equip')).toBeVisible()
    await expectTeaching(page, 'relic_equip')

    await page.getByTestId('relic-equip').click()
    await expect(page.getByTestId(`relic-picker-hero-${FIRE_HERO}`)).toBeVisible()
    await page.getByTestId(`relic-picker-hero-${FIRE_HERO}`).click()

    await expectModuleDone(page, accountId, 'relic_equip')
  })

  test('装上第一件遗物前，分解点了只说明原因', async ({ page }) => {
    const { token } = await moduleFixture(page, 'tmRelicLock', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      giveRelic(save)
    })
    await page.goto(`/#/relic/${await firstRelicUidOf(token)}`)
    const decompose = page.getByTestId('relic-decompose')
    await expect(decompose).toHaveAttribute('aria-disabled', 'true')
    await decompose.click({ force: true })
    await expect(page.locator('.toast')).toHaveText('先给队员装上一件遗物，再来分解')
    await expect(page.locator('.dialog')).toHaveCount(0)

    // 仓库里的批量分解也一样，由服务端拒绝
    await page.goto('/#/forge?tab=relics')
    await pickRelics(page, 1)
    await page.getByTestId('relic-batch-decompose').click()
    await expect(page.locator('.toast')).toHaveText('先给队员装上一件遗物，再来分解')
    expect(await firstRelicUidOf(token)).toBeTruthy()
  })

  test('打开遗物详情再关掉 ⇒ 仓库页的「遗物装备与仓库」教学**仍在**', async ({ page }) => {
    await moduleFixture(page, 'tmRelicHost', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      giveRelic(save)
    })

    await page.goto('/#/forge?tab=relics')
    await expect(page.getByTestId('relic-open').first()).toBeVisible()
    await expectTeaching(page, 'relic_equip')

    // ⚠ 遗物详情抽屉**也承载同一条教学**（`RelicDetailContent`）
    //   ⇒ 抽屉关掉时**不能把仓库页那一份一起带走**
    await page.getByTestId('relic-open').first().click()
    await expect(page.getByTestId('relic-detail-sheet')).toBeVisible()
    await page.getByTestId('relic-detail-close').click()
    await expect(page.getByTestId('relic-detail-sheet')).toHaveCount(0)

    // ⚠ 早先的实现是「集合语义」（一个 id 只能被承载一次）
    //   ⇒ 抽屉一关，仓库页的教学**凭空消失** ⇒ 玩家永远学不会（死路）
    await expectTeaching(page, 'relic_equip')
  })
})

// ─────────────────────────── 遗物强化 ───────────────────────────

test.describe('引导 · 遗物强化', () => {
  test('强化石与银两都够 ⇒ 确认强化 ⇒ 引导完成', async ({ page }) => {
    const { accountId, token } = await moduleFixture(page, 'tmRelicUp', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      giveRelic(save)
      save.items.relicStoneTier1 = 5
      // ⚠ 同页还有「遗物装备与仓库」⇒ 隔离掉（它先触发，也先被提示）
      markModulesDone(save, ['relic_equip'])
    })

    const uid = await firstRelicUidOf(token)
    await page.goto(`/#/relic/${uid}`)
    await expect(page.getByTestId('relic-upgrade')).toBeVisible()
    await expectTeaching(page, 'relic_upgrade')

    await page.getByTestId('relic-upgrade').click()
    await expectModuleDone(page, accountId, 'relic_upgrade')
  })
})

// ─────────────────────────── 每日签到 ───────────────────────────

test.describe('引导 · 每日签到', () => {
  test('确认签到 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSignIn', () => {})

    await page.goto('/#/daily')
    await expect(page.getByTestId('daily-signin')).toBeVisible()
    await expectTeaching(page, 'daily_signin')

    await page.getByTestId('daily-signin').click()
    await expectModuleDone(page, accountId, 'daily_signin')
  })
})

// ─────────────────────────── 任务与周目标 ───────────────────────────

test.describe('引导 · 任务与周目标', () => {
  test('签到后领取一项已达标的奖励 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmTask', () => {})

    await page.goto('/#/daily')
    await expect(page.getByTestId('daily-signin')).toBeVisible()

    // ⚠ 签到本身会解锁「每日签到」这条任务 ⇒ 先签到，任务才达标
    await page.getByTestId('daily-signin').click()
    await expect(page.getByTestId('task-claim-d_signin')).toBeEnabled()

    await expectTeaching(page, 'daily_tasks')
    await page.getByTestId('task-claim-d_signin').click()
    await expectModuleDone(page, accountId, 'daily_tasks')
  })
})

// ─────────────────────────── 竞技场 · 镜像试炼 ───────────────────────────

test.describe('引导 · 竞技场 · 镜像试炼', () => {
  test('完成一场镜像试炼 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmArena', (save) => {
      giveTeam(save, STRONG_TEAM, 60)
    })

    await page.goto('/#/arena')
    await expect(page.getByTestId('arena-challenge')).toBeVisible()
    await expectTeaching(page, 'arena_mirror')

    await page.getByTestId('arena-challenge').click()
    await page.getByTestId('battle-skip').click()
    await expect(page.getByTestId('arena-result')).toBeVisible({ timeout: 20_000 })

    await expectModuleDone(page, accountId, 'arena_mirror')
  })
})

// ─────────────────────────── 演武场 · 三队天梯 ───────────────────────────

test.describe('引导 · 演武场 · 三队天梯', () => {
  test('保存一支阵容 ⇒ 引导完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmLadder', (save) => {
      giveTeam(save, STRONG_TEAM, 60)
    })

    await page.goto('/#/ladder')
    await expect(page.getByTestId('ladder-save')).toBeVisible()
    await expectTeaching(page, 'ladder')

    // 编一支队（按主线编队填满第 1 队）再保存
    await page.getByRole('button', { name: '按主线填充' }).first().click()
    await page.getByTestId('ladder-save').click()

    await expectModuleDone(page, accountId, 'ladder')
  })
})

// ─────────────────────────── 队伍重整 ───────────────────────────

test.describe('引导 · 队伍重整', () => {
  test('看清重整说明并「看过了」⇒ 引导完成（不真的重整存档）', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmRebirth', (save) => {
      giveTeam(save, [FIRE_HERO], 120)
      // ⚠ 重整条件：任一队员 Lv120 **且** 通关第 5 章（每章 31 关）
      save.campaign.clearedStage = 5 * 31
    })

    await page.goto('/#/legacy')
    await expect(page.getByTestId('legacy-rebirth')).toBeEnabled()
    await expectTeaching(page, 'rebirth')

    await page.getByTestId('legacy-rebirth').click()
    await expect(page.getByTestId('legacy-rebirth-confirm')).toBeVisible()

    // 真正重整的动作在这条教学未完成时被挡住（置灰 + 一句解释）
    await expect(page.getByTestId('legacy-rebirth-confirm')).toHaveAttribute('aria-disabled', 'true')

    await page.getByTestId('guide-ack-rebirth').click()
    await expectModuleDone(page, accountId, 'rebirth')
  })
})

// ─────────────────────────── 同页多模块：互不阻塞 ───────────────────────────

test.describe('同页多条教学：各自记录进度、互不阻塞', () => {
  test('每日页：签到 + 任务 ⇒ 先做签到，任务那条照样等着', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSameDaily', () => {})

    await page.goto('/#/daily')
    await expect(page.getByTestId('daily-signin')).toBeVisible()

    // 一开始提示的是「每日签到」
    await expectTeaching(page, 'daily_signin')
    // ⚠ 「任务与周目标」此刻**还没触发**（没有达标任务）⇒ 不是「被阻塞」，是「还没到」
    expect(await moduleDone(page, accountId, 'daily_tasks')).toBe(false)

    await page.getByTestId('daily-signin').click()
    await expectModuleDone(page, accountId, 'daily_signin')

    // ⚠ 签到完成后，「任务与周目标」**自己**触发 ⇒ 引导层切到它
    await expect(page.getByTestId('task-claim-d_signin')).toBeEnabled()
    await expectTeaching(page, 'daily_tasks')
    expect(await moduleDone(page, accountId, 'daily_signin')).toBe(true)
    expect(await moduleDone(page, accountId, 'daily_tasks')).toBe(false)

    await page.getByTestId('task-claim-d_signin').click()
    await expectModuleDone(page, accountId, 'daily_tasks')
  })

})

// ─────────────────────────── 辅助 ───────────────────────────

/** 读服务端仓库里的第一件遗物 uid（客户端镜像里只有已装备件） */
async function firstRelicUidOf(token: string): Promise<string> {
  const res = await fetch(`${E2E_API_BASE}/api/relics?page=1&size=1`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const body = (await res.json()) as { items?: Array<{ uid: string }> }
  const uid = body.items?.[0]?.uid
  if (!uid) throw new Error('服务端仓库里没有遗物')
  return uid
}
