import { test, expect, type Page } from '@playwright/test'
import type { SaveData } from '../../src/core/model/types.ts'
import { TUTORIAL_MODULES, TUTORIAL_MODULE_INDEX } from '../../src/core/config/tutorial.ts'
import { RELIC_INDEX } from '../../src/core/config/relics.ts'
import { ITEM_BY_ELEMENT } from '../../src/core/config/items.ts'
import { makeRelicUid } from '../../src/core/systems/relic.ts'
import { E2E_API_BASE, dismissOfflineReport, giveTeam, importFixture, markModulesDone } from './helpers'

/**
 * 设置页的「未完成的引导」清单。
 *
 * 引导只在进入对应页面时出现，长期不去的页面靠这份清单找回来。
 * 清单按 core 的模块表排序，点一条直接去那一页。打开清单本身不改变引导进度。
 * 前置存档一律用 `tutorialDone: false`。
 */
test.setTimeout(180_000)

/** 火系队员（升星教学用） */
const FIRE_HERO = 'libai'

/**
 * **依赖服务端仓库统计**的两条教学（它们的触发谓词要仓库事实）。
 *
 * ⚠ 客户端镜像里 `save.relics` 只有**已装备**件 ⇒ 这两条**客户端算不出来**
 *   ⇒ 仓库统计没到位 ⇒ 这两条**一次都不会出现**。
 *
 * ⚠ 评审 §14 · B6：原先的第三条（强化补给）已合并进「补给线」⇒
 *   「补给线」不再依赖仓库统计（技能 / 遗物线不需要它）。
 */
const RELIC_ONLY_MODULES = ['relic_equip', 'relic_upgrade']

// ─────────────────────────── 辅助 ───────────────────────────

/**
 * 读**服务端**存档（真相；客户端镜像只是只读缓存）。
 *
 * ⚠ `GET /api/save` 的 `payload` 是**序列化后的字符串** ⇒ 要自己 `JSON.parse`。
 */
async function serverSaveOf(token: string): Promise<SaveData | null> {
  const res = await fetch(`${E2E_API_BASE}/api/save`, {
    headers: { authorization: `Bearer ${token}` },
  })
  const body = (await res.json()) as { payload?: string }
  if (!body.payload) return null
  return JSON.parse(body.payload) as SaveData
}

/** 教学进度子树的**快照**（只留「哪几条完成了」，别的一概不看） */
function doneMap(save: SaveData | null): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  for (const def of TUTORIAL_MODULES) {
    out[def.id] = save?.tutorial?.modules?.[def.id]?.done === true
  }
  return out
}

/** 造一个前置存档（教学处于「未完成」状态） */
async function pendingFixture(
  page: Page,
  prefix: string,
  mutate: (save: SaveData) => void = () => {},
): Promise<{ accountId: number; token: string }> {
  return importFixture(page, prefix, mutate, { tutorialDone: false })
}

/** 进设置页 */
async function gotoSettings(page: Page): Promise<void> {
  await page.goto('/#/settings')
  await expect(page.getByTestId('settings-guide')).toBeVisible()
  await dismissOfflineReport(page)
}

/**
 * 往存档里塞一件遗物（**未装备**）。
 *
 * ⚠ 导入校验要求副词条与词条池**逐字段相等**（`stat` / `kind` / `zone` / `value`）
 *   ⇒ 这里直接抄 `def.subStatPool` 的前两条。
 */
function giveRelic(save: SaveData, defId = 'set_zhanshen_1', level = 1): void {
  const def = RELIC_INDEX.get(defId)
  const uid = makeRelicUid(save.relics.length + 1)
  save.relics = [
    ...save.relics,
    {
      uid,
      defId,
      level,
      subStats: (def?.subStatPool ?? []).slice(0, 2),
      locked: false,
    },
  ]
  save.relicSeq = save.relics.length
}

// ─────────────────────────── 1 · 入口的出现与隐藏 ───────────────────────────

