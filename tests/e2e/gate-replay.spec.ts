import { test, expect } from '@playwright/test'
import { BATTLE } from '../../src/core/config/economy.ts'
import { GATE_ART, GATE_ULTIMATE_ART, portraitPath } from '../../src/core/config/art.ts'
import { cachedSaveOf, giveTeam, importFixture, waitForAction } from './helpers'

test('设置试映不推进主线，特写偏好通过服务端保存，暂停、跳转与重播同一场', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { accountId } = await importFixture(page, 'gatedemo', (save) => {
    giveTeam(save, ['libai'], 1)
    save.settings.skipAnim = true
  })
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/#/settings')
  const preference = page.locator('.setting-row').filter({ hasText: '终结技特写' })
  await waitForAction(page, 'settings.update', { trigger: () => preference.getByText('关闭').click() })
  await page.reload()
  await expect(preference.getByText('关闭')).toHaveClass(/on/)
  await page.getByTestId('gate-demo-31').click()
  const screen = page.locator('.gate-stage')
  const canvas = page.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
  await expect(canvas).toHaveAttribute('data-visible-units', '7')
  await expect(page.getByTestId('battle-log')).toHaveCount(0)
  await expect(screen.getByTestId('battle-skip')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.shell > .body')).toHaveCSS('overflow-y', 'hidden')
  await screen.getByTestId('battle-play').click()
  for (const speed of [2, 4, 8, 1]) {
    await waitForAction(page, 'settings.update', {
      trigger: () => screen.getByText('×' + speed, { exact: true }).click(),
    })
    await expect(canvas).toHaveAttribute('data-speed', String(speed))
  }
  await screen.locator('.track-tick').nth(3).click({ force: true })
  await expect(canvas).toHaveAttribute('data-round', '4')
  const pos = Number(await canvas.getAttribute('data-progress'))
  await page.waitForTimeout(140)
  expect(Number(await canvas.getAttribute('data-progress'))).toBe(pos)
  await screen.getByTestId('battle-play').click()
  await expect.poll(async () => Number(await canvas.getAttribute('data-progress'))).toBeGreaterThan(pos)
  await screen.getByText('战报', { exact: true }).click()
  await expect(page.getByTestId('battle-log-list')).toBeVisible()
  await screen.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  await page.getByTestId('battle-replay').click()
  await expect(page.locator('.result-panel')).toHaveCount(0)
  await expect(canvas).toHaveAttribute('data-round', '1')
  await screen.getByTestId('gate-close').click()
  await expect(canvas).toHaveCount(0)
  await expect(page.locator('.shell > .body')).not.toHaveCSS('overflow-y', 'hidden')
  expect((await cachedSaveOf(page, accountId))?.campaign?.clearedStage).toBe(1)
  expect(errors).toEqual([])
})

test('真实预览与手动挑战共享闸口战场，缺少 WebGL 时能看完整战报与结算', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined }),
  )
  await importFixture(page, 'gateact', (save) => {
    giveTeam(
      save,
      BATTLE.GATE_DEMO.map((h) => h.id),
      60,
    )
    save.campaign.clearedStage = 29
  })
  await page.setViewportSize({ width: 430, height: 932 })
  await page.goto('/#/stage/30')
  await page.getByRole('button', { name: '战斗预览', exact: true }).click()
  const canvas = page.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-renderer', 'layers')
  await expect(canvas).toHaveAttribute('data-visible-units', '8')
  await page.getByTestId('gate-close').click()
  await expect(canvas).toHaveCount(0)
  const { replay } = await waitForAction(page, 'campaign.challenge', {
    trigger: () => page.getByTestId('stage-challenge').click(),
  })
  await expect(canvas).toHaveAttribute('data-renderer', 'layers')
  const result = page.getByTestId('challenge-replay')
  await expect(result.locator('.rewards')).toHaveCount(0)
  await expect(result.locator('.overlay-head .tag')).toHaveCount(0)
  await expect(result.getByTestId('challenge-next-stage')).toHaveCount(0)
  await page.getByTestId('battle-skip').click()
  await expect(result.locator('.result-panel')).toBeVisible()
  await expect(result.locator('.rewards')).toBeVisible()
  expect(replay?.log.length).toBeGreaterThan(0)
  const entries = result
    .getByTestId('battle-log-list')
    .locator('.log-round, .log-line > span.log-text, .log-text-body')
  await expect(entries).toHaveText(
    replay!.log.map((e) => (e.kind === 'round' ? `第 ${e.round} 回合` : e.text)),
  )
  await expect(result.getByTestId('challenge-next-stage')).toBeVisible()
})

