import { test, expect, type Page } from '@playwright/test'
import { dismissOfflineReport, importFixture } from './helpers'
import { applyTempleFixture } from '../../tools/capture/temple-fixture.ts'

/**
 * **圣殿页「主操作在首屏」**（AGENTS.md 铁律 #70）。
 *
 * ## 这条用例守什么
 *
 * 圣殿是**列表型**页面（英灵随拥有量线性变长），口径同铁律 #69：
 * 列表可以滚，但**主操作必须在首屏**。
 *
 * 旧版圣殿页是「收藏概览 / 每日 / 筛选」三块面板纵向堆叠在英灵网格上方
 * ⇒ 页面叫「圣殿」，**首屏却看不到英灵**。
 *
 * 另外三条是本轮顺手修掉的缺陷：
 * - 「已收藏」旁的稀有度数字写的是**名册规模**（SSR 12）而不是**已拥有数**（数据说谎）；
 * - 从英灵详情页返回，列表滚回顶部；
 * - 搜索只认中文名，`pinyin`（无调 id）搜不了。
 *
 * ## 首屏判定口径
 *
 * 视口 360×640 − 顶栏 48 − 底栏 58 = **内容区 534px**；
 * 底栏是 `.body` 的 flex 兄弟节点（**不叠内容**）⇒ 首屏底边 = **582px**。
 * 断言「在首屏内」= `boundingBox().y + height ≤ 582`。
 */
test.use({ viewport: { width: 360, height: 640 } })

test.setTimeout(120_000)

/** 首屏内容区的底边（视口高 − 底栏高） */
const FIRST_SCREEN_BOTTOM = 640 - 58

/** 导入前置存档（24 位英灵，稀有度 6/6/6/6，等级刻意错开） */
async function importTempleFixture(page: Page, prefix: string): Promise<void> {
  await importFixture(page, prefix, (save) => applyTempleFixture(save))
}

/** 元素底边是否落在首屏内 */
async function inFirstScreen(page: Page, testId: string): Promise<boolean> {
  const box = await page.getByTestId(testId).boundingBox()
  if (!box) return false
  return box.y + box.height <= FIRST_SCREEN_BOTTOM
}

/** 有多少个匹配的元素完整落在首屏内 */
async function countInFirstScreen(page: Page, selector: string): Promise<number> {
  const locators = await page.locator(selector).all()
  let n = 0
  for (const locator of locators) {
    const box = await locator.boundingBox()
    if (box && box.y + box.height <= FIRST_SCREEN_BOTTOM) n += 1
  }
  return n
}

/** 进圣殿页并等列表渲染出来 */
async function gotoTemple(page: Page): Promise<void> {
  await page.goto('/#/temple')
  await expect(page.getByTestId('temple-owned-count')).toBeVisible()
  await dismissOfflineReport(page)
  await expect(page.locator('.hero-cell').first()).toBeVisible()
}

