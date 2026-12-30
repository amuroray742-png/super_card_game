import { test, expect, type Page } from '@playwright/test'
import { dungeonStageId } from '../../src/core/config/dungeons.ts'
import { EXP_BOOK } from '../../src/core/config/economy.ts'
import { ITEM_BY_ELEMENT, ITEM_DEFS, ITEM_IDS } from '../../src/core/config/items.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { buildBackpackFixture } from '../../tools/capture/relic-fixture.ts'
import { cachedSaveOf, dismissOfflineReport, importFixture, waitForAction } from './helpers'

test.use({ viewport: { width: 360, height: 640 } })

/** 360×640 去掉底栏后的底边 */
const FIRST_SCREEN = 640 - 58
const HERO = 'xiangyu'

const full = (page: Page, prefix: string) =>
  importFixture(page, prefix, (save) => void Object.assign(save, buildBackpackFixture()))
/** hash 里的中文可能被编码 */
const url = (page: Page) => decodeURIComponent(page.url())

test('三个标签能切换，旧链接落到材料', async ({ page }) => {
  await full(page, 'bagtabs')
  await page.goto('/#/forge')
  await expect(page.getByTestId('relic-open').first()).toBeVisible()
  await dismissOfflineReport(page)
  await expect(page.getByTestId('backpack-tab-relics')).toHaveAttribute('aria-pressed', 'true')

  await page.getByTestId('backpack-tab-items').click()
  await expect.poll(() => url(page)).toContain('tab=items')
  for (const id of ITEM_IDS) await expect(page.getByTestId(`backpack-item-${id}`)).toBeInViewport({ ratio: 1 })

  await page.getByTestId('backpack-tab-shards').click()
  await expect(page.locator('[data-testid^="backpack-shard-"]').first()).toBeInViewport({ ratio: 1 })

  for (const old of ['skillMat', 'relicStone', 'expBook']) {
    await page.goto(`/#/forge?tab=${old}`)
    await expect(page.getByTestId('backpack-tab-items')).toHaveAttribute('aria-pressed', 'true')
  }
})

test('遗物页首屏能看到遗物、套装入口和获取按钮，详情在抽屉里操作', async ({ page }) => {
  await full(page, 'bagrelic')
  await page.goto('/#/forge')
  await expect(page.getByTestId('relic-open').first()).toBeVisible()
  await dismissOfflineReport(page)
  for (const id of ['relic-atlas-open', 'relic-go-dungeon']) {
    const box = (await page.getByTestId(id).boundingBox())!
    expect(box.y + box.height, `${id} 在首屏外`).toBeLessThanOrEqual(FIRST_SCREEN)
  }
  const cells = await page.getByTestId('relic-open').all()
  const boxes = await Promise.all(cells.map((cell) => cell.boundingBox()))
  const footer = (await page.getByTestId('relic-go-dungeon').boundingBox())!
  expect(boxes.filter((b) => b && b.y + b.height <= footer.y).length).toBeGreaterThanOrEqual(12)

  await page.getByTestId('relic-open').first().click()
  await expect(page.getByTestId('relic-upgrade')).toBeInViewport({ ratio: 1 })
  await page.getByTestId('relic-detail-close').click()
  await expect(page.getByTestId('relic-detail-sheet')).toHaveCount(0)

  await page.getByTestId('relic-filter-open').click()
  await page.getByTestId('relic-filter-rarity-SSR').click()
  await page.getByTestId('relic-filter-apply').click()
  await expect(page.locator('.relic-cell:not([data-rarity="SSR"])')).toHaveCount(0)
  await expect(page.locator('.relic-cell').first()).toBeVisible()
})

test('套装、保底和今日额度在套装页', async ({ page }) => {
  await full(page, 'bagsets')
  await page.goto('/#/forge')
  await expect(page.getByTestId('relic-open').first()).toBeVisible()
  await dismissOfflineReport(page)
  await page.getByTestId('relic-atlas-open').click()
  await expect(page).toHaveURL(/\/forge\/sets/)
  await expect(page.getByTestId('relic-daily-quota')).toContainText('件')
  await expect(page.getByTestId('relic-set-row-set_zhanshen')).toContainText('/ 5')
  await expect(page.locator('[data-testid^="relic-pity-row-"]').first()).toBeVisible()
  await page.locator('.top-back').click()
  await expect(page.getByTestId('relic-atlas-open')).toBeVisible()
})

