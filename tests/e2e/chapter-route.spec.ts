import { test, expect, type Page } from '@playwright/test'
import { getStage } from '../../src/core/config/stages.ts'
import { dismissOfflineReport, dismissReplay, giveTeam, importFixture, waitForAction } from './helpers'

/**
 * **首章叙事反馈 · 路线图**（端到端）。
 *
 * ## 这条用例守什么
 *
 * 「节点状态」是**纯派生**的（`deriveChapterNodes(clearedStage, chapterId)`），
 * 看着没有服务端参与 ⇒ 很容易退化成「界面自己算」：
 * 界面自己算 ⇒ 两处口径会分叉（core 单测全绿，玩家看到的却是错的）。
 *
 * 所以这里全部**走 UI + 真实服务端**：
 * 真实首胜 → 服务端推进 `campaign.clearedStage` → 路线图读**服务端存档镜像**推导状态。
 *
 * ## 四条断言
 *
 * ① **首胜第 1 关 ⇒ 只有 1 个节点转「已通水」**（营地外沿）。
 *    ⚠ 不是 3 个：词表会循环三次，第 1 关只对应「营地外沿」这一个词。
 * ② **刷新后状态一致**（状态是派生的，不是随手记的）。
 * ③ **章末首领关首胜 ⇒ 章末节点「上游闸口」转态 + 章末提示句**
 *    （承载「村子由断水变为已通水」，`plan.md` §第一章）。
 * ④ **开场期间没有这个入口**（守卫不放行这一页 ⇒ 不能留「点了没反应」的死按钮）。
 */

/** 一支能打赢第 1 章首领关的队伍（实测 300 个种子 300/300 获胜） */
const BOSS_TEAM = ['xiangyu', 'fankuai'] as const

/**
 * 真实打一场主线关卡（走玩家那条路：远征页「挑战此关」）。
 *
 * ⚠ 主线推进的唯一路径是**手动挑战**，且只能打「下一关」⇒ 想打第 N 关，
 *   前置进度必须垫到 N − 1。
 */
async function challengeMain(
  page: Page,
  prefix: string,
  stageId: number,
  team: readonly string[],
  level: number,
  openingDone: boolean,
): Promise<{ win: boolean }> {
  await importFixture(
    page,
    prefix,
    (save) => {
      giveTeam(save, team, level)
      save.campaign.clearedStage = stageId - 1
    },
    { openingDone },
  )

  await page.goto('/#/expedition')
  await page.waitForLoadState('networkidle')
  await dismissOfflineReport(page)

  // ⚠ **先等存档真的加载完**：「主卡指向下一关的名字」就是存档已加载的证据
  await expect(page.getByTestId('stage-detail-open')).toContainText(getStage(stageId).name)

  // ⚠ **路线图入口的开场口径**：开场期间这一页被门禁拦着 ⇒ 入口**不出现**
  //   （不做「点了没反应」的死按钮，铁律 #10）；开场完成后入口出现。
  if (openingDone) {
    await expect(page.getByTestId('chapter-route-entry'), '开场完成后应有路线图入口').toBeVisible()
  } else {
    await expect(
      page.getByTestId('chapter-route-entry'),
      '开场期间不该出现路线图入口（这一页被开场门禁拦着）',
    ).toHaveCount(0)
  }

  const body = await waitForAction(page, 'campaign.challenge', {
    trigger: async () => {
      await page.getByTestId('campaign-challenge').click()
    },
  })
  const result = body.result as unknown as { stageId: number; win: boolean }
  expect(result.stageId, '推征页的「挑战此关」必须打下一关').toBe(stageId)
  return result
}