test.describe('未完成的引导 · 入口', () => {
  test('没有未完成的引导时，入口整个隐藏', async ({ page }) => {
    // 默认夹具把引导全标成「已完成」⇒ 清单为空 ⇒ 入口不该出现
    await importFixture(page, 'gpHidden', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await gotoSettings(page)
    await expect(page.getByTestId('guide-pending-entry')).toHaveCount(0)
  })

  test('有待完成的引导时入口出现，清单按模块表顺序', async ({ page }) => {
    await pendingFixture(page, 'gpList', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await gotoSettings(page)

    const entry = page.getByTestId('guide-pending-entry')
    await expect(entry).toBeVisible()
    await expect(entry).toHaveText(/未完成的引导 · \d+ 条/)

    await entry.click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    const rows = page.locator('.pending-row')
    const count = await rows.count()
    expect(count, '清单是空的，入口不该出现').toBeGreaterThan(0)

    // 按钮上的条数和清单行数一致
    await expect(entry).toContainText(`${count} 条`)

    // ⚠ 顺序必须与 **core 模块表**一致（唯一一份顺序口径）
    const order: string[] = TUTORIAL_MODULES.map((d) => d.id)
    const rendered: string[] = []
    for (const row of await rows.all()) {
      const testid = await row.getAttribute('data-testid')
      const id = testid?.replace('guide-pending-item-', '') ?? ''
      rendered.push(id)
    }
    expect(rendered.length).toBe(count)
    const positions = rendered.map((id) => order.indexOf(id))
    for (const p of positions) expect(p, '清单里有不在模块表里的模块').toBeGreaterThanOrEqual(0)
    for (let i = 1; i < positions.length; i += 1) {
      expect(positions[i], '清单顺序与模块表不一致').toBeGreaterThan(positions[i - 1])
    }

    await expect(page.getByTestId('guide-pending-item-team_preset')).toContainText(TUTORIAL_MODULE_INDEX.get('team_preset')!.title)
  })

  test('打开清单**不触发**任何教学（服务端存档一个字节都没变）', async ({ page }) => {
    const { token } = await pendingFixture(page, 'gpNoTrigger', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
    })

    await gotoSettings(page)
    const before = doneMap(await serverSaveOf(token))

    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()
    await page.getByTestId('guide-pending-close').click()
    await expect(page.getByTestId('guide-pending-sheet')).toHaveCount(0)

    // ⚠ 入口**不是「进入模块」** ⇒ 教学进度不许有任何变化
    expect(doneMap(await serverSaveOf(token))).toEqual(before)
    expect(before.team_preset).toBe(false)
  })

  test('遗物两条是**唯一**未完成时，入口**仍然出现**（不许因为仓库统计没到位就整个隐藏）', async ({ page }) => {
    await pendingFixture(page, 'gpRelicOnly', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      giveRelic(save)
      save.items.relicStoneTier1 = 5
      // ⚠ 只留遗物三条未完成 ⇒ 清单里只剩它们
      //   ⇒ 入口的可见性**完全依赖服务端仓库统计**（客户端镜像里只有已装备件）
      //   ⇒ 仓库统计没到位 ⇒ 清单算成空 ⇒ 入口**整个隐藏**
      //      ⇒ 玩家永远打不开清单 ⇒ 统计也就永远拉不到（铁律 #10 的死锁）。
      markModulesDone(
        save,
        TUTORIAL_MODULES.map((d) => d.id).filter((id) => !RELIC_ONLY_MODULES.includes(id)),
      )
    })

    await gotoSettings(page)
    await expect(page.getByTestId('guide-pending-entry')).toBeVisible()

    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()
    // 遗物两条的触发谓词要**服务端仓库统计** ⇒ 统计到位了它们才在清单里
    await expect(page.getByTestId('guide-pending-item-relic_equip')).toBeVisible()
    await expect(page.getByTestId('guide-pending-item-relic_upgrade')).toBeVisible()
  })
})

// ─────────────────────────── 2 · 点击直达 ───────────────────────────

