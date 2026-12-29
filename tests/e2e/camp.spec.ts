import { expect, test, type Page } from '@playwright/test'
import { CAMP_ORDER_INDEX } from '../../src/core/config/camp.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import type { SaveData } from '../../src/core/model/types.ts'
import { rebaseCamp } from '../../src/core/systems/camp.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { expectGuideNotCovering, importFixture, markModulesDone, postAction } from './helpers'

/** 聚落：真实后端上的整条循环，以及 360×640 不滚动就能收取和交付 */
test.use({ viewport: { width: 360, height: 640 } })
test.setTimeout(90_000)
const FIRST_SCREEN_BOTTOM = 640 - 58

const heroes = (save: SaveData, stage = 31) => {
  save.campaign.clearedStage = stage
  save.player.silver = 5_000_000
  for (const h of HEROES.slice(0, 24)) save.heroes[h.id] = createHeroState(h.id, 0)
}
/** 已开放的聚落，物资充足。委托由导入时重新生成 */
const opened = (save: SaveData) => {
  heroes(save)
  save.camp.openedAt = 1
  rebaseCamp(save.camp, Date.now(), 1)
  save.camp.goods = { campGrain: 600, campWood: 500, campRation: 60, campHotMeal: 40 }
}
const serverSave = async (page: Page, token: string) => {
  const res = await page.request.get('http://127.0.0.1:8790/api/save', { headers: { authorization: `Bearer ${token}` } })
  return JSON.parse((await res.json()).payload) as SaveData
}

