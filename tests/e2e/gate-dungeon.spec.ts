import { test, expect } from '@playwright/test'
import { DUNGEON_DEMOS } from '../../src/core/systems/gate-preview.ts'
import { gateDungeon, gateVictoryPath } from '../../src/core/config/art.ts'
import { cachedSaveOf, giveTeam, importFixture } from './helpers'

test('副本试映按需加载，跟拍与慢放能暂停、快进、回跳，试映不写入副本通关记录', async ({ page }) => {
  test.setTimeout(54000)
  const paths = new Set<string>()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => paths.add(new URL(r.url()).pathname))
  const stage = DUNGEON_DEMOS.find((s) => s.variantId === 'relicLingDong')!
  const { accountId } = await importFixture(page, 'trialfield', (save) => {
    giveTeam(save, ['libai'], 1)
    save.settings.speed = 8
    save.settings.skipAnim = true
  })
  await page.route('**' + gateVictoryPath('ink'), (route) => route.abort())
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  await page.getByTestId('gate-dungeon-list').click()
  await expect(page.locator('[data-testid^="gate-dungeon-"]').filter({ hasText: '简易' })).toHaveCount(
    DUNGEON_DEMOS.length,
  )
  await page.getByTestId('gate-dungeon-' + stage.variantId).click()
  const screen = page.locator('.gate-stage'),
    canvas = screen.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-field', stage.id)
  await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
  await expect(canvas).toHaveAttribute('data-speed', '1')
  expect(DUNGEON_DEMOS.filter((s) => paths.has(gateDungeon(s.id)!.path))).toEqual([stage])
  expect(paths.has(gateVictoryPath('ink'))).toBe(true)
  expect(paths.has(gateVictoryPath('mirror'))).toBe(false)
  await page.waitForSelector('.gate-stage canvas[data-camera="follow"]')
  await screen.getByTestId('battle-play').click()
  await screen.locator('.track-tick').nth(3).click({ force: true })
  await expect(canvas).toHaveAttribute('data-round', '4')
  await screen.getByTestId('battle-play').click()
  // 慢放窗口很短，看到慢放后再从外部点暂停，慢机器上会错过。在页面同一帧内判定并点击
  await page.waitForFunction(() => {
    const stage = document.querySelector('.gate-stage')
    if (!stage?.querySelector('canvas[data-slow="true"][data-camera="follow"]')) return false
    stage.querySelector<HTMLElement>('[data-testid="battle-play"]')!.click()
    return true
  }, undefined, { timeout: 20000 })
  await expect(canvas).toHaveAttribute('data-slow', 'true')
  const position = await canvas.getAttribute('data-progress')
  await screen.getByText('×4', { exact: true }).click()
  await expect(canvas).not.toHaveAttribute('data-slow', /.+/)
  await expect(canvas).toHaveAttribute('data-camera', 'wide')
  await screen.getByText('×1', { exact: true }).click()
  await expect(canvas).toHaveAttribute('data-slow', 'true')
  await expect(canvas).toHaveAttribute('data-progress', position!)
  await screen.getByTestId('battle-play').click()
  await page.waitForSelector('.gate-stage canvas[data-victory]', { timeout: 24000 })
  await screen.getByTestId('battle-play').click()
  await expect(canvas).toHaveAttribute('data-camera', 'victory')
  await expect(page.locator('.result-panel')).toHaveCount(0)
  await screen.locator('.track-tick').first().click({ force: true })
  await expect(canvas).not.toHaveAttribute('data-victory', /.+/)
  await screen.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  const save = await cachedSaveOf(page, accountId)
  expect(save?.settings).toMatchObject({ speed: 8, skipAnim: true })
  expect(save?.dungeons?.cleared?.[stage.id]).toBeFalsy()
  expect(errors).toEqual([])
})

test('副本背景缺失回退至头像播放器，可正常跳过和查看结算', async ({ page }) => {
  const stage = DUNGEON_DEMOS[0]
  await page.route('**' + gateDungeon(stage.id)!.path, (r) => r.abort())
  await importFixture(page, 'fieldfallback', (save) => giveTeam(save, ['libai'], 1))
  await page.goto('/#/settings')
  await page.getByTestId('gate-dungeon-list').click()
  await page.getByTestId('gate-dungeon-' + stage.variantId).click()
  await expect(page.locator('.battle-canvas')).toHaveAttribute('data-renderer', 'portraits')
  await page.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
})
