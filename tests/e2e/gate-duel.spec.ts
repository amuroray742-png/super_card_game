import { test, expect } from '@playwright/test'
import { giveTeam, importFixture, postAction, waitForAction } from './helpers'
import { GATE_ART } from '../../src/core/config/art.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { reviewBattle } from '../../src/core/systems/battle-review.ts'
import type { LadderChallengeResult, ArenaSettleResult } from '../../src/core/systems/actions.ts'
const ids = BATTLE.GATE_DEMO.map((u) => u.id)

test('竞技场双阵营切镜、看收尾、重播与幂等记录使用同一场', async ({ page }) => {
  const { token } = await importFixture(page, 'mirror', (s) => {
    giveTeam(s, ids)
    s.settings.speed = 1
    s.settings.skipAnim = false
  })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  let calls = 0
  page.on('request', (req) => {
    if (req.postData()?.includes('arena.settle')) calls++
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/arena')
  const body = await waitForAction(page, 'arena.settle', {
    trigger: () => page.getByTestId('arena-challenge').click(),
  })
  const result = body.result as ArenaSettleResult
  expect(body.replay!.log.length).toBeGreaterThan(0)
  expect(result.match.result.log).toEqual([])
  const canvas = page.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-field', 'arena')
  await expect(canvas).toHaveAttribute('data-duel', 'faceoff')
  await expect(canvas).toHaveAttribute('data-visible-units', '12')
  await expect(page.getByTestId('arena-result')).toHaveCount(0)
  for (const side of ['enemy', 'ally'])
    await page.waitForSelector(`.battle-canvas[data-camp="${side}"]`, { timeout: 10000 })
  await page.getByTestId('duel-outro').click()
  await expect(canvas).toHaveAttribute('data-duel', 'mvp')
  await expect(page.getByTestId('arena-result')).toHaveCount(0)
  await expect(page.getByTestId('duel-mvp')).toHaveAttribute('data-unit', body.replay!.allyMvpId!)
  await expect(page.getByTestId('arena-result')).toContainText('+' + result.match.pointsDelta)
  const { verdict, grade } = reviewBattle(body.replay!, 'arena')
  await expect(page.getByTestId('battle-verdict')).toHaveText(verdict)
  await expect(page.getByTestId('battle-grade')).toHaveCount(grade ? 1 : 0)
  await expect(page.getByTestId('battle-stats').locator('tbody tr')).toHaveCount(6)
  // 结算不能把整个页面撑出屏幕
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight)).toBeLessThanOrEqual(0)
  await page.getByTestId('arena-replay').click()
  await expect(canvas).toHaveAttribute('data-duel', 'faceoff')
  await page.getByTestId('challenge-replay-close').click()
  await expect(page.getByTestId('arena-result')).toBeVisible()
  expect(calls).toBe(1)
  const replay = await postAction(token, body.actionId, {
    type: 'arena.settle',
    challengeId: result.match.challengeId,
  })
  expect(replay.replayed).toBe(true)
  expect(replay.replay).toBeUndefined()
  expect(replay.result).toEqual(result)
  expect(errors).toEqual([])
})

test('天梯跳过空队，逐场跳过、单场重播和提前退出均不再挑战', async ({ page }) => {
  const { token } = await importFixture(page, 'squads', (s) => {
    giveTeam(s, ids, 100)
    s.settings.skipAnim = false
    s.settings.speed = 1
  })
  let calls = 0
  page.on('request', (req) => {
    if (req.postData()?.includes('arena.ladderChallenge')) calls++
  })
  await page.goto('/#/ladder')
  const fill = page.getByRole('button', { name: '按主线填充' })
  await fill.first().click()
  await fill.last().click()
  await waitForAction(page, 'arena.ladderSaveSquads', {
    trigger: () => page.getByTestId('ladder-save').click(),
  })
  const body = await waitForAction(page, 'arena.ladderChallenge', {
    trigger: () => page.getByTestId('ladder-challenge').click(),
  })
  const value = body.result as LadderChallengeResult
  expect(body.squadLogs!.map((s) => s.index)).toEqual([0, 2])
  expect(value.squads.every((s) => s.result.log.length === 0)).toBe(true)
  const canvas = page.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-field', 'ladder')
  for (const number of [1, 3]) {
    await expect(page.locator('.gate-head')).toContainText(`第${number}队`)
    await expect(canvas).toHaveAttribute('data-duel', 'faceoff')
    await expect(page.getByTestId('ladder-result')).toHaveCount(0)
    await page.getByTestId('battle-skip').click()
  }
  await expect(page.getByTestId('ladder-result')).toContainText('空队未出战')
  await expect(page.getByTestId('duel-mvp')).toHaveCount(2)
  await expect(page.getByTestId('ladder-verdict')).toHaveText(
    value.squads.map((s) => (s.win ? `胜利 · 评价 ${reviewBattle(s.result, 'ladder').grade}` : '失败')),
  )
  await page.getByText('战斗数据').first().click()
  await expect(page.getByTestId('battle-stats').first()).toBeVisible()
  await expect(page.getByTestId('ladder-replay-1')).toHaveCount(0)
  await page.getByTestId('ladder-replay-2').click()
  await expect(page.locator('.gate-head')).toContainText('第3队')
  await page.getByTestId('duel-outro').click()
  await page.waitForSelector('.battle-canvas[data-victory]')
  await page.getByTestId('challenge-replay-close').click()
  await expect(page.getByTestId('ladder-challenge')).toBeDisabled()
  expect(calls).toBe(1)
  const duplicate = await postAction(token, body.actionId, { type: 'arena.ladderChallenge' })
  expect(duplicate.replayed).toBe(true)
  expect(duplicate.squadLogs).toBeUndefined()
  expect(duplicate.result).toEqual(value)
})

test('试映不消耗每周机会，退场、MVP、暂停与跳转可逆', async ({ page }) => {
  await importFixture(page, 'dueltrial', (s) => {
    giveTeam(s, ids)
    s.settings.skipAnim = true
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  await page.getByTestId('duel-tier').selectOption('2')
  await page.getByTestId('gate-duel-ladder').click()
  const canvas = page.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-duel', 'faceoff')
  await page.getByTestId('duel-outro').click()
  await expect(canvas).toHaveAttribute('data-duel', 'defeat')
  await page.getByTestId('battle-play').click()
  await page.locator('.track-tick').first().click({ force: true })
  await expect(canvas).toHaveAttribute('data-duel', 'faceoff')
  await page.getByTestId('duel-outro').click()
  await expect(canvas).toHaveAttribute('data-duel', 'mvp')
  await expect(page.getByTestId('duel-mvp')).toBeVisible()
  await page.goto('/#/ladder')
  await expect(page.getByTestId('ladder-challenge')).toBeEnabled()
})

test('镜像背景缺失时回到双边英灵头像，可安全结算', async ({ page }) => {
  await page.route('**' + GATE_ART.arena, (route) => route.abort())
  await importFixture(page, 'mirrorart', (s) => {
    giveTeam(s, ids)
    s.settings.skipAnim = false
  })
  await page.goto('/#/arena')
  await page.getByTestId('arena-challenge').click()
  await expect(page.locator('.battle-canvas')).toHaveAttribute('data-renderer', 'portraits')
  await page.getByTestId('battle-skip').click()
  await expect(page.getByTestId('arena-result')).toBeVisible()
})
