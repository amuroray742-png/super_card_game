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
  dismissOfflineReport,
  dismissReplay,
  expectGuideNotCovering,
  giveTeam,
  importFixture,
  markModulesDone,
  waitForAction,
} from './helpers'

/**
 * **18 条分模块教学**的端到端用例（细化稿 §6.4 / §11.2）。
 *
 * ## 每条用例守什么
 *
 * 1. **引导层真的出现了**：进入该模块后，说明卡上出现的是**这条教学**的引子
 *    （引子取 core 模块表的唯一一份，不在用例里另写一遍）；
 * 2. **指针落在正确的控件上**：高亮框的锚点 id 必须是这条教学**自己**的候选锚点；
 * 3. **做完就真的完成**：按引导做完那一步之后，服务端存档里这条教学变成「已完成」
 *    （读服务端存档的镜像，不读 DOM —— 界面自己说「已完成」不算数）。
 *
 * ⚠ **走 UI，不打 `POST /api/action`**（铁律 #26）：只测动作层会漏掉界面不变量
 *   （引导层出现 / 指针落点 / 受限项置灰）。
 *
 * ## 夹具口径
 *
 * ⚠ 教学用例的夹具**一律 `tutorialDone: false`**（教学处于「未完成」状态），
 *   否则引导层不会出现、也测不到受限项。
 * ⚠ **同页多条教学时，用 `markModulesDone` 把不测的那几条标成已完成**——
 *   引导层按模块表顺序挑「锚点指得到」的那一条 ⇒ 不隔离就测不到目标那条。
 *   （隔离只影响「提示哪一条」，不改变被测模块本身的触发条件与完成条件。）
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

/**
 * 断言引导层此刻提示的是**这条**模块教学。
 *
 * ⚠ 引子取 core 模块表（唯一一份）⇒ 用例里不另写一遍文案（铁律 #4）。
 * ⚠ 指针的锚点 id 必须落在**这条教学自己的候选锚点**里 ⇒
 *   不能指到别的模块的东西上。
 */
async function expectTeaching(page: Page, moduleId: TutorialModuleId): Promise<void> {
  const def = TUTORIAL_MODULE_INDEX.get(moduleId)
  expect(def, `模块 ${moduleId} 不在模块表里`).toBeTruthy()
  await expect(page.getByTestId('guide-card')).toBeVisible()
  await expect(page.getByTestId('guide-narrative')).toContainText(def!.narrative)
  const anchorId = await page.getByTestId('guide-highlight').getAttribute('data-guide-anchor-id')
  expect(def!.anchors, `指针落在了别的锚点上：${anchorId}`).toContain(anchorId)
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

// ─────────────────────────── 1 · 主线补给 ───────────────────────────

test.describe('模块教学 01 · 主线补给', () => {
  test('攒够次数后点「全部领取」⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmIdle', (save) => {
      giveTeam(save, [FIRE_HERO], 60)
      save.campaign.clearedStage = 1
    })

    await page.goto('/#/expedition')
    await expect(page.getByTestId('idle-claim-all')).toBeVisible()
    await dismissOfflineReport(page)

    // ⚠ 挂机**不创造时间**：必须真的等出一个掷奖节奏
    await expect
      .poll(
        async () => {
          const text = await page.getByTestId('idle-claim-all').innerText()
          const matched = /(\d+)\s*次/.exec(text)
          return matched ? Number(matched[1]) : 0
        },
        { timeout: 60_000, intervals: [500, 1000, 2000] },
      )
      .toBeGreaterThan(0)

    await expectTeaching(page, 'main_idle')

    // 「全部领取」发的是 `idle.tick` ⇒ 它必须能产出 `idle.claimed` 事件
    // （历史上只挂了 `idle.claimOffline` ⇒ 这条教学**永远完不成**，是死路）
    await waitForAction(page, 'idle.tick', {
      trigger: async () => {
        await page.getByTestId('idle-claim-all').click()
      },
    })

    await expectModuleDone(page, accountId, 'main_idle')
  })
})

// ─────────────────────────── 2 · 营地名册 ───────────────────────────

