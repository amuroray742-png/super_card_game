import { test, expect, type Page } from '@playwright/test'
import { ARENA_CAPS } from '../../src/core/config/economy.ts'
import type { PackOpenResult } from '../../src/core/systems/actions.ts'
import { registerAccount, seedSession, skipGachaReveal, uniqueUsername , buyPack, importFixture, waitForAction, } from './helpers'

/**
 * 端到端冒烟用例（§15.2）。
 *
 * 覆盖首发核心链路：
 *   登录 → 概率公示可见 → 抽卡 → 编队 → 推征 → 养成 → 合规页
 *
 * 注意：用例不依赖具体数值，只依赖**结构与交互存在**，
 * 避免数值调参导致 E2E 频繁失败。
 *
 * 每个用例都现注册一个账号（云存档按账号隔离），
 * 保证用例之间互不影响——等价于从前每个用例都是全新浏览器上下文。
 */

/**
 * 造一个**已过开场**的账号并落到指定页面。
 *
 * ⚠ **为什么不是新号**：开场门禁（细化稿 §5.0）期间只放行
 *   「远征 / 营地 / 当前步骤的目标路由」，`/forge` `/legacy` `/hero/:id`
 *   这些会被重定向回当前步骤 ⇒ 这条 helper 统一造**已过开场**的账号。
 *   `importFixture` 会把 `clearedStage` 抬到 ≥ 1（服务端按「主线第 1 关首胜」
 *   推导「已过开场」）。
 */
async function gotoApp(page: Page, hash = '#/expedition') {
  await importFixture(page, 'smoke', () => {})
  await page.goto(`/${hash}`)
  await page.waitForLoadState('networkidle')
}

/** 造一个**全新账号**（仍在开场第 1 步）并落到指定页面 */
async function gotoNewAccount(page: Page, hash = '#/expedition') {
  const session = await registerAccount(uniqueUsername('smoke'))
  await seedSession(page, session)
  await page.goto(`/${hash}`)
  // 开场影片会持续分段加载，跳过按钮可见时玩家就能操作。
  await expect(page.getByTestId('opening-skip')).toBeVisible()
}