test.describe('未完成的引导 · 点击直达', () => {
  test('点「队员升星」⇒ 落到队员详情页（带参数的路由也跳得过去）', async ({ page }) => {
    await pendingFixture(page, 'gpJump', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      // ⚠ 「队员升星」的触发谓词要**同名碎片够** ⇒ 不给碎片这条根本不在清单里
      save.player.shards[FIRE_HERO] = 20
    })

    await gotoSettings(page)
    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    await page.getByTestId('guide-pending-item-hero_star').click()

    // ⚠ `/hero/:id` **带必填参数** ⇒ 光有路由名跳不过去 ⇒ 靠模块表登记的「直达目标」
    await expect(page).toHaveURL(new RegExp(`/#/hero/${FIRE_HERO}$`))
    await expect(page.getByTestId('upgrade-star')).toBeVisible()

    // 抽屉关掉了（它贴底、盖住一整块 ⇒ 留着会挡住目标页面）
    await expect(page.getByTestId('guide-pending-sheet')).toHaveCount(0)
  })

  test('点「遗物强化」⇒ 落到遗物仓库（仓库走服务端分页，没有单件 uid 可跳）', async ({ page }) => {
    await pendingFixture(page, 'gpRelic', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      // ⚠ 「遗物强化」的触发谓词要「仓库里**有可强化的遗物**」
      //   ⇒ 光有遗物不够，还得有强化石（`canUpgradeRelic` 要材料 + 银两都够）
      giveRelic(save)
      save.items.relicStoneTier1 = 5
    })

    await gotoSettings(page)
    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    // ⚠ 仓库走**服务端分页**、客户端镜像里只有已装备件 ⇒ 没有单件 uid 可跳
    //   ⇒ 直达目标落在「遗物仓库」（背包页的遗物分类）
    await page.getByTestId('guide-pending-item-relic_upgrade').click()
    await expect(page).toHaveURL(/#\/forge\?tab=relics/)

    // 提示的是刚点的那一条，指着仓库里的遗物，点开后改指强化按钮
    await expect(page.getByTestId('guide-instruction')).toHaveText(TUTORIAL_MODULE_INDEX.get('relic_upgrade')!.instruction)
    await page.getByTestId('relic-open').first().click()
    await expect(page.getByTestId('guide-highlight')).toHaveAttribute('data-guide-anchor-id', 'relic-upgrade')
  })

  test('点「技能升级」⇒ 落地后提示的是**那一条**（不串成同页的「队员升星」）', async ({ page }) => {
    await pendingFixture(page, 'gpFocus', (save) => {
      giveTeam(save, [FIRE_HERO], 30)
      // ⚠ 故意让**同页承载多条**教学成立：
      //   队员详情页同时承载「队员升星 / 技能升级 / 训练进阶」
      //   ⇒ 引导层默认按模块表顺序挑「锚点指得到」的那一条
      //   ⇒ 不修的话，点「技能升级」会看到「队员升星」（**点 A 弹出 B**）
      save.player.shards[FIRE_HERO] = 20
      save.items[ITEM_BY_ELEMENT.火] = 30
    })

    await gotoSettings(page)
    await page.getByTestId('guide-pending-entry').click()
    await expect(page.getByTestId('guide-pending-sheet')).toBeVisible()

    await page.getByTestId('guide-pending-item-skill_upgrade').click()
    await expect(page).toHaveURL(new RegExp(`/#/hero/${FIRE_HERO}$`))

    // ⚠ 落地后提示的必须是**玩家点的那一条**
    const def = TUTORIAL_MODULE_INDEX.get('skill_upgrade')
    expect(def, '「技能升级」不在模块表里').toBeTruthy()
    await expect(page.getByTestId('guide-instruction')).toHaveText(def!.instruction)
    const anchorId = await page.getByTestId('guide-highlight').getAttribute('data-guide-anchor-id')
    expect(def!.anchors, `指针落在了别的锚点上：${anchorId}`).toContain(anchorId)
  })
})