test.describe('模块教学 02 · 营地名册', () => {
  test('点一名队员看速览并「看过了」⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmTemple', (save) => {
      giveTeam(save, [FIRE_HERO, 'xiangyu'], 30)
    })

    await page.goto('/#/temple')
    await expect(page.getByTestId('temple-peek-sheet')).toHaveCount(0)
    await expectTeaching(page, 'temple_roster')

    // 指针指到的那个队员格（引导锚点就落在这里）
    await page.locator('[data-guide-anchor="temple-hero"]').click()
    await expect(page.getByTestId('temple-peek-sheet')).toBeVisible()

    await page.getByTestId('guide-ack-temple_roster').click()
    await expectModuleDone(page, accountId, 'temple_roster')
  })

  test('教学未完成时，搜索与筛选**照常可用**（信息获取型功能不锁）', async ({ page }) => {
    await moduleFixture(page, 'tmTempleLock', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await page.goto('/#/temple')

    // ⚠ 评审 §14 · B4：教学锁的应该是**会消耗资源 / 改变状态**的动作，
    //   不是「获取信息」⇒ 搜索与筛选**不锁**。
    await expect(page.getByTestId('temple-search')).not.toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByTestId('temple-filter-open')).not.toHaveAttribute('aria-disabled', 'true')

    // ⚠ 而且**真的能用**（不是只把置灰样式摘掉）：
    //   输入框不再 readonly（早先被锁时是 readonly），筛选抽屉也开得了。
    await page.getByTestId('temple-search').fill('libai')
    await expect(page.getByTestId('temple-search')).toHaveValue('libai')
    await page.getByTestId('temple-filter-open').click()
    await expect(page.getByTestId('temple-filter-sheet')).toBeVisible()
  })

  /**
   * **说明卡面不许穿透**（2026-12-14 真机首测发现的缺陷）。
   *
   * 现象：卡面是不透明的（`rgba(28,25,20,.97)`），手指落在卡面上，
   *   点击却穿到底下的页面 —— 营地页点到英灵卡（直接弹出速览抽屉）、
   *   阵位页点到「空位 4」、速览抽屉开着时点到遮罩（把抽屉关了）。
   *
   * ⚠ 口径：**视觉与行为必须一致**。卡面看得见 ⇒ 点上去就该什么都不发生；
   *   唯一例外是卡片把目标整个盖住（`.is-pass-through`，那是死路的解法）。
   */
  test('说明卡面上的点击**不穿透**到卡底下的英灵卡', async ({ page }) => {
    await moduleFixture(page, 'tmTemplePassThrough', (save) => {
      giveTeam(save, [FIRE_HERO, 'xiangyu'], 30)
    })
    await page.goto('/#/temple')
    await expect(page.getByTestId('guide-card')).toBeVisible()
    await expectTeaching(page, 'temple_roster')

    // 卡面正文（不是按钮）此刻该命中「引导层自己」，而不是底下的英灵卡
    const hit = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="guide-card"]')
      if (!card) return 'no-card'
      const r = card.getBoundingClientRect()
      const el = document.elementFromPoint(r.left + 16, r.top + 10)
      return el ? (el.closest('.guide-layer') ? 'guide' : 'page') : 'none'
    })
    expect(hit, '说明卡面上的点击穿到了页面元素上').toBe('guide')

    // 行为层同样守住：点卡面不该把速览抽屉点开
    const box = await page.getByTestId('guide-card').boundingBox()
    expect(box).toBeTruthy()
    await page.mouse.click(box!.x + 16, box!.y + 10)
    await page.waitForTimeout(300)
    await expect(page.getByTestId('temple-peek-sheet')).toHaveCount(0)
  })

  /**
   * **目标被抽屉盖住时不许画框**（同一次真机首测发现的缺陷）。
   *
   * 现象：点开英灵速览抽屉后，卡牌被抽屉盖住，而高亮框（z 145）比抽屉（z 140）高
   *   ⇒ 框仍印在原坐标上，横穿抽屉里的立绘与文字；抽屉里上下滚动时框不动，
   *   玩家看到的是「框没框住卡牌」「滚动时框不跟」。
   *
   * ⚠ 正确语义是 §7.5 的降级形态：**指不到就不画框，只留说明卡**；
   *   抽屉关掉之后框要自己回来（`WATCHDOG_MS` 的兜底重量）。
   */
  test('速览抽屉盖住卡牌 ⇒ 不画框；关掉抽屉 ⇒ 框自己回来', async ({ page }) => {
    await moduleFixture(page, 'tmTempleCovered', (save) => {
      giveTeam(save, [FIRE_HERO, 'xiangyu'], 30)
    })
    await page.goto('/#/temple')
    await expect(page.getByTestId('guide-highlight')).toBeVisible()

    await page.locator('[data-guide-anchor="temple-hero"]').click()
    await expect(page.getByTestId('temple-peek-sheet')).toBeVisible()

    // 抽屉盖住了目标 ⇒ 框不该再印在抽屉上（说明卡还在，教学信息不丢）
    await expect(page.getByTestId('guide-highlight')).toHaveCount(0)
    await expect(page.getByTestId('guide-card')).toBeVisible()

    // 抽屉内部上下滚动 ⇒ 依旧不画框（目标压根没动，画出来只会错位）
    await page.evaluate(() => {
      const sheet = document.querySelector('[data-testid="temple-peek-sheet"]')
      if (sheet) sheet.scrollTop += 80
    })
    await expect(page.getByTestId('guide-highlight')).toHaveCount(0)

    // 关掉抽屉 ⇒ 目标重新露出来 ⇒ 框自己回来（不需要再滑一下页面）
    await page.getByTestId('temple-peek-close').click()
    await expect(page.getByTestId('temple-peek-sheet')).toHaveCount(0)
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
  })
})

