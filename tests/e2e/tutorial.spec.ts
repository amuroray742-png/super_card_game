import { test, expect, type Page } from '@playwright/test'
import { TUTORIAL_OPENING_STEPS } from '../../src/core/config/tutorial.ts'
import {
  buyPackAndCollect,
  cachedSaveOf,
  expectGuideNotCovering,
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
 * 4. **浏览器返回按步骤分层**（评审 §14 · B10）：第 1 步（首次付费前）后退会被拽回当前步骤；
 *    第 2–3 步**不再劫持**返回键（深链仍拦、底栏仍灰）；
 * 5. **底栏灰掉 + 说明**：开场期间不可用的入口灰着，点它给一句说明（不是静默拒绝）；
 * 6. **三步走完**：招募 → 编队 → 首胜，每一步都由**真实动作**推进。
 *
 * ⚠ **走 UI，不打 `POST /api/action`**（铁律 #26）：只测动作层会漏掉界面不变量。
 */
const OPENING = TUTORIAL_OPENING_STEPS.map((s) => s.instruction)

async function bootNewAccount(page: Page, prefix = 'tut') {
  const session = await registerAccount(uniqueUsername(prefix))
  await seedSession(page, session)
  // 从**主入口**落地（开局 URL）⇒ 守卫按开场步骤重定向
  await page.goto('/#/')
  await page.getByTestId('opening-skip').click()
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
    await expect(page.getByTestId('guide-instruction')).toHaveText(OPENING[0])

    // 高亮框压在「购买并开包」按钮上
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
    expect(await highlightCovers(page, 'gacha-buy-pack_newbie_ten')).toBe(true)

    // 说明卡带「概率与保底公示」入口（合规触点，就地可达）
    await expect(page.getByTestId('guide-compliance')).toBeVisible()
  })

  test('第 1 步能看到新手保底和概率公示', async ({ page }) => {
    await bootNewAccount(page)
    await expect(page.getByTestId('gacha-promise')).toHaveText('首次十连享 1 位传说队员保底')
    await page.getByTestId('guide-compliance').click()
    await expect(page).toHaveURL(/#\/compliance/)
    await expect(page.getByTestId('guide-layer')).toHaveCount(0)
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

  test('浏览器返回不能跳过开场（第 1 步仍劫持返回键）', async ({ page }) => {
    await bootNewAccount(page)
    await expect(page).toHaveURL(/#\/gacha/)

    // ⚠ **必须用「应用内跳转」造历史**（点底栏），**不能**用 `page.goto`：
    //   `page.goto` 造出来的记录触发的是「浏览器自己改 URL」（`event.state` 为 null）
    //   ⇒ 守卫按「不是返回键」处理 ⇒ 用例**根本测不到劫持**。
    //   （踩过：初版用 `page.goto` 造栈 ⇒ 对照实验（还原旧行为）时用例照样绿。）
    //   第 1 步底栏只放行「远征 / 营地 / 招募」（`openingAllowedRoutes`）。
    await page.getByTestId('tab-temple').click()
    await expect(page).toHaveURL(/#\/temple/)
    await page.getByTestId('tab-expedition').click()
    await expect(page).toHaveURL(/#\/expedition/)

    // 后退 ⇒ 目的地是「营地」≠ 当前步骤的目标路由（招募）⇒ **被拽回招募页**
    //   （第 1 步 = 首次付费前 ⇒ 返回键仍全量硬控；
    //     评审 §14 · B10 只放开**第 2–3 步**的返回键，深链与底栏照旧。）
    await page.goBack()
    await expect(page).toHaveURL(/#\/gacha/)

    // ⚠ **上一次按返回键不许「漏」到下一次跳转**：
    //   标记必须被这一轮读走 ⇒ 否则玩家只是点了底栏，也会被当成按了返回键而遭劫持。
    await page.getByTestId('tab-temple').click()
    await expect(page).toHaveURL(/#\/temple/)
  })

  test('第 2 步：浏览器返回**不再被劫持**（深链仍拦、底栏仍灰）', async ({ page }) => {
    await bootNewAccount(page)
    await buyPackAndCollect(page, 'pack_newbie_ten')
    await expect(page.getByTestId('guide-go')).toBeVisible()

    // ⚠ **必须用「应用内跳转」造历史**（点底栏），**不能**用 `page.goto`：
    //   `page.goto` 造出来的记录**不是 vue-router 自己的**（`event.state` 为 null）
    //   ⇒ 守卫按「浏览器自己改 URL」处理 ⇒ **压根不算返回键** ⇒ 用例测不到东西。
    //   （踩过：初版用 `page.goto` 造栈，对照实验（还原旧行为）时用例**照样绿**。）
    //   目标栈：/gacha → /temple → /formation（后两条都是 vue-router 自己的记录）
    await page.getByTestId('tab-temple').click()
    await expect(page).toHaveURL(/#\/temple/)
    await page.getByTestId('tab-formation').click()
    await expect(page).toHaveURL(/#\/formation/)

    // 后退 ⇒ **真的回到营地页**（评审 §14 · B10：第 2 步不再劫持返回键）
    //   ⚠ 这条断言就是 B10 的判据：旧口径（所有步骤都劫持）会把玩家拽回 /#/formation ⇒ 变红。
    await page.goBack()
    await expect(page).toHaveURL(/#\/temple/)

    // ⚠ **深链仍拦**（B10 只放开返回键）：/daily 在第 2 步照样被重定向回当前步骤
    await page.goto('/#/daily')
    await expect(page).toHaveURL(/#\/formation/)

    // ⚠ **底栏仍灰**：背包入口在第 2 步依旧不可用
    await expect(page.getByTestId('tab-forge')).toHaveAttribute('aria-disabled', 'true')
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
    await expect(page.getByTestId('guide-instruction')).toHaveText(OPENING[1])
    await expect(page.getByTestId('guide-highlight')).toHaveCount(0)
    // 「前往」气泡不能挡住这一页的购买按钮
    await expectGuideNotCovering(page, 'gacha-buy-pack_standard_ten')

    await page.getByTestId('guide-go').click()
    await expect(page).toHaveURL(/#\/formation/)
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
    expect(await highlightCovers(page, 'formation-autofill')).toBe(true)

    // ⚠ 第 2 步只教**一件事**：指向「一键编队」（评审 §14 · B2）
    //   技巧范围是这一分钟的关键 —— 别让没打过一场的新手去权衡前排后排与羁绊
    await expect(page.getByTestId('guide-instruction')).toContainText('一键编队')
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
    await expect(page.getByTestId('guide-instruction')).toHaveText(OPENING[2])

    await page.getByTestId('guide-go').click()
    await expect(page).toHaveURL(/#\/expedition/)
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
    expect(await highlightCovers(page, 'campaign-challenge')).toBe(true)

    // ⚠ 评审 §14 · B10：**第 3 步也不劫持返回键**（与第 2 步同口径）
    //   后退 ⇒ 回到上一条历史记录「阵位」页，**不被拽回远征页**
    //   （旧口径下这里会被劫持回 /#/expedition ⇒ 这条断言就是第 3 步的判据）
    await page.goBack()
    await expect(page).toHaveURL(/#\/formation/)
  })

  test('手动上阵 ⇒ 播报「编队战力 0 → N」（抽卡之后的谷底补一口确定性）', async ({ page }) => {
    await bootNewAccount(page)
    await buyPackAndCollect(page, 'pack_newbie_ten')
    await page.getByTestId('guide-go').click()
    await expect(page).toHaveURL(/#\/formation/)

    // 手动上阵：点空槽位 ⇒ 选人抽屉 ⇒ 挑一个人
    await page.getByTestId('formation-slot-0').click()
    await expect(page.getByTestId('team-picker-sheet')).toBeVisible()
    const row = page.locator('[data-testid^="team-pick-row-"]').first()
    await expect(row).toBeVisible()
    await row.click()

    // ⚠ **战力播报**（评审 §14 · B3）：
    //   抽卡（拿到奖）之后紧接着就是「纯配置」⇒ 情感曲线掉进谷底；
    //   编队成功那一刻要把战力变化**讲出来**（用已有数据做筹码放大，不新增系统）。
    const toast = page.locator('.toast')
    await expect(toast).toBeVisible()
    await expect(toast).toContainText('编队战力 0 →')
    // ⚠ 播报里的数字必须与页面上的战力**同一把尺**（不许两处各写一套格式）
    const power = (await page.getByTestId('formation-power').innerText()).trim()
    await expect(toast).toContainText(power)
  })

  test('点 × 只收起气泡，换个页面又会提示下一步', async ({ page }) => {
    await bootNewAccount(page)
    await page.getByTestId('guide-dismiss').click()
    await expect(page.getByTestId('guide-layer')).toHaveCount(0)
    await expect(page).toHaveURL(/#\/gacha/)
    await page.getByTestId('tab-temple').click()
    await expect(page.getByTestId('guide-go')).toHaveText('前往招募')
    await page.getByTestId('guide-go').click()
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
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
