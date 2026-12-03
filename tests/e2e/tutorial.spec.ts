import { test, expect, type Page } from '@playwright/test'
import {
  buyPackAndCollect,
  cachedSaveOf,
  giveTeam,
  importFixture,
  registerAccount,
  seedSession,
  uniqueUsername,
  waitForAction,
} from './helpers'

/**
 * **开场三步**的端到端用例（细化稿 §11.2）。
 *
 * ## 守什么
 *
 * 1. **第 1 步直达招募**：新号从主入口落地 ⇒ 直接进 `/gacha`，引导层亮出购买按钮；
 * 2. **深链不能跳过开场**：`/daily` 这类页面在开场期间一律被重定向回当前步骤；
 * 3. **白名单始终可达**：合规与概率公示、设置、账号恢复入口不受门禁影响；
 * 4. **浏览器返回不能跳过**：后退不会把玩家带回上一步之前的状态；
 * 5. **底栏灰掉 + 说明**：开场期间不可用的入口灰着，点它给一句说明（不是静默拒绝）；
 * 6. **三步走完**：招募 → 编队 → 首胜，每一步都由**真实动作**推进。
 *
 * ⚠ **走 UI，不打 `POST /api/action`**（铁律 #26）：只测动作层会漏掉界面不变量。
 */
async function bootNewAccount(page: Page, prefix = 'tut') {
  const session = await registerAccount(uniqueUsername(prefix))
  await seedSession(page, session)
  // 从**主入口**落地（开局 URL）⇒ 守卫按开场步骤重定向
  await page.goto('/#/')
  await page.waitForLoadState('networkidle')
  return session
}

/** 高亮框是否压在目标元素上（粗略：中心点落在目标矩形内） */
async function highlightCovers(page: Page, targetTestId: string): Promise<boolean> {
  const box = await page.getByTestId('guide-highlight').boundingBox()
  const target = await page.getByTestId(targetTestId).boundingBox()
  if (!box || !target) return false
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  return cx >= target.x && cx <= target.x + target.width && cy >= target.y && cy <= target.y + target.height
}