test('未通关第 1 章：底栏没有营地，直接访问回到卡牌页', async ({ page }) => {
  await importFixture(page, 'camplock', (s) => heroes(s, 30))
  await page.goto('/#/camp')
  await expect(page).toHaveURL(/#\/temple/)
  await expect(page.getByTestId('temple-owned-count')).toBeVisible()
  await expect(page.getByTestId('tab-temple')).toHaveClass(/on/)
  await expect(page.getByTestId('tab-camp')).toHaveCount(0)
})

test('底栏直达：任何页面点一下「卡牌」就是全部队员，营地单独一个入口', async ({ page }) => {
  await importFixture(page, 'cardstab', opened)
  await page.goto('/#/formation')
  await expect(page.getByTestId('formation-power')).toBeVisible()
  await page.getByTestId('tab-temple').click()
  await expect(page).toHaveURL(/#\/temple/)
  await expect(page.getByTestId('temple-owned-count')).toContainText('24')
  await page.getByTestId('tab-camp').click()
  await expect(page).toHaveURL(/#\/camp/)
  await expect(page.getByTestId('camp-scene')).toBeVisible()
  await expect(page.getByTestId('tab-camp')).toHaveClass(/on/)
  await expect(page.getByTestId('tab-temple')).not.toHaveClass(/on/)
  // 六个入口在 360 宽上都完整可点
  const tabs = page.locator('nav.tabs .tab')
  await expect(tabs).toHaveCount(6)
  for (const tab of await tabs.all()) {
    const box = (await tab.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(56)
    expect(box.x + box.width).toBeLessThanOrEqual(360.5)
    expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('首次进入：红点、开场白、开放，再经教学交付第一份委托', async ({ page }) => {
  const { token } = await importFixture(page, 'campopen', (s) => {
    heroes(s)
    markModulesDone(s, Object.keys(s.tutorial.modules).filter((id) => id !== 'camp'))
  }, { tutorialDone: false })
  await expect(page.getByTestId('camp-dot')).toBeVisible()
  await page.getByTestId('tab-camp').click()
  await expect(page).toHaveURL(/#\/camp/)
  await expect(page.getByTestId('camp-opening')).toContainText('姜满')
  await page.getByTestId('camp-open').click()
  await expect(page.getByTestId('camp-opening')).toHaveCount(0)

  await expect(page.getByTestId('guide-card')).toBeVisible()
  await expectGuideNotCovering(page, 'camp-orders-open')
  await page.getByTestId('camp-orders-open').click()
  await page.getByTestId('camp-deliver-one').first().click()
  await expect(page.getByText('裂隙结晶 ×35')).toBeVisible()
  await expect(page.getByTestId('guide-card')).toHaveCount(0)
  const save = await serverSave(page, token)
  expect(save.camp.delivered).toBe(1)
  expect(save.tutorial.modules.camp?.done).toBe(true)
})

test('整屏不滚动，建筑、收取、交付都在首屏内', async ({ page }) => {
  await importFixture(page, 'campscreen', opened)
  await page.goto('/#/camp')
  await expect(page.getByTestId('camp-deliver')).toBeVisible()
  const overflow = await page.locator('.body').evaluate((el) => el.scrollHeight - el.clientHeight)
  expect(overflow).toBeLessThanOrEqual(0)
  for (const id of ['camp-building-farm', 'camp-building-woodlot', 'camp-building-kitchen', 'camp-orders-open', 'camp-collect', 'camp-deliver']) {
    const box = (await page.getByTestId(id).boundingBox())!
    expect(box.y + box.height, id).toBeLessThanOrEqual(FIRST_SCREEN_BOTTOM)
    expect(box.x, id).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, id).toBeLessThanOrEqual(360)
  }
  for (const img of await page.getByTestId('camp-scene').locator('img').all()) {
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0)
  }
  // 名牌不被裁掉，也不互相压住
  const plates = await Promise.all((await page.locator('.scene .plate').all()).map(async (p) => (await p.boundingBox())!))
  expect(plates).toHaveLength(4)
  const scene = (await page.getByTestId('camp-scene').boundingBox())!
  plates.forEach((a, n) => {
    expect(a.y + a.height).toBeLessThanOrEqual(scene.y + scene.height)
    for (const b of plates.slice(n + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true)
    }
  })
})

test('一键交付、加工、派驻、升级、更换，结果都落到服务端', async ({ page }) => {
  const { token } = await importFixture(page, 'camploop', opened)
  await page.goto('/#/camp')
  const crystals = (await serverSave(page, token)).player.crystals
  await page.getByTestId('camp-orders-open').click()
  await page.getByTestId('camp-swap').first().click()
  await expect(page.getByText('今天还能更换 1 份')).toBeVisible()
  await page.getByTestId('camp-orders-close').click()
  await page.getByTestId('camp-deliver').click()
  await expect(page.getByTestId('camp-deliver')).toBeDisabled()
  expect((await serverSave(page, token)).player.crystals).toBe(crystals + 140)

  await page.getByTestId('camp-building-kitchen').click()
  await page.getByRole('button', { name: '增加热食' }).click()
  await page.getByTestId('camp-craft-manual').click()
  await expect(page.getByTestId('camp-building-sheet')).toContainText('热食 ×1')
  await page.getByTestId('camp-auto-assign').click()
  await expect(page.getByTestId('camp-post-0').locator('img')).toBeVisible()
  await page.getByTestId('camp-upgrade').click()
  await expect(page.getByTestId('camp-building-sheet')).toContainText('灶房 2 级')
  await page.getByTestId('camp-post-1').click()
  await page.locator('[data-testid^="camp-pick-"].formation-pick-row').nth(3).click()
  await expect(page.getByTestId('camp-post-1').locator('img')).toBeVisible()

  const save = await serverSave(page, token)
  expect(save.camp.buildings.kitchen).toMatchObject({ level: 2, queue: [{ recipeId: 'campHotMeal', count: 1 }] })
  const posted = Object.values(save.camp.buildings).flatMap((b) => b.posts).filter(Boolean)
  expect(posted.length).toBeGreaterThanOrEqual(3)
  expect(new Set(posted).size).toBe(posted.length)
})

test('升到换外观的等级：抽屉收起，演建成动画，山城跟着换貌', async ({ page }) => {
  const { token } = await importFixture(page, 'campbuild', (s) => {
    opened(s)
    s.camp.buildings.farm.level = 3
    s.camp.buildings.woodlot.level = 4
    s.camp.buildings.kitchen.level = 4
  })
  await page.goto('/#/camp')
  const layer = (name: string) => page.getByTestId('camp-scene').locator(`img[src$="/${name}.webp"]`)
  await expect(layer('farm_1')).toHaveCount(1)
  await expect(layer('city_1')).toHaveCount(1)
  await page.getByTestId('camp-building-farm').click()
  await expect(page.getByTestId('camp-building-sheet')).toContainText('换新外观')
  await page.getByTestId('camp-upgrade').click()
  await expect(page.getByTestId('camp-building-sheet')).toHaveCount(0)
  await expect(page.locator('.banner')).toContainText('农圃落成')
  await expect(page.locator('.banner')).toContainText('山城换新貌')
  await expect(page.getByTestId('camp-build-play')).toHaveCount(0)
  await expect(layer('farm_2')).toHaveCount(1)
  await expect(layer('farm_1')).toHaveCount(0)
  await expect(layer('city_2')).toHaveCount(1)
  expect((await serverSave(page, token)).camp.buildings.farm.level).toBe(4)

  // 没换外观的升级留在抽屉里
  await page.getByTestId('camp-building-farm').click()
  await page.getByTestId('camp-upgrade').click()
  await expect(page.getByTestId('camp-building-sheet')).toContainText('农圃 5 级')
  await expect(page.getByTestId('camp-build-play')).toHaveCount(0)
})

test('建成动画可以点击跳过', async ({ page }) => {
  await importFixture(page, 'campskip', (s) => {
    opened(s)
    s.camp.buildings.kitchen.level = 3
  })
  await page.goto('/#/camp')
  await page.getByTestId('camp-building-kitchen').click()
  await page.getByTestId('camp-upgrade').click()
  await page.getByTestId('camp-build-play').click()
  await expect(page.getByTestId('camp-build-play')).toHaveCount(0)
  await expect(page.getByTestId('camp-building-kitchen')).toContainText('4级')
})

test('剧情委托完成后全景里多出水车，刷新后还在', async ({ page }) => {
  await importFixture(page, 'campstory', opened)
  await page.goto('/#/camp')
  await expect(page.getByTestId('camp-decor-waterwheel')).toHaveCount(0)
  await page.getByTestId('camp-orders-open').click()
  await page.getByTestId('camp-story-do').click()
  await page.getByTestId('camp-story-ok').click()
  await expect(page.getByTestId('camp-decor-waterwheel')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('camp-decor-waterwheel')).toBeVisible()
})

test('同一份委托从两处提交只结算一次', async ({ page }) => {
  const { token } = await importFixture(page, 'campdup', opened)
  const before = await serverSave(page, token)
  const order = before.camp.orders[0]
  const send = (id: string) => postAction(token, id, { type: 'camp.deliver', orderIds: [order.id] })
  const [a, b] = await Promise.all([send('device-a'), send('device-b')])
  expect([a.ok, b.ok].sort()).toEqual([false, true])
  const after = await serverSave(page, token)
  expect(after.player.crystals).toBe(before.player.crystals + 35)
  const [good, n] = Object.entries(CAMP_ORDER_INDEX.get(order.templateId)!.need)[0]
  expect(after.camp.goods[good as 'campGrain']).toBe(before.camp.goods[good as 'campGrain'] - n)
})