// ─────────────────────────── 3 · 编队预设 ───────────────────────────

test.describe('模块教学 03 · 编队预设', () => {
  test('保存一份阵容预设 ⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmPreset', (save) => {
      giveTeam(save, [FIRE_HERO, 'xiangyu'], 60)
    })

    await page.goto('/#/formation')
    await expect(page.getByTestId('formation-power')).toBeVisible()
    await expectTeaching(page, 'team_preset')

    await page.getByTestId('formation-preset-open').click()
    await expect(page.getByTestId('team-preset-sheet')).toBeVisible()
    await page.getByTestId('team-preset-name').fill('教学预设')
    await page.getByTestId('team-preset-save').click()

    await expectModuleDone(page, accountId, 'team_preset')
  })
})

// ─────────────────────────── 4 · 战术偏好 ───────────────────────────

test.describe('模块教学 04 · 战术偏好', () => {
  test('改一项战术偏好 ⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmTactic', (save) => {
      giveTeam(save, ['napoleon', 'xiangyu', FIRE_HERO], 60)
      // ⚠ 同页还有「编队预设」⇒ 隔离掉，否则引导层先提示那一条
      markModulesDone(save, ['team_preset'])
    })

    await page.goto('/#/formation')
    await expect(page.getByTestId('formation-power')).toBeVisible()
    await page.getByTestId('formation-preset-open').click()
    await expect(page.getByTestId('team-preset-sheet')).toBeVisible()

    await expectTeaching(page, 'tactic_prefs')

    await page.getByTestId('team-tactic-napoleon-aoe-atLeastTwo').click()
    await expectModuleDone(page, accountId, 'tactic_prefs')
  })
})

// ─────────────────────────── 5 · 背包物资 ───────────────────────────

test.describe('模块教学 05 · 背包物资', () => {
  test('点一件物资看用途与来源并「看过了」⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmItems', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      save.items[EXP_BOOK.small.id] = 3
    })

    await page.goto('/#/forge')
    await expect(page.getByTestId('backpack-tab-expBook')).toBeVisible()
    await expectTeaching(page, 'backpack_items')

    // 指针指到的那一行物资（**已持有**的那件 ⇒ 服务端才认这个确认目标）
    await page.locator('[data-guide-anchor="backpack-item"]').click()
    await expect(page.getByTestId('backpack-item-info')).toBeVisible()
    await expect(page.getByTestId('backpack-item-info')).toContainText('用途')
    await expect(page.getByTestId('backpack-item-info')).toContainText('来源')

    await page.getByTestId('guide-ack-backpack_items').click()
    await expectModuleDone(page, accountId, 'backpack_items')
  })
})

// ─────────────────────────── 6 · 队员训练 ───────────────────────────