test.describe('首章叙事反馈 · 路线图', () => {
  test('首胜第 1 关 ⇒ 只有「营地外沿」转已通水；刷新后状态一致', async ({ page }) => {
    // ① 真实首胜第 1 关（开场期间没有路线图入口 ⇒ 入口口径由 helper 断言）
    const result = await challengeMain(page, 'chroute-first', 1, BOSS_TEAM, 60, false)
    expect(result.win, '这支队伍应当能打赢第 1 关').toBe(true)

    // 首胜后入口出现（开场已完成）
    await expect(page.getByTestId('chapter-route-entry')).toBeVisible()

    // ③ 进路线图：**只有 1 个**节点转态
    await page.goto('/#/chapter-route')
    await expect(page.getByTestId('chapter-route-node-ch1-route-1')).toBeVisible()
    await expect(page.getByTestId('chapter-route-node-ch1-route-1')).toHaveAttribute('data-state', 'flowing')
    await expect(
      page.locator('[data-testid^="chapter-route-node-"][data-state="flowing"]'),
      '第 1 关首胜只该转 1 个节点（不是 3 个）',
    ).toHaveCount(1)
    await expect(page.getByTestId('chapter-route-node-ch1-route-2')).toHaveAttribute('data-state', 'dry')
    await expect(page.getByTestId('chapter-route-node-ch1-end')).toHaveAttribute('data-state', 'dry')
    await expect(page.getByTestId('chapter-route-progress')).toContainText('已通水 1 / 11')

    // ④ 刷新后状态一致（状态是派生的，不是随手记的）
    await page.reload()
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('chapter-route-node-ch1-route-1')).toHaveAttribute('data-state', 'flowing')
    await expect(
      page.locator('[data-testid^="chapter-route-node-"][data-state="flowing"]'),
    ).toHaveCount(1)
  })

  test('开场期间深链进不了路线图 ⇒ 被守卫重定向回当前步骤', async ({ page }) => {
    // 前置：有阵容、主线一关都没通 ⇒ 开场第 3 步（目标路由 = 远征页）
    await importFixture(
      page,
      'chroute-deep',
      (save) => {
        giveTeam(save, BOSS_TEAM, 60)
        save.campaign.clearedStage = 0
      },
      { openingDone: false },
    )
    await page.goto('/#/chapter-route')
    await page.waitForLoadState('networkidle')
    // ⚠ 深链不能跳过开场 ⇒ 落点必须是当前步骤的目标路由
    await expect(page).toHaveURL(/#\/expedition/)
    // 入口也不出现（不做「点了没反应」的死按钮）
    await expect(page.getByTestId('chapter-route-entry')).toHaveCount(0)
  })

  test('章末首领关首胜 ⇒ 「上游闸口」转已通水，并给出章末提示句', async ({ page }) => {
    // 前置：主线进度垫到第 30 关 ⇒ 下一关就是章末首领关（第 31 关）
    const result = await challengeMain(page, 'chroute-boss', 31, BOSS_TEAM, 60, true)
    expect(result.win, '这支队伍应当能打赢第 1 章首领关').toBe(true)

    // ⚠ 章末提示句（唯一一份，来自 core 节点表）
    await expect(page.getByTestId('battle-skip')).toBeVisible()
    await expect(page.locator('.toast').filter({ hasText: '闸口通水，补给车回营' })).toHaveCount(0)
    await page.getByTestId('battle-skip').click()
    await expect(page.locator('.toast')).toContainText('闸口通水，补给车回营', { timeout: 8000 })

    await dismissReplay(page)
    await page.goto('/#/chapter-route')
    await expect(page.getByTestId('chapter-route-node-ch1-end')).toHaveAttribute('data-state', 'flowing')
    await expect(page.getByTestId('chapter-route-node-ch1-end')).toContainText('上游闸口')
    // 10 个路线节点（第 1 ~ 10 关）+ 章末节点 = 11 个全亮
    await expect(
      page.locator('[data-testid^="chapter-route-node-"][data-state="flowing"]'),
    ).toHaveCount(11)
    await expect(page.getByTestId('chapter-route-progress')).toContainText('已通水 11 / 11')
  })
})