test.describe('开场三步', () => {
  test('新号落地 ⇒ 第 1 步直达招募，引导层亮出购买按钮', async ({ page }) => {
    await bootNewAccount(page)

    // 落地就是招募页（**不是**远征页：守卫按开场步骤重定向）
    await expect(page).toHaveURL(/#\/gacha/)
    await expect(page.getByTestId('guide-card')).toBeVisible()
    await expect(page.getByTestId('guide-narrative')).toContainText('守夜人')

    // 高亮框压在「购买并开包」按钮上
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
    expect(await highlightCovers(page, 'gacha-buy-pack_newbie_ten')).toBe(true)

    // 说明卡带「概率与保底公示」入口（合规触点，就地可达）
    await expect(page.getByTestId('guide-compliance')).toBeVisible()
  })

  test('深链不能跳过开场 ⇒ 被重定向回当前步骤', async ({ page }) => {
    await bootNewAccount(page)
    await expect(page).toHaveURL(/#\/gacha/)

    // 背包 / 每日 / 图鉴 这些页面在开场期间一律重定向回当前步骤
    for (const hash of ['#/daily', '#/codex', '#/forge', '#/arena']) {
      await page.goto(`/${hash}`)
      await page.waitForLoadState('networkidle')
      await expect(page).toHaveURL(/#\/gacha/)
    }
  })

  test('白名单始终可达（合规与概率公示 / 设置）', async ({ page }) => {
    await bootNewAccount(page)

    await page.goto('/#/compliance')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveURL(/#\/compliance/)
    await expect(page.locator('body')).toContainText('概率')

    await page.goto('/#/settings')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveURL(/#\/settings/)
  })

  test('浏览器返回不能跳过开场', async ({ page }) => {
    await bootNewAccount(page)
    await expect(page).toHaveURL(/#\/gacha/)

    // 往合规页走一趟再后退 —— 守卫会把玩家送回当前步骤，不会掉出开场
    await page.goto('/#/compliance')
    await page.waitForLoadState('networkidle')
    await page.goBack()
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveURL(/#\/gacha/)

    // ⚠ **再退一步**：这次退的是**应用内**的另一条记录
    //   （⚠ 不能拿 about:blank 断言 —— 那是 Playwright 新开页面时的初始条目；
    //     真实浏览器里第一条记录就是游戏本身 ⇒ 退出去是「离开游戏」，不是门禁的洞。）
    await page.goto('/#/settings')
    await page.waitForLoadState('networkidle')
    await page.goBack()
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveURL(/#\/gacha/)
  })

  test('底栏不可用的入口灰掉并给一句说明', async ({ page }) => {
    await bootNewAccount(page)

    const backpackTab = page.getByTestId('tab-forge')
    await expect(backpackTab).toHaveAttribute('aria-disabled', 'true')

    // 点了给一句说明，**不静默拒绝**、也不跳走
    //
    // ⚠ `force: true` 的原因：Playwright 把 `aria-disabled="true"` 的按钮判为
    //   「不可交互」（actionability 检查直接跳过点击）⇒ 不 force 会一直等。
    //   但**真人点灰掉的底栏是能点的**（我们要的是「点了给一句说明」），
    //   所以这里强制发出一次真实鼠标点击，而不是绕过交互。
    await backpackTab.click({ force: true })
    await expect(page.getByText('先完成当前的引导步骤')).toBeVisible()
    await expect(page).toHaveURL(/#\/gacha/)
  })

  test('走完第 1 步 ⇒ 引导层切到第 2 步（编队）', async ({ page }) => {
    await bootNewAccount(page)
    await expect(page.getByTestId('guide-card')).toBeVisible()

    await buyPackAndCollect(page, 'pack_newbie_ten')

    // 招募完成 ⇒ 开场进入第 2 步；玩家还在招募页 ⇒ 说明卡给「前往阵位」
    await expect(page.getByTestId('guide-go')).toBeVisible()
    await expect(page.getByTestId('guide-narrative')).toContainText('信号发出去了')

    await page.getByTestId('guide-go').click()
    await expect(page).toHaveURL(/#\/formation/)
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
    expect(await highlightCovers(page, 'formation-autofill')).toBe(true)
  })

  test('走完第 2 步 ⇒ 引导层切到第 3 步（打通营地外沿）', async ({ page }) => {
    await bootNewAccount(page)
    await buyPackAndCollect(page, 'pack_newbie_ten')
    await page.getByTestId('guide-go').click()
    await expect(page).toHaveURL(/#\/formation/)

    // 一键编队 ⇒ 第 2 步完成
    await page.getByTestId('formation-autofill').click()
    await expect(page.getByTestId('formation-autofill-dialog')).toBeVisible()
    await page.getByTestId('formation-autofill-apply').click()
    await expect(page.getByTestId('guide-go')).toBeVisible()
    await expect(page.getByTestId('guide-narrative')).toContainText('渠首那头')

    await page.getByTestId('guide-go').click()
    await expect(page).toHaveURL(/#\/expedition/)
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
    expect(await highlightCovers(page, 'campaign-challenge')).toBe(true)
  })

  test('「知道了」只收起说明卡，不推进教学', async ({ page }) => {
    await bootNewAccount(page)
    await expect(page.getByTestId('guide-card')).toBeVisible()

    await page.getByTestId('guide-dismiss').click()
    await expect(page.getByTestId('guide-card')).toHaveCount(0)
    // 步骤没变：仍在第 1 步（去招募）
    await expect(page.getByTestId('guide-go')).toHaveCount(0)
    await expect(page).toHaveURL(/#\/gacha/)
  })
})

/**
 * **开场战败兜底**（细化稿 §5.4）。
 *
 * ⚠ **为什么单独造一个低战力存档**：第 1 关对新号**没有卡关记录**
 *   （设计稿 §3.4 的基线：3 组种子 × 4 档阵容全部通过），
 *   ⇒ 走正常流程**碰不到**战败分支 ⇒ 必须构造一个「一级小队打第 1 关」的存档，
 *   否则这条兜底会退化成**从没跑过的死代码**。
 *
 * ⚠ `openingDone: false`：这份存档**主线一关都没通**（`clearedStage = 0`），
 *   服务端按此推导出的开场步骤是 **3**（编队完成、只差首胜）⇒ 兜底出口才会出现。
 */
test.describe('开场战败兜底（§5.4）', () => {
  test('第 1 关战败 ⇒ 给出「调整阵容」与「训练队员」两个出口', async ({ page }) => {
    const { accountId } = await importFixture(
      page,
      'defeat',
      (save) => {
        // 一级小队打第 1 关 → 必败（与 battle.spec.ts 的构造一致）
        giveTeam(save, ['libai'], 1)
      },
      { openingDone: false },
    )

    await page.goto('/#/expedition')
    await expect(page.getByTestId('campaign-challenge')).toBeVisible()

    const body = await waitForAction(page, 'campaign.challenge', {
      trigger: async () => {
        await page.getByTestId('campaign-challenge').click()
      },
    })
    expect((body.result as unknown as { win: boolean }).win).toBe(false)

    // 战斗演出播完（跳过）⇒ 结算面板出现 ⇒ 兜底出口同时出现
    const panel = page.getByTestId('challenge-replay')
    await expect(panel).toBeVisible({ timeout: 15_000 })
    await panel.getByTestId('battle-skip').click()

    await expect(page.getByTestId('defeat-assist')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('defeat-adjust-team')).toBeVisible()
    await expect(page.getByTestId('defeat-train')).toBeVisible()

    // ⚠ **不提供数值兜底**：战败不发奖、不推进主线进度
    await expect.poll(async () => (await cachedSaveOf(page, accountId))?.campaign?.clearedStage, {
      timeout: 8000,
    }).toBe(0)
  })

  test('「调整阵容」⇒ 回阵位页（不回退开场步骤）', async ({ page }) => {
    await importFixture(
      page,
      'defeatteam',
      (save) => {
        giveTeam(save, ['libai'], 1)
      },
      { openingDone: false },
    )

    await page.goto('/#/expedition')
    await waitForAction(page, 'campaign.challenge', {
      trigger: async () => {
        await page.getByTestId('campaign-challenge').click()
      },
    })
    const panel = page.getByTestId('challenge-replay')
    await expect(panel).toBeVisible({ timeout: 15_000 })
    await panel.getByTestId('battle-skip').click()

    await page.getByTestId('defeat-adjust-team').click()
    await expect(page).toHaveURL(/#\/formation/)
    // 覆盖层必须收起（它是全局的，不收会盖住新页面）
    await expect(panel).toHaveCount(0)
  })

  test('「训练队员」⇒ 投喂训练手册后直接再战', async ({ page }) => {
    const { accountId } = await importFixture(
      page,
      'deftrain',
      (save) => {
        giveTeam(save, ['libai'], 1)
      },
      { openingDone: false },
    )

    await page.goto('/#/expedition')
    await waitForAction(page, 'campaign.challenge', {
      trigger: async () => {
        await page.getByTestId('campaign-challenge').click()
      },
    })
    const panel = page.getByTestId('challenge-replay')
    await expect(panel).toBeVisible({ timeout: 15_000 })
    await panel.getByTestId('battle-skip').click()

    await page.getByTestId('defeat-train').click()
    const train = page.getByTestId('defeat-train-panel')
    await expect(train).toBeVisible()
    // 预览写清楚「投入几本 → 多少经验」（core 口径）
    await expect(train).toContainText('投入')

    const levelBefore = (await cachedSaveOf(page, accountId))?.heroes?.['libai']?.level ?? 1

    // 训练完 ⇒ **直接再战**（服务端动作回来了就自动重打同一关）
    const feed = await waitForAction(page, 'hero.feedBooks', {
      trigger: async () => {
        await page.getByTestId('defeat-train-apply').click()
      },
    })
    const result = feed.result as unknown as { booksUsed: number }
    expect(result.booksUsed).toBeGreaterThan(0)

    await expect
      .poll(async () => (await cachedSaveOf(page, accountId))?.heroes?.['libai']?.level ?? 1, {
        timeout: 10_000,
      })
      .toBeGreaterThan(levelBefore)

    // 训练完直接重打同一关 ⇒ 新的战斗回放覆盖层出现
    await expect(page.getByTestId('challenge-replay')).toBeVisible({ timeout: 15_000 })
  })
})