test('仓库空着时只有一个获取按钮', async ({ page }) => {
  await importFixture(page, 'bagempty', () => {})
  await page.goto('/#/forge')
  await expect(page.getByText('还没有遗物')).toBeVisible()
  await expect(page.locator('.relic-bag button')).toHaveCount(1)
  await page.getByRole('button', { name: '获取遗物' }).click()
  await expect(page).toHaveURL(/dungeon\?kind=relic/)
})

test('点开材料能看到用途和来源，并直达对应副本', async ({ page }) => {
  await full(page, 'baggo')
  for (const [id, query, stage] of [
    [ITEM_BY_ELEMENT.火, 'kind=skill&element=火', dungeonStageId('skillFire', 'easy')],
    ['relicStoneTier1', 'kind=enhance&tier=relicStoneTier1', dungeonStageId('enhanceTier1', 'easy')],
  ] as const) {
    await page.goto('/#/forge?tab=items')
    await page.getByTestId(`backpack-item-${id}`).click()
    const sheet = page.getByTestId('backpack-item-info')
    await expect(sheet).toContainText(ITEM_DEFS[id].name)
    await expect(sheet).toContainText(ITEM_DEFS[id].source)
    await expect(page.getByTestId('backpack-item-use')).toHaveCount(0)
    await page.getByTestId('backpack-item-go').click()
    await expect.poll(() => url(page)).toContain(`/#/dungeon?${query}`)
    await expect(page.getByTestId(`dungeon-stage-${stage}`)).toBeVisible()
  }
})

test('使用训练手册会跳到所选队员的训练区，确认后扣书升级', async ({ page }) => {
  const { accountId } = await importFixture(page, 'bagtrain', (save) => {
    save.heroes[HERO] = createHeroState(HERO, Date.now())
    save.items[EXP_BOOK.small.id] = 0
    save.items[EXP_BOOK.large.id] = 5
  })
  await page.goto('/#/forge?tab=items')
  // 没有的手册只能去获取
  await page.getByTestId(`backpack-item-${EXP_BOOK.small.id}`).click()
  await expect(page.getByTestId('backpack-item-go')).toBeVisible()
  await expect(page.getByTestId('backpack-item-use')).toHaveCount(0)
  await page.mouse.click(180, 80)
  await expect(page.getByTestId('backpack-item-info')).toHaveCount(0)

  await page.getByTestId(`backpack-item-${EXP_BOOK.large.id}`).click()
  await page.getByTestId('backpack-item-use').click()
  await page.getByTestId(`backpack-pick-hero-${HERO}`).click()
  await expect.poll(() => url(page)).toContain(`/#/hero/${HERO}?train=${EXP_BOOK.large.id}`)

  const feed = page.getByTestId('feed-books')
  await expect(feed).toBeInViewport({ ratio: 1 })
  await expect(feed).toContainText(ITEM_DEFS[EXP_BOOK.large.id].name)
  await page.getByTestId('feed-count').fill('2')
  await expect(page.getByTestId('feed-preview')).toBeVisible()
  await waitForAction(page, 'hero.feedBooks', { trigger: () => feed.click() })
  await expect
    .poll(async () => {
      const save = await cachedSaveOf(page, accountId)
      return [save?.items?.[EXP_BOOK.large.id], (save?.heroes?.[HERO]?.level ?? 0) > 1]
    })
    .toEqual([3, true])
})

test('能升星的碎片排在最前，点开直达升星按钮', async ({ page }) => {
  await importFixture(page, 'bagshard', (save) => {
    for (const id of [HERO, 'tesla']) save.heroes[id] = createHeroState(id, Date.now())
    save.player.shards = { tesla: 3, [HERO]: 20 }
  })
  await page.goto('/#/forge?tab=shards')
  const first = page.locator('[data-testid^="backpack-shard-"]').first()
  await expect(first).toHaveAttribute('data-testid', `backpack-shard-${HERO}`)
  await expect(first).toContainText('可升星')
  await first.click()
  await expect(page.getByTestId('backpack-shard-info')).toContainText('升到 2 星需要 20 片')
  await page.getByTestId('backpack-shard-hero').click()
  await expect.poll(() => url(page)).toContain(`/#/hero/${HERO}`)
  await expect(page.getByTestId('upgrade-star')).toBeInViewport({ ratio: 1 })
})