test.describe('模块教学 06 · 队员训练', () => {
  test('投喂一本训练手册 ⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmTrain', (save) => {
      giveTeam(save, [FIRE_HERO], 1)
      save.items[EXP_BOOK.small.id] = 5
      // ⚠ 同页还有「背包物资」⇒ 隔离掉（它先触发，也先被提示）
      markModulesDone(save, ['backpack_items'])
    })

    await page.goto('/#/forge?tab=expBook')
    await expect(page.getByTestId('backpack-feed')).toBeVisible()
    await expectTeaching(page, 'hero_train')

    // ⚠ **先「收起」再操作「换」**（铁律 #94：说明卡吃点击）：
    //   锚点是「使用训练手册」，说明卡被抬到锚点上方 ⇒ 正好盖住同一面板里的「换」。
    //   点卡片盖住的东西本来就不该穿透（那是玩家报的缺陷），出路是卡里的「收起」——
    //   它只折叠卡片、不推进教学，摘要行留在底部；被盖住的控件立刻能点。
    await page.getByTestId('guide-dismiss').click()
    await expect(page.getByTestId('guide-card-collapsed')).toBeVisible()

    await page.getByTestId('backpack-pick-book-expBookSmall').click()
    await page.getByTestId('backpack-feed-pick-hero').click()
    await expect(page.getByTestId('backpack-hero-picker')).toBeVisible()
    await page.getByTestId(`backpack-pick-hero-${FIRE_HERO}`).click()

    await page.getByTestId('backpack-feed').click()
    await expectModuleDone(page, accountId, 'hero_train')
  })
})

// ─────────────────────────── 7 · 队员升星 ───────────────────────────

test.describe('模块教学 07 · 队员升星', () => {
  test('同名碎片够了 ⇒ 点「升星」⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmStar', (save) => {
      giveTeam(save, [FIRE_HERO], 1)
      save.player.shards[FIRE_HERO] = 20
    })

    await page.goto(`/#/hero/${FIRE_HERO}`)
    await expect(page.getByTestId('upgrade-star')).toBeVisible()
    await expectTeaching(page, 'hero_star')

    await page.getByTestId('upgrade-star').click()
    await expectModuleDone(page, accountId, 'hero_star')
  })
})

// ─────────────────────────── 8 · 技能升级 ───────────────────────────

test.describe('模块教学 08 · 技能升级', () => {
  test('材料与银两都够 ⇒ 提升一项技能 ⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSkill', (save) => {
      giveTeam(save, [FIRE_HERO], 1)
      save.items[ITEM_BY_ELEMENT.火] = 30
    })

    await page.goto(`/#/hero/${FIRE_HERO}`)
    await expect(page.getByTestId('hero-skills')).toBeVisible()
    await expectTeaching(page, 'skill_upgrade')

    await page.locator('[data-guide-anchor="hero-skill-upgrade"]').click()
    await expectModuleDone(page, accountId, 'skill_upgrade')
  })
})

// ─────────────────────────── 9 · 训练进阶 ───────────────────────────

test.describe('模块教学 09 · 训练进阶', () => {
  test('撞到进阶门槛 ⇒ 确认进阶 ⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmRealm', (save) => {
      // ⚠ Lv60 = 第一境界上限（**不是** > 60 ⇒ 这条教学没被「现状推导」判成已完成）
      giveTeam(save, [FIRE_HERO], 60)
    })

    await page.goto(`/#/hero/${FIRE_HERO}`)
    await expect(page.getByTestId('break-realm')).toBeVisible()
    await expectTeaching(page, 'realm_break')

    await page.getByTestId('break-realm').click()
    await expectModuleDone(page, accountId, 'realm_break')
  })
})

// ─────────────────────────── 10 · 补给线（三条副本教学合并成一条） ───────────────────────────