test('第一章实战混编只加载参战图集，第四回合使用自己的卡面演出', async ({ page }) => {
  const resources = new Set<string>()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => resources.add(new URL(r.url()).pathname))
  await importFixture(page, 'mixedteam', (save) => {
    giveTeam(save, ['zhaoyun', 'zhangfei', 'liguang', 'luban', 'zhugeliang', 'wangzhaojun'], 31)
    save.campaign.clearedStage = 30
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/stage/31')
  await page.getByRole('button', { name: '战斗预览', exact: true }).click()
  const stage = page.locator('.gate-stage')
  const canvas = stage.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
  for (const path of [GATE_ART.courts, GATE_ART.guards, GATE_ART.guild, portraitPath('zhugeliang')]) {
    expect(resources.has(path), path).toBe(true)
  }
  for (const path of [
    GATE_ART.leap,
    GATE_ART.party,
    GATE_ART.voyagers,
    ...Object.values(GATE_ULTIMATE_ART).map((a) => a.path),
  ]) {
    expect(resources.has(path), path).toBe(false)
  }
  await stage.locator('.track-tick').nth(3).click({ force: true })
  await expect(canvas).toHaveAttribute('data-intro', 'zhugeliang')
  await stage.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  expect(errors).toEqual([])
})

test('近战补帧缺失时仍能用基础像素动作播完首回合', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**' + GATE_ART.leap, (route) => route.abort())
  await importFixture(page, 'gateleap', (save) => giveTeam(save, ['libai'], 1))
  await page.goto('/#/settings')
  const missing = page.waitForEvent('requestfailed', (req) => new URL(req.url()).pathname === GATE_ART.leap)
  await page.getByTestId('gate-demo-31').click()
  await missing
  const canvas = page.locator('.gate-stage .battle-canvas')
  await expect(canvas).toHaveAttribute('data-round', '2', { timeout: 15000 })
  await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
  expect(errors).toEqual([])
})

test('连放试映直接看到首轮六人的独立立绘，暂停、倍速和重播不修改个人偏好', async ({ page }) => {
  test.setTimeout(45000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { accountId } = await importFixture(page, 'gateult', (save) => {
    giveTeam(save, ['libai'], 1)
    save.settings.closeup = 'off'
    save.settings.speed = 8
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  await page.getByTestId('gate-demo-ultimates').click()
  const screen = page.locator('.gate-stage')
  const canvas = screen.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-speed', '1')
  await expect(canvas).toHaveAttribute('data-intro', /.+/)
  await screen.getByTestId('battle-play').click()
  const first = await canvas.getAttribute('data-intro')
  expect(first).toBeTruthy()
  await screen.getByText('×4', { exact: true }).click()
  await expect(canvas).not.toHaveAttribute('data-intro', /.+/)
  await screen.getByText('×1', { exact: true }).click()
  await expect(canvas).toHaveAttribute('data-intro', first!)
  const seen = new Set<string>()
  await screen.getByTestId('battle-play').click()
  await expect
    .poll(
      async () => {
        const id = await canvas.getAttribute('data-intro')
        if (id) seen.add(id)
        return [...seen].sort()
      },
      { timeout: 22000, intervals: [65] },
    )
    .toEqual(BATTLE.GATE_DEMO.map((h) => h.id).sort())
  await screen.getByTestId('battle-replay').click()
  await expect(canvas).toHaveAttribute('data-intro', first!)
  await screen.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  expect((await cachedSaveOf(page, accountId))?.settings).toMatchObject({ closeup: 'off', speed: 8 })
  expect(errors).toEqual([])
})

test('大招立绘加载失败时继续播放战场和其他队员特写', async ({ page }) => {
  await page.route('**' + GATE_ULTIMATE_ART.scroll.path, (r) => r.abort())
  await importFixture(page, 'gatenoart', (save) => giveTeam(save, ['libai'], 1))
  await page.goto('/#/settings')
  await page.getByTestId('gate-demo-ultimates').click()
  const canvas = page.locator('.gate-stage .battle-canvas')
  await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
  await expect(canvas).toHaveAttribute('data-intro', /.+/)
  await page.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
})

test('图集下载失败时回到头像回放，仍可跳过并结算', async ({ page }) => {
  await page.route('**' + GATE_ART.party, (route) => route.abort())
  await importFixture(page, 'gatefail', (save) => giveTeam(save, ['libai'], 1))
  await page.goto('/#/settings')
  await page.getByTestId('gate-demo-31').click()
  await expect(page.locator('.battle-canvas')).toHaveAttribute('data-renderer', 'portraits')
  await expect(page.locator('.gate-stage')).toHaveCount(0)
  await page.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
})