test.describe('营地页：首屏可达 + 速览抽屉', () => {
  test('首屏：概览行 / 筛选行 / 队员网格都在，主操作都在首屏内', async ({ page }) => {
    await importTempleFixture(page, 'tmpfirst')
    await gotoTemple(page)

    // 主操作：召唤入口（核心循环，铁律 #10）+ 每日入口 + 筛选按钮
    const gacha = page.getByRole('button', { name: '前往招募', exact: true })
    await expect(gacha).toBeVisible()
    const gachaBox = await gacha.boundingBox()
    expect(gachaBox!.y + gachaBox!.height, '「前往招募」落在首屏之外').toBeLessThanOrEqual(
      FIRST_SCREEN_BOTTOM,
    )
    expect(await inFirstScreen(page, 'daily-entry'), '「每日」入口落在首屏之外').toBe(true)
    expect(await inFirstScreen(page, 'temple-filter-open'), '「筛选」按钮落在首屏之外').toBe(true)

    // 首屏至少 6 位英灵完整可见（列表可滚，但首屏必须看得到东西）
    expect(await countInFirstScreen(page, '.hero-cell')).toBeGreaterThanOrEqual(6)
  })

  test('收藏分布写的是**已拥有**数，不是名册规模（数据不许说谎）', async ({ page }) => {
    await importTempleFixture(page, 'tmpdist')
    await gotoTemple(page)

    const dist = page.getByTestId('temple-distribution')
    await expect(dist).toBeVisible()
    // 前置存档：SSR / SR / R / N 各 6 位
    await expect(dist).toContainText('SSR 6')
    await expect(dist).toContainText('SR 6')
    // ⚠ 名册规模是 SSR 12 / SR 24 / R 24 / N 12 ⇒ 出现即说明写错了口径
    await expect(dist).not.toContainText('SSR 12')
    await expect(dist).not.toContainText('SR 24')
    // 上阵人数也要写出来
    await expect(dist).toContainText('上阵 6/6')
  })

  test('点队员 → 速览抽屉（**不跳页**），「查看详情」才进详情页', async ({ page }) => {
    await importTempleFixture(page, 'tmppeek')
    await gotoTemple(page)

    const before = page.url()
    await page.locator('.hero-cell').first().click()

    const sheet = page.getByTestId('temple-peek-sheet')
    await expect(sheet).toBeVisible()
    expect(page.url(), '速览抽屉不该跳页（横向比较要留在列表里）').toBe(before)

    // 速览内容：立绘 / 星级 / 四维 / 战力
    await expect(sheet.locator('img.peek-portrait')).toBeVisible()
    await expect(sheet.locator('[data-stat="atk"]')).toBeVisible()
    await expect(page.getByTestId('temple-peek-power')).toBeVisible()

    // 「查看详情」在抽屉的可视区内（固定底栏 ⇒ 不会被内容顶出去）
    const sheetBox = await sheet.boundingBox()
    const detailBox = await page.getByTestId('temple-peek-detail').boundingBox()
    expect(detailBox!.y + detailBox!.height).toBeLessThanOrEqual(sheetBox!.y + sheetBox!.height)

    await page.getByTestId('temple-peek-detail').click()
    await expect(page).toHaveURL(/#\/hero\//)
  })

  test('速览抽屉与详情页的六维 / 战力**逐位一致**（同一份口径）', async ({ page }) => {
    await importTempleFixture(page, 'tmpsame')
    await gotoTemple(page)

    await page.locator('.hero-cell').first().click()
    await expect(page.getByTestId('temple-peek-sheet')).toBeVisible()
    const peekAtk = (await page.locator('[data-stat="atk"] b').first().innerText()).trim()
    const peekCrit = (await page.locator('[data-stat="crit"] b').first().innerText()).trim()
    const peekCdmg = (await page.locator('[data-stat="cdmg"] b').first().innerText()).trim()
    const peekPower = (await page.getByTestId('temple-peek-power').innerText()).trim()

    await page.getByTestId('temple-peek-detail').click()
    await expect(page).toHaveURL(/#\/hero\//)
    await expect(page.locator('[data-stat="atk"]')).toBeVisible()

    const detailAtk = (await page.locator('[data-stat="atk"] b').first().innerText()).trim()
    expect(detailAtk, '速览与详情页的攻击对不上 ⇒ 两处各算了一套').toBe(peekAtk)

    // ⚠ 暴击 / 暴伤也必须一致（2026-12-01 起卡面是**六维**）
    const detailCrit = (await page.locator('[data-stat="crit"] b').first().innerText()).trim()
    const detailCdmg = (await page.locator('[data-stat="cdmg"] b').first().innerText()).trim()
    expect(detailCrit, '速览与详情页的暴击对不上').toBe(peekCrit)
    expect(detailCdmg, '速览与详情页的暴伤对不上').toBe(peekCdmg)

    // 战力也要一致（详情页的战力在属性块的最后一行）
    const detailPower = (await page.locator('.stat-row').last().innerText()).trim()
    expect(detailPower).toContain(peekPower)
  })

  test('筛选抽屉：定位筛选写进 URL，「清除全部」能还原', async ({ page }) => {
    await importTempleFixture(page, 'tmpfilter')
    await gotoTemple(page)

    await page.getByTestId('temple-filter-open').click()
    await expect(page.getByTestId('temple-filter-sheet')).toBeVisible()

    await page.getByTestId('temple-filter-role-猛将').click()
    await page.getByTestId('temple-filter-apply').click()

    // 条件写进 URL（返回时条件还在 ⇒ 组件重建也不丢）
    await expect(page).toHaveURL(/role=/)

    // 网格里全是猛将
    const lines = await page.locator('.hero-cell .hero-line').allInnerTexts()
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) expect(line).toContain('猛将')

    // 再开抽屉 → 清除全部 → 恢复全量
    await page.getByTestId('temple-filter-open').click()
    await expect(page.getByTestId('temple-filter-sheet')).toBeVisible()
    await page.getByTestId('temple-filter-clear').click()
    await page.getByTestId('temple-filter-apply').click()
    await expect(page.locator('.hero-cell')).toHaveCount(24)
  })

  test('搜索命中中文名与拼音（id 就是无调拼音）', async ({ page }) => {
    await importTempleFixture(page, 'tmpsearch')
    await gotoTemple(page)

    await page.getByTestId('temple-search').fill('xiangyu')
    await expect(page.locator('.hero-cell')).toHaveCount(1)
    await expect(page.locator('.hero-cell').first()).toContainText('项羽')

    await page.getByTestId('temple-search').fill('孙武')
    await expect(page.locator('.hero-cell')).toHaveCount(1)
    await expect(page.locator('.hero-cell').first()).toContainText('孙武')
  })

  test('排序：默认首位是稀有度最高的，等级排序首位是等级最高的', async ({ page }) => {
    await importTempleFixture(page, 'tmpsort')
    await gotoTemple(page)

    // 默认排序（稀有度↓ → 等级↓）：SSR 里等级最高的是项羽
    await expect(page.locator('.hero-cell').first()).toContainText('项羽')

    await page.getByTestId('temple-filter-open').click()
    await page.getByTestId('temple-filter-sort-level').click()
    await page.getByTestId('temple-filter-apply').click()

    // 等级排序：全场最高等级是特斯拉（Lv60，只有 SR）
    await expect(page.locator('.hero-cell').first()).toContainText('特斯拉')
  })

  test('从详情页返回，列表回到原来的位置（不跳回顶部）', async ({ page }) => {
    await importTempleFixture(page, 'tmpscroll')
    await gotoTemple(page)

    // 往下滚一段
    await page.evaluate(() => {
      const el = document.querySelector('.body') as HTMLElement | null
      if (el) el.scrollTop = 500
    })
    await page.waitForTimeout(200)
    const before = await page.evaluate(
      () => (document.querySelector('.body') as HTMLElement | null)?.scrollTop ?? 0,
    )
    expect(before, '前置滚动没有生效').toBeGreaterThan(100)

    // 点一张**当前可见**的卡片（不滚动 ⇒ 位置不被点按动作改掉）
    const index = await page.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('.hero-cell'))
      const body = document.querySelector('.body') as HTMLElement | null
      if (!body) return -1
      const rect = body.getBoundingClientRect()
      const hit = cells.find((el) => {
        const r = el.getBoundingClientRect()
        return r.top >= rect.top && r.bottom <= rect.bottom
      })
      return cells.indexOf(hit as Element)
    })
    expect(index, '首屏里没有可见的队员卡片').toBeGreaterThanOrEqual(0)

    await page.locator('.hero-cell').nth(index).click()
    await expect(page.getByTestId('temple-peek-sheet')).toBeVisible()
    await page.getByTestId('temple-peek-detail').click()
    await expect(page).toHaveURL(/#\/hero\//)

    // ⚠ 模拟「位置丢了」：把内容区滚回顶部（浏览器的滚动恢复管不到 `.body`）
    await page.evaluate(() => {
      const el = document.querySelector('.body') as HTMLElement | null
      if (el) el.scrollTop = 0
    })

    await page.goBack()
    await expect(page.getByTestId('temple-owned-count')).toBeVisible()
    await expect(page.locator('.hero-cell').first()).toBeVisible()

    const after = await page.evaluate(
      () => (document.querySelector('.body') as HTMLElement | null)?.scrollTop ?? 0,
    )
    expect(Math.abs(after - before), '返回后列表没有回到原来的位置').toBeLessThanOrEqual(40)
  })
})