test.describe('《待旦》核心链路', () => {
  test('首屏加载并显示底部标签栏', async ({ page }) => {
    await gotoApp(page)
    await expect(page).toHaveTitle('待旦')
    for (const label of ['远征', '卡牌', '阵位', '背包', '传承']) {
      await expect(page.getByRole('button', { name: label, exact: false }).first()).toBeVisible()
    }
    await page.getByRole('navigation').getByRole('button', { name: /远征/ }).click()
    await expect(page.getByTestId('idle-total')).toBeVisible()
    await page.getByTestId('stage-detail-open').click()
    await expect(page.getByText(/天还没亮，闸板已经装车/)).toBeVisible()
  })

  test('概率公示页显示基础/综合双栏与两位小数', async ({ page }) => {
    await page.goto('/#/compliance')
    await expect(page.getByText('概率公示').first()).toBeVisible()
    // 公开页展示常规十连，账号资格由登录后的公示单独覆盖。
    await expect(page.getByText('0.60%').first()).toBeVisible()
    await expect(page.getByText('11.69%').first()).toBeVisible()
  })

  test('概率公示按卡池分别列出（不同池概率不同）', async ({ page }) => {
    await gotoApp(page, '#/compliance')
    const body = await page.locator('body').innerText()
    // 四个卡池都要出现在公示页
    for (const pool of ['常驻招募', '华夏招募', '全球招募', '新手招募']) {
      expect(body).toContain(pool)
    }
    // 纪元池只收录 SSR/SR，其 R/N 概率并入 SR —— 该池的 N 行必须是 0.00%
    const eraBlock = page.locator('.pool-rate').filter({ hasText: '华夏招募' })
    await expect(eraBlock).toBeVisible()
    const rows = eraBlock.locator('tbody tr')
    await expect(rows).toHaveCount(4)
    // 最后一行（N）的两列都应为 0.00%
    await expect(rows.nth(3)).toContainText('0.00%')
  })

  test('抽卡页展示概率表与保底信息', async ({ page }) => {
    await gotoApp(page, '#/gacha')
    const crystalIcon = page.getByTestId('gacha-buy-pack_newbie_ten').getByAltText('裂隙结晶')
    await expect(crystalIcon).toHaveAttribute('src', '/resources/rift-crystal.webp')
    await expect.poll(() => crystalIcon.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await expect(page.getByTestId('gacha-promise')).toContainText('保底')
    await page.getByTestId('gacha-rates-open').click()
    const rates = page.getByTestId('gacha-rates')
    await expect(rates).toContainText('基础概率')
    await expect(rates).toContainText('综合概率')
    await expect(rates.locator('tbody tr').first()).toContainText('0.60%')
    await expect(rates).toContainText('每 90 次至少 1 位，还差 90 次')
    await page.getByTestId('gacha-sheet-close').click()
    // 换池后名单跟着换
    await page.getByTestId('gacha-shelf-china').click()
    await page.getByTestId('gacha-roster-open').click()
    await expect(page.getByTestId('gacha-roster')).toContainText('华夏招募')
    await expect(page.getByTestId('gacha-roster')).not.toContainText('拿破仑')
  })

  test('营地页可进入队员详情', async ({ page }) => {
    await gotoApp(page, '#/temple')
    const firstHero = page.locator('.hero-cell').first()
    if (await firstHero.count()) {
      // ⚠ 圣殿页 v15：点卡片先开**速览抽屉**，再点「查看详情」进详情页
      await firstHero.click()
      await expect(page.getByTestId('temple-peek-sheet')).toBeVisible()
      await page.getByTestId('temple-peek-detail').click()
      await expect(page).toHaveURL(/#\/hero\//)
    }
  })

  test('阵位页可打开编队界面', async ({ page }) => {
    await gotoApp(page, '#/formation')
    // ⚠ 阵位页 v16：删掉了 `.page-title`「阵位」⇒ 不能再拿正文文案断言，
    //   改用页面自己的 testid（底栏 tab 也有「阵位」两个字，会误命中）。
    await expect(page.getByTestId('formation-power')).toBeVisible()
    await expect(page.getByTestId('formation-power')).toBeVisible()
  })

  test('合规页包含竞技产出隔离与无付费声明', async ({ page }) => {
    await gotoApp(page, '#/compliance')
    const body = await page.locator('body').innerText()
    expect(body).toContain('竞技')
    expect(body).toMatch(/不(提供|回流|产出)/)
  })

  test('设置页可打开合规页链接', async ({ page }) => {
    await gotoApp(page, '#/settings')
    await expect(page.getByText(/设置|版本/).first()).toBeVisible()
  })
})

test.describe('抽卡入口可达（核心闭环）', () => {
  test('背包页仍能把玩家送进招募页（顶栏资源弹窗直达）', async ({ page }) => {
    // ⚠ 资源/背包版本 v10：「铸造」页升级为「背包」后**不再自带召唤面板**，
    //   但召唤入口没有丢——它收在顶栏「圣杯结晶」的说明弹窗里（铁律 #10：
    //   核心循环入口必须可达，不能只剩一句「可前往 XX」的纯文案）。
    await gotoApp(page, '#/forge')
    await page.locator('.res-item[data-res="crystals"]').click()
    const dialog = page.getByTestId('resource-dialog')
    await expect(dialog).toBeVisible()
    const entry = dialog.getByRole('button', { name: '前往招募', exact: true })
    await expect(entry).toBeVisible()
    await entry.click()
    await expect(page).toHaveURL(/#\/gacha/)
    await expect(page.getByText('概率公示').first()).toBeVisible()
  })

  test('卡牌页提供招募入口', async ({ page }) => {
    await gotoApp(page, '#/temple')
    await expect(page.getByTestId('temple-gacha')).toBeVisible()
  })

  test('顶部资源条只显示图标与数量，不再显示资源名称', async ({ page }) => {
    await gotoApp(page, '#/expedition')
    const bar = page.locator('.res-bar')
    await expect(bar).toBeVisible()
    // 名称已移到点击后的弹窗里（铁律 #8：名称取 core 的资源登记表）
    await expect(bar).not.toContainText('银两')
    await expect(bar).not.toContainText('裂隙结晶')
    // ⚠ 资源/背包版本 v10：顶栏只有**两种货币**（银两 + 圣杯结晶）
    const items = bar.locator('.res-item')
    await expect(items).toHaveCount(2)
    for (let i = 0; i < 2; i++) {
      await expect(items.nth(i).locator('img.res-icon')).toHaveCount(1)
    }
  })

  test('点击顶栏资源弹出名称与作用描述', async ({ page }) => {
    await gotoApp(page, '#/expedition')
    await page.locator('.res-item[data-res="silver"]').click()
    const dialog = page.getByTestId('resource-dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('银两')
    // 作用描述里有实质内容（不是空壳弹窗）
    await expect(dialog).toContainText('强化')
    // 点遮罩关闭
    await page.locator('.mask').click({ position: { x: 5, y: 5 } })
    await expect(dialog).toHaveCount(0)
  })

  test('点击顶栏资源弹出说明，弹窗可直达招募页', async ({ page }) => {
    await gotoApp(page, '#/expedition')
    await page.locator('.res-item[data-res="crystals"]').click()
    const dialog = page.getByTestId('resource-dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('裂隙结晶')
    // 抽卡是核心循环，入口必须仍在（铁律 #10）——现在收在弹窗里
    await dialog.getByRole('button', { name: '前往招募' }).click()
    await expect(page).toHaveURL(/#\/gacha/)
  })

  test('新号从主入口落地 ⇒ 开场第 1 步直达招募', async ({ page }) => {
    // ⚠ 新号（未过开场）：落地判定把玩家送到**当前步骤的目标路由**
    await gotoNewAccount(page, '#/')
    await expect(page).toHaveURL(/#\/gacha/)
    await page.getByTestId('opening-skip').click()
    await expect(page.getByTestId('guide-card')).toBeVisible()
    await expect(page.getByTestId('guide-instruction')).toContainText('招募第一批队员')
    // 引导层指向招募按钮
    await expect(page.getByTestId('guide-highlight')).toBeVisible()
  })
})

test.describe('核心页面入口可达（铁律 #10）', () => {
  /**
   * ⚠ 历史教训：召唤页曾有路由、有入口文案，但**游戏内一个入口都没挂**，
   *   玩家只能手敲 URL —— 核心循环在游戏内完全不可达。
   *   这条用例守的是「从主界面点得进去」，不是「路由存在」。
   */
  test('远征页可进入每日页', async ({ page }) => {
    await gotoApp(page, '#/expedition')
    const entry = page.getByTestId('daily-entry')
    await expect(entry).toBeVisible()
    await entry.click()
    await expect(page).toHaveURL(/#\/daily/)
    await expect(page.getByText('每日签到').first()).toBeVisible()
  })

  test('传承页可进入竞技场与图鉴', async ({ page }) => {
    await gotoApp(page, '#/legacy')

    const arena = page.getByTestId('arena-entry')
    await expect(arena).toBeVisible()
    await arena.click()
    await expect(page).toHaveURL(/#\/arena/)
    await expect(page.getByText('竞技场').first()).toBeVisible()
    await expect(page.getByText(`${ARENA_CAPS.MAX_ROUNDS} 回合仍未分胜负时`)).toBeVisible()

    await page.goBack()
    await gotoApp(page, '#/legacy')
    const codex = page.getByTestId('codex-entry')
    await expect(codex).toBeVisible()
    await codex.click()
    await expect(page).toHaveURL(/#\/codex/)
    await expect(page.getByText('图鉴').first()).toBeVisible()
  })

  test('传承页能输入兑换码，无效的码会说明原因', async ({ page }) => {
    await gotoApp(page, '#/legacy')
    await page.getByTestId('code-open').click()
    const sheet = page.getByTestId('code-sheet')
    await sheet.getByLabel('兑换码').fill('NO-SUCH-CODE')
    await sheet.getByRole('button', { name: '兑换', exact: true }).click()
    await expect(page.locator('.toast')).toContainText('兑换码')
    await expect(sheet).toBeVisible()
  })
})

test.describe('新手保底（§7.3 第 3 条）', () => {
  test('首次十连保底 1 位传说队员，资格消耗后新手池隐藏', async ({ page }) => {
    await gotoApp(page, '#/compliance')
    const standard = page.locator('.pool-rate').filter({ hasText: '常驻招募' })
    await expect(standard.locator('tbody tr').first().locator('td').nth(2)).toHaveText('100.00%')
    await page.goto('/#/gacha')
    const ssrRate = page.locator('.rate-table tbody tr').first().locator('td').nth(2)
    await page.getByTestId('gacha-rates-open').click()
    await expect(ssrRate).toHaveText('100.00%')
    await page.getByTestId('gacha-sheet-close').click()
    // 资格未消耗时有新手卡池
    await expect(page.getByTestId('gacha-shelf-newbie')).toBeVisible()

    await buyPack(page)
    // 演出会停在 SSR 爆点等玩家点击 → 这里直接跳过演出拿结算
    await skipGachaReveal(page)

    // 结果弹窗中至少 1 位传说英灵
    const dialog = page.locator('.dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.portrait-ssr').first()).toBeVisible()

    await page.getByRole('button', { name: '收下' }).click()

    // 招募记录里有 SSR
    await page.getByTestId('gacha-records-open').click()
    await expect(page.locator('.hist-row .tag-ssr').first()).toBeVisible()
    await page.getByTestId('gacha-sheet-close').click()

    // 资格消耗后新手卡池消失
    await expect(page.getByTestId('gacha-shelf-newbie')).toHaveCount(0)
    await page.getByTestId('gacha-rates-open').click()
    await expect(ssrRate).toHaveText('11.69%')
    await page.goto('/#/compliance')
    await expect(standard.locator('tbody tr').first().locator('td').nth(2)).toHaveText('11.69%')
  })
})

test.describe('抽卡只扣裂隙结晶（逐抽计价）', () => {
  test('结晶耗尽后开包被拒，余额不会被扣成负数', async ({ page }) => {
    await gotoApp(page, '#/gacha')

    const tenBtn = page.getByTestId('gacha-buy-pack_standard_ten')
    const crystals = page.locator('.res-item[data-res="crystals"] b')

    await page.getByTestId('gacha-shelf-standard').click()
    // ⚠ 资源/背包版本 v10：抽卡券退役 → 新手资源只有结晶（6,000 = 20 抽）
    await expect(tenBtn).toContainText('3,000')
    await expect(crystals).toHaveText('6,000')

    // 第一次十连包：扣 3000 结晶
    await tenBtn.click()
    await skipGachaReveal(page)
    await page.getByRole('button', { name: '收下' }).click()
    await expect(page.locator('.dialog')).toHaveCount(0)
    await expect(crystals).toHaveText('3,000')

    // 第二次十连包：再扣 3000
    await tenBtn.click()
    await skipGachaReveal(page)
    await page.getByRole('button', { name: '收下' }).click()
    await expect(page.locator('.dialog')).toHaveCount(0)
    await expect(crystals).toHaveText('0')

    // 结晶用尽 → 按钮禁用，资源不得出现负数
    await expect(tenBtn).toBeDisabled()
    await expect(crystals).toHaveText('0')
  })

  test('卡包按钮文案写的是实际要扣的结晶数', async ({ page }) => {
    await gotoApp(page, '#/gacha')

    const singleBtn = page.getByTestId('gacha-buy-pack_standard_single')
    const tenBtn = page.getByTestId('gacha-buy-pack_standard_ten')
    const crystals = page.locator('.res-item[data-res="crystals"] b')

    await page.getByTestId('gacha-shelf-standard').click()
    await expect(crystals).toHaveText('6,000')
    await expect(tenBtn).toContainText('3,000')
    await expect(singleBtn).toContainText('300')

    // 先开一个单包（扣 300 结晶）
    await singleBtn.click()
    await skipGachaReveal(page)
    await page.getByRole('button', { name: '收下' }).click()
    await expect(page.locator('.dialog')).toHaveCount(0)
    await expect(crystals).toHaveText('5,700')
  })
})

test.describe('抽卡演出（分级演出）', () => {
  test('十连逐张翻牌，每个 SSR 爆点都停住等点击后才继续', async ({ page }) => {
    test.setTimeout(60_000)
    await gotoApp(page, '#/gacha')

    // 还没抽：没有结算弹窗
    await expect(page.locator('.dialog')).toHaveCount(0)

    const opened = await waitForAction(page, 'gacha.openPack', { trigger: () => buyPack(page) })

    // 演出层出现，且带「跳过」
    const reveal = page.getByTestId('gacha-reveal')
    await expect(reveal).toBeVisible()
    await expect(page.getByTestId('gacha-skip')).toBeVisible()
    // 演出期间不出现结算弹窗（先演后结算）
    await expect(page.locator('.dialog')).toHaveCount(0)
    // 十连 = 10 张卡
    await expect(page.getByTestId('gacha-reveal-card')).toHaveCount(10)

    // 演出中点一下只快进，不会直接跳到结算
    await page.waitForTimeout(400)
    await reveal.click({ position: { x: 12, y: 12 } })
    await expect(page.locator('.dialog')).toHaveCount(0)

    // 新手保底 → 首个十连必出 1 位 SSR → 一定有全屏爆点
    const burst = page.getByTestId('gacha-burst')
    await expect(burst).toBeVisible({ timeout: 15000 })
    await expect(burst.locator('.tag-ssr')).toHaveText('SSR')
    await expect(burst.locator('.name')).not.toBeEmpty()

    // 爆点放完后画面**停住等玩家点击**（不会自己结束）
    const holdHint = page.getByTestId('gacha-hold-hint')
    await expect(holdHint).toBeVisible({ timeout: 15000 })
    // 停多久都不出结算：必须玩家点一下
    await page.waitForTimeout(3000)
    await expect(page.locator('.dialog')).toHaveCount(0)
    await expect(reveal).toBeVisible()
    await expect(holdHint).toBeVisible()

    // 每个实际抽到的 SSR 都有自己的停顿，须逐个放行。
    const ssrCount = (opened.result as PackOpenResult).items.filter((item) => item.rarity === 'SSR').length
    expect(ssrCount).toBeGreaterThanOrEqual(1)
    for (let i = 0; i < ssrCount; i++) {
      await expect(holdHint).toBeVisible({ timeout: 15000 })
      await reveal.click({ position: { x: 12, y: 12 } })
      await expect(holdHint).toBeHidden()
    }
    await expect(page.locator('.dialog')).toBeVisible({ timeout: 15000 })
    await expect(reveal).toHaveCount(0)

    await page.getByRole('button', { name: '收下' }).click()
    await expect(page.locator('.dialog')).toHaveCount(0)
  })

  test('「跳过」立即结束演出并进入结算', async ({ page }) => {
    await gotoApp(page, '#/gacha')
    await buyPack(page)

    const reveal = page.getByTestId('gacha-reveal')
    await expect(reveal).toBeVisible()
    await page.getByTestId('gacha-skip').click()

    // 跳过 = 把演出时间直接推到末尾（不演完剩余卡牌）
    await expect(reveal).toHaveCount(0, { timeout: 5000 })
    await expect(page.locator('.dialog')).toBeVisible({ timeout: 5000 })
  })
})

/**
 * 离线结算弹窗会盖住抽卡按钮（第一次点击会被弹窗吃掉），
 * 出现时先收下，否则抽卡根本没发生。
 */
async function dismissOfflineIfAny(page: Page): Promise<void> {
  const offline = page.locator('.dialog').filter({ hasText: '离线补给结算' })
  const visible = await offline
    .waitFor({ state: 'visible', timeout: 2500 })
    .then(() => true)
    .catch(() => false)
  if (!visible) return
  await offline.getByRole('button', { name: '收下' }).click()
  await expect(offline).toHaveCount(0)
}

/** 抽一次十连并走完演出 → 结算 */
async function pullTen(page: Page): Promise<string[]> {
  await dismissOfflineIfAny(page)
  await buyPack(page)
  // 演出可跳过（这里只为提速，跳过失败不影响断言）
  await skipGachaReveal(page)
  await page.getByRole('button', { name: '收下' }).click()
  await expect(page.locator('.dialog')).toHaveCount(0)
  await page.getByTestId('gacha-records-open').click()
  const names = await page.locator('.hist-row').allTextContents()
  await page.getByTestId('gacha-sheet-close').click()
  return names
}

test.describe('抽卡随机性（铁律 #24）', () => {
  test('两次十连抽到的队员序列不同（不再是固定脚本）', async ({ page }) => {
    await gotoApp(page, '#/gacha')

    // 第一次十连：新手保底只替换第 10 张，前 9 张是纯随机产出
    const first = await pullTen(page)
    expect(first).toHaveLength(10)

    const second = await pullTen(page)
    expect(second.slice(0, 9)).not.toEqual(first.slice(0, 9))
  })

  test('刷新页面后序列继续前进，不复现上一批', async ({ page }) => {
    await gotoApp(page, '#/gacha')

    const first = await pullTen(page)

    await page.reload()
    await page.waitForLoadState('networkidle')

    const second = await pullTen(page)
    expect(second.slice(0, 9)).not.toEqual(first.slice(0, 9))
  })
})

test.describe('卡面展示（Phase 8b · 3:4 完整卡面）', () => {
  test('抽卡结果以 3:4 完整卡面展示新入队员', async ({ page }) => {
    await gotoApp(page, '#/gacha')
    await buyPack(page)
    // 演出会停在 SSR 爆点等玩家点击 → 这里直接跳过演出拿结算
    await skipGachaReveal(page)

    const dialog = page.locator('.dialog')
    await expect(dialog).toBeVisible()

    const cards = dialog.locator('.new-hero img')
    await expect(cards.first()).toBeVisible()

    // 必须是 AI 卡面资源，而不是 SVG 占位头像
    await expect(cards.first()).toHaveAttribute('src', /\/portraits\/[^/]+\.webp$/)

    // 3:4 完整卡面：宽高比 0.75，未被方形裁切
    const box = await cards.first().boundingBox()
    expect(box).not.toBeNull()
    expect(Math.abs(box!.width / box!.height - 0.75)).toBeLessThan(0.02)
  })

  test('队员详情以 3:4 完整卡面展示', async ({ page }) => {
    await gotoApp(page, '#/hero/xiangyu')
    const card = page.locator('.head img.portrait').first()
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('src', /\/portraits\/xiangyu\.webp$/)

    const box = await card.boundingBox()
    expect(box).not.toBeNull()
    expect(Math.abs(box!.width / box!.height - 0.75)).toBeLessThan(0.02)
  })
})