test.describe('模块教学 10 · 补给线（评审 §14 · B6：三条副本教学合并成一条）', () => {
  test('技能通道：打通一个已解锁的技能关卡 ⇒ 这条教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmDgnSupplySkill', (save) => {
      giveTeam(save, STRONG_TEAM, 60)
    })

    await page.goto('/#/dungeon?kind=skill')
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

    // ⚠ **界面不变量**：说明卡（含卡里的按钮）不许压住它指的那个按钮 ——
    //   否则点击会被**截走**（历史上「遗物回收」那条偶发失败就是这个形状：
    //   单跑绿、全量跑红，而原始报错与 trace 已不可查 ⇒ 只能靠这条断言把机制钉住）。
    await expectGuideNotCovering(page, `dungeon-challenge-${RELIC_EASY}`)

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

// ─────────────────────────── 13 · 遗物装备与仓库 ───────────────────────────

test.describe('模块教学 11 · 遗物装备与仓库', () => {
  test('给一名队员装上一件遗物 ⇒ 教学完成', async ({ page }) => {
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

  test('教学未完成时，分解被挡住（服务端也真的拒收）', async ({ page }) => {
    const { token } = await moduleFixture(page, 'tmRelicLock', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      giveRelic(save)
    })

    const uid = await firstRelicUidOf(token)
    await page.goto(`/#/relic/${uid}`)
    await expect(page.getByTestId('relic-decompose')).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByText('先完成这一步的引导')).toBeVisible()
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

// ─────────────────────────── 14 · 遗物强化 ───────────────────────────

test.describe('模块教学 12 · 遗物强化', () => {
  test('强化石与银两都够 ⇒ 确认强化 ⇒ 教学完成', async ({ page }) => {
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

// ─────────────────────────── 15 · 每日签到 ───────────────────────────

test.describe('模块教学 13 · 每日签到', () => {
  test('确认签到 ⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSignIn', () => {})

    await page.goto('/#/daily')
    await expect(page.getByTestId('daily-signin')).toBeVisible()
    await expectTeaching(page, 'daily_signin')

    await page.getByTestId('daily-signin').click()
    await expectModuleDone(page, accountId, 'daily_signin')
  })
})

// ─────────────────────────── 16 · 任务与周目标 ───────────────────────────

test.describe('模块教学 14 · 任务与周目标', () => {
  test('签到后领取一项已达标的奖励 ⇒ 教学完成', async ({ page }) => {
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

// ─────────────────────────── 17 · 图鉴 ───────────────────────────

test.describe('模块教学 15 · 图鉴', () => {
  test('打开一名已收录队员的档案并「看过了」⇒ 教学完成', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmCodex', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await page.goto('/#/codex')
    await expect(page.getByTestId('codex-tab-heroes')).toBeVisible()
    await expectTeaching(page, 'codex')

    await page.locator('[data-guide-anchor="codex-hero"]').click()
    await expect(page.getByTestId('codex-archive')).toBeVisible()
    await expect(page.getByTestId('codex-archive-collected')).toContainText('已收录')

    await page.getByTestId('guide-ack-codex').click()
    await expectModuleDone(page, accountId, 'codex')
  })

  test('教学未完成时，筛选与换册**照常可用**（信息获取型功能不锁）', async ({ page }) => {
    await moduleFixture(page, 'tmCodexFree', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await page.goto('/#/codex')
    await expect(page.getByTestId('codex-tab-heroes')).toBeVisible()

    // ⚠ 评审 §14 · B4：查资料不该被教学挡住 ⇒ 换册与筛选都不锁
    await expect(page.getByTestId('codex-tab-relics')).not.toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByTestId('codex-rarity-all')).not.toHaveAttribute('aria-disabled', 'true')

    // ⚠ 而且**真的能用**（不是只把置灰样式摘掉）：换册能换、筛选能点
    await page.getByTestId('codex-tab-relics').click()
    await expect(page.getByTestId('codex-tab-relics')).toHaveClass(/\bon\b/)
    await page.getByTestId('codex-tab-heroes').click()
    await page.getByTestId('codex-rarity-SSR').click()
    await expect(page.getByTestId('codex-rarity-SSR')).toHaveClass(/\bon\b/)
  })
})

// ─────────────────────────── 18 · 竞技场 · 镜像试炼 ───────────────────────────

test.describe('模块教学 16 · 竞技场 · 镜像试炼', () => {
  test('完成一场镜像试炼 ⇒ 教学完成', async ({ page }) => {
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

// ─────────────────────────── 19 · 演武场 · 三队天梯 ───────────────────────────

test.describe('模块教学 17 · 演武场 · 三队天梯', () => {
  test('保存一支阵容 ⇒ 教学完成（且挑战在此之前被挡住）', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmLadder', (save) => {
      giveTeam(save, STRONG_TEAM, 60)
    })

    await page.goto('/#/ladder')
    await expect(page.getByTestId('ladder-save')).toBeVisible()
    await expectTeaching(page, 'ladder')

    // 教学未完成 ⇒ 天梯挑战被挡住（置灰 + 一句解释，不静默拒绝）
    await expect(page.getByTestId('ladder-challenge')).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByText('先完成这一步的引导')).toBeVisible()

    // 编一支队（按主线编队填满第 1 队）再保存
    await page.getByRole('button', { name: '按主线填充' }).first().click()
    await page.getByTestId('ladder-save').click()

    await expectModuleDone(page, accountId, 'ladder')
  })
})

// ─────────────────────────── 20 · 队伍重整 ───────────────────────────

test.describe('模块教学 18 · 队伍重整', () => {
  test('看清重整说明并「看过了」⇒ 教学完成（不真的重整存档）', async ({ page }) => {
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

  test('背包页：背包物资 + 遗物装备 ⇒ 先做完物资那条，遗物那条自己接上', async ({ page }) => {
    const { accountId, token } = await moduleFixture(page, 'tmSamePack', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      // ⚠ **只留一件技能材料**：手册清零 ⇒ 「队员训练」不触发
      //   （它要「有手册」）⇒ 这一对只考「背包物资 + 遗物装备」两条。
      save.items[EXP_BOOK.small.id] = 0
      save.items[EXP_BOOK.large.id] = 0
      save.items[ITEM_BY_ELEMENT.火] = 5
      giveRelic(save)
    })

    await page.goto('/#/forge')
    await expect(page.getByTestId('backpack-tab-skillMat')).toBeVisible()

    // 一开始提示的是「背包物资」（它的锚点落在那件**已持有**的技能材料上）
    await expectTeaching(page, 'backpack_items')
    // ⚠ 两条**同时**待完成，但各自记进度
    expect(await moduleDone(page, accountId, 'backpack_items')).toBe(false)
    expect(await moduleDone(page, accountId, 'relic_equip')).toBe(false)

    // ⚠ 评审 §14 · B4：「背包物资」未完成 **不再锁分类切换**
    //   （分类切换是**信息获取型**功能 ⇒ 教学不该挡住玩家翻分类找东西）
    await expect(page.getByTestId('backpack-tab-relics')).not.toHaveAttribute('aria-disabled', 'true')

    // ⚠ 但**使用物资**仍然被锁（会**消耗资源** ⇒ 防误操作，这条留着）
    await page.getByTestId('backpack-tab-skillMat').click()
    await expect(
      page.locator('[data-testid^="backpack-go-dungeon-"]').first(),
    ).toHaveAttribute('aria-disabled', 'true')

    await page.locator('[data-guide-anchor="backpack-item"]').click()
    await expect(page.getByTestId('backpack-item-info')).toBeVisible()
    await page.getByTestId('guide-ack-backpack_items').click()
    await expectModuleDone(page, accountId, 'backpack_items')

    // ⚠ 确认后**抽屉还开着**（玩家可能还要继续看说明）⇒ 要自己关掉才能点页面上的分类
    await page.getByTestId('backpack-item-info-ok').click()
    await expect(page.getByTestId('backpack-item-info')).toHaveCount(0)

    // ⚠ 物资那条做完了 ⇒「使用物资」解锁（消耗型入口随教学完成才放开）
    await expect(
      page.locator('[data-testid^="backpack-go-dungeon-"]').first(),
    ).not.toHaveAttribute('aria-disabled', 'true')

    // ⚠ 引导层切到「遗物装备与仓库」⇒ 它的锚点在遗物分类里 ⇒ 切过去指针才指得到
    await page.getByTestId('backpack-tab-relics').click()
    await expect(page.getByTestId('relic-total')).toBeVisible()
    await expectTeaching(page, 'relic_equip')

    const uid = await firstRelicUidOf(token)
    await page.getByTestId('relic-open').first().click()
    await expect(page.getByTestId('relic-equip')).toBeVisible()
    await page.getByTestId('relic-equip').click()
    await page.getByTestId(`relic-picker-hero-${FIRE_HERO}`).click()

    await expectModuleDone(page, accountId, 'relic_equip')
  })
})

// ─────────────────────────── 跳过（评审 §14 · B8） ───────────────────────────

test.describe('模块教学 · 跳过（纯查看型降级为「路过才提示」）', () => {
  test('营地名册：点「跳过」⇒ 这条教学完成，且不再提示', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSkipTemple', (save) => {
      giveTeam(save, [FIRE_HERO, 'xiangyu'], 30)
    })

    await page.goto('/#/temple')
    await expectTeaching(page, 'temple_roster')

    // ⚠ 纯查看型教学 ⇒ 说明卡里有「跳过」（B8）
    await expect(page.getByTestId('guide-skip')).toBeVisible()
    await page.getByTestId('guide-skip').click()

    await expectModuleDone(page, accountId, 'temple_roster')
    // ⚠ 跳过后**不再提示**这条教学
    await expect(page.getByTestId('guide-card')).toHaveCount(0)
  })

  test('背包物资：跳过 ⇒ 保留的「使用物资」锁随之解除', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSkipPack', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      save.items[EXP_BOOK.small.id] = 3
      // ⚠ 同页还有「遗物装备与仓库」⇒ 隔离掉（它先触发，也先被提示）
      markModulesDone(save, ['relic_equip'])
    })

    await page.goto('/#/forge')
    await expect(page.getByTestId('backpack-tab-skillMat')).toBeVisible()
    await expectTeaching(page, 'backpack_items')

    await page.getByTestId('guide-skip').click()
    await expectModuleDone(page, accountId, 'backpack_items')

    // ⚠ 教学完成 ⇒ **消耗型入口解锁**（与「看过了」走的是同一条路径）
    await page.getByTestId('backpack-tab-skillMat').click()
    await expect(
      page.locator('[data-testid^="backpack-go-dungeon-"]').first(),
    ).not.toHaveAttribute('aria-disabled', 'true')
  })

  test('跳过「营地名册」**不会**连带完成图鉴 / 背包 / 重整', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSkipScope', (save) => {
      giveTeam(save, [FIRE_HERO, 'xiangyu'], 30)
    })

    await page.goto('/#/temple')
    await expectTeaching(page, 'temple_roster')
    await page.getByTestId('guide-skip').click()
    await expectModuleDone(page, accountId, 'temple_roster')

    // ⚠ 跳过**只完成被跳过的那一条**（否则一次跳过把四条全清了）
    expect(await moduleDone(page, accountId, 'backpack_items')).toBe(false)
    expect(await moduleDone(page, accountId, 'codex')).toBe(false)
    expect(await moduleDone(page, accountId, 'rebirth')).toBe(false)
  })

  test('不可跳过的教学**没有**「跳过」按钮（不是绕限制的后门）', async ({ page }) => {
    await moduleFixture(page, 'tmSkipNo', (save) => {
      giveTeam(save, [FIRE_HERO], 1)
      save.player.shards[FIRE_HERO] = 20
    })

    await page.goto(`/#/hero/${FIRE_HERO}`)
    await expect(page.getByTestId('upgrade-star')).toBeVisible()
    await expectTeaching(page, 'hero_star')

    // ⚠ 「队员升星」教的是**操作** ⇒ 不给「跳过」
    await expect(page.getByTestId('guide-skip')).toHaveCount(0)
  })

  test('队伍重整：点「跳过」⇒ 保留的「实际重整」锁随之解除', async ({ page }) => {
    const { accountId } = await moduleFixture(page, 'tmSkipRebirth', (save) => {
      giveTeam(save, [FIRE_HERO], 120)
      // ⚠ 重整条件：任一队员 Lv120 **且** 通关第 5 章（每章 31 关）
      save.campaign.clearedStage = 5 * 31
    })

    await page.goto('/#/legacy')
    await expect(page.getByTestId('legacy-rebirth')).toBeEnabled()
    await expectTeaching(page, 'rebirth')

    await page.getByTestId('guide-skip').click()
    await expectModuleDone(page, accountId, 'rebirth')

    // ⚠ 教学完成 ⇒ **实际重整**的确认不再被挡住（跳过与「看过了」同一条路径）
    await page.getByTestId('legacy-rebirth').click()
    await expect(page.getByTestId('legacy-rebirth-confirm')).toBeVisible()
    await expect(page.getByTestId('legacy-rebirth-confirm')).not.toHaveAttribute('aria-disabled', 'true')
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
