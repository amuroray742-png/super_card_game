import { test, expect } from '@playwright/test'
import { mailFixture } from '../../tools/capture/mail-fixture.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { resourceName } from '../../src/core/config/resources.ts'

test.use({ viewport: { width: 360, height: 640 } })

test('另一台设备领取并清理后，当前设备刷新邮箱时同步钱包与角标', async ({ page, baseURL }) => {
  const fixture = await mailFixture(page, baseURL!)
  try {
    await fixture.deliver({ rewards: { crystals: 17 } })
    await fixture.player()
    await expect(page.getByTestId('mail-dot')).toBeVisible()
    await expect(page.locator('[data-res="crystals"]')).toContainText('6,000')
    const result = await fixture.playerApi('action', {
      actionId: 'remote-all',
      action: { type: 'mail.claimAll' },
    })
    expect(result.ok).toBe(true)
    await fixture.playerApi('mail', { type: 'clean' })
    await page.getByRole('button', { name: '刷新邮件' }).click()
    await expect(page.locator('.empty-mail')).toContainText('暂无来信')
    await expect(page.getByTestId('mail-dot')).toHaveCount(0)
    await expect(page.locator('[data-res="crystals"]')).toContainText('6,017')
  } finally {
    await fixture.close()
  }
})
test('手机后台查询玩家、保存和恢复草稿、确认发送，玩家查看、领取、清理和刷新', async ({ page, baseURL }) => {
  const fixture = await mailFixture(page, baseURL!)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  try {
    await fixture.admin()
    await button('玩家管理').click()
    await page.getByPlaceholder('精确查询').fill(String(fixture.user.id))
    await button('查询').click()
    await expect(page.locator('h3').filter({ hasText: fixture.user.username })).toBeVisible()
    await button('给该玩家写信').click()
    await page.getByLabel('标题').fill('限定补给')
    await page.getByLabel('正文').fill('请查收 <b>奖励</b>')
    const currency = resourceName('crystals')
    await page.getByRole('button', { name: '添加奖励' }).click()
    await button(currency).click()
    await page.getByLabel(currency + '数量').fill('225')
    await button('保存草稿').click()
    await expect(page.getByRole('status')).toContainText('已保存草稿')
    await button('草稿箱').click()
    await button('继续编辑').click()
    await expect(page.getByLabel(currency + '数量')).toHaveValue('225')
    await button('预览并确认').click()
    const modal = page.getByRole('dialog')
    await expect(modal).toContainText(fixture.user.username)
    await expect(modal).toContainText('<b>奖励</b>')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await button('确认发送').click()
    await expect(page.getByRole('status')).toContainText('已投递 1 人')
    await expect(page.locator('.stats')).toContainText('待领 1')
    await button('退出').click()
    await expect(page.getByLabel('管理口令')).toBeVisible()
    await fixture.deliver({ title: '纯文字公告', body: '公告内容' })
    await fixture.deliver({ title: '第二笔', rewards: { silver: 620 } })
    await fixture.player('settings')
    await expect(page.getByTestId('player-id')).toHaveText(String(fixture.user.id))
    await expect(page.getByTestId('mail-dot')).toBeVisible()
    await button('邮件中心').click()
    const row = page.locator('article').filter({ hasText: '限定补给' })
    await expect(row.locator('i')).toBeVisible()
    const before = await fixture.playerApi('save')
    expect(JSON.parse(before.payload).player.crystals).toBe(6000)
    await row.locator('.summary').click()
    await expect(modal).toContainText('<b>奖励</b>')
    await button('返回列表').click()
    await expect(row.locator('i')).toHaveCount(0)
    await expect(page.getByTestId('mail-dot')).toBeVisible()
    await row.getByRole('button', { name: '领取', exact: true }).click()
    await expect(modal).toContainText('6,000 → 6,225')
    await button('收下').click()
    await button('全部领取（1）').click()
    await expect(modal).toContainText('+620')
    await button('收下').click()
    await expect(page.getByTestId('mail-dot')).toHaveCount(0)
    await button('已领取').click()
    await expect(page.locator('article')).toHaveCount(2)
    await button('清理邮件').click()
    await button('确认清理').click()
    await expect(page.locator('article')).toHaveCount(0)
    await page.reload()
    await expect(page.locator('article')).toHaveCount(1)
    await expect(page.locator('article')).toContainText('纯文字公告')
    await expect(page.locator('article i')).toBeVisible()
    await expect(page.getByTestId('mail-dot')).toHaveCount(0)
    expect(JSON.parse((await fixture.playerApi('save')).payload).player.crystals).toBe(6225)
    expect(errors).toEqual([])
  } finally {
    await fixture.close()
  }
})
test('长文本、多种附件、碎片详情与其他设备先领取时的权威回包', async ({ page, baseURL }) => {
  const fixture = await mailFixture(page, baseURL!)
  try {
    const shards = Object.fromEntries(HEROES.slice(0, 6).map((h) => [h.id, 4]))
    const batch = await fixture.deliver({
      title: '很长的来信'.repeat(11),
      body: '长信'.repeat(900),
      days: 1,
      rewards: { silver: 42, crystals: 22, items: { expBookSmall: 4 }, shards },
    })
    await fixture.player()
    await expect(page.locator('article .urgent')).toBeVisible()
    await expect(page.locator('footer button').last()).toBeInViewport()
    await expect(page.locator('.res-item')).toHaveCount(2)
    expect(await page.locator('.top').evaluate((e) => e.clientHeight)).toBeLessThanOrEqual(48)
    expect(await page.locator('.mailbox').evaluate((e) => e.scrollWidth)).toBeLessThanOrEqual(360)
    await page.locator('article .summary').click()
    await page.locator('dialog[open] .rewards button').last().click()
    await expect(page.locator('dialog[open]').last()).toContainText(HEROES[5].name)
    await page.getByRole('button', { name: '知道了' }).click()
    const receipt = await fixture.playerApi('action', {
      actionId: 'second-device',
      action: { type: 'mail.claim', id: batch.id },
    })
    expect(receipt.ok).toBe(true)
    await page.getByRole('button', { name: '领取附件' }).click()
    await expect(page.getByTestId('mail-dot')).toHaveCount(0)
    await expect(page.locator('dialog[open]')).toContainText('已领取')
    await expect(page.locator('[data-res="crystals"]')).toContainText('6,022')
    await page.getByRole('button', { name: '删除邮件' }).click()
    await page.getByRole('button', { name: '确认删除' }).click()
    await expect(page.locator('.empty-mail')).toContainText('暂无来信')
  } finally {
    await fixture.close()
  }
})
