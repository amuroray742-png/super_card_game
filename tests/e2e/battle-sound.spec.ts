import { expect, test, type Page } from '@playwright/test'
import { giveTeam, importFixture } from './helpers'

const TEAM = ['hanxin', 'luban', 'zhugeliang', 'libai', 'xiangyu', 'chengjisihan'] as const

/** 记录真实启动和停止的音源。循环的是音乐，其余是音效。 */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const log = { music: 0, sfx: 0, offsets: [] as number[] }
    const { start, stop } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      if (this.loop) {
        log.music++
        log.offsets.push(offset!)
      } else log.sfx++
      return duration === undefined ? start.call(this, when, offset) : start.call(this, when, offset, duration)
    }
    AudioBufferSourceNode.prototype.stop = function (when) {
      if (this.loop) log.music--
      return stop.call(this, when)
    }
    Object.assign(window, { soundLog: log })
  })
  return () => page.evaluate(() => ({ ...(window as unknown as { soundLog: { music: number; sfx: number; offsets: number[] } }).soundLog }))
}
const audioFiles = (page: Page) => {
  const files: string[] = []
  page.on('request', r => { if (r.url().includes('/audio/')) files.push(new URL(r.url()).pathname) })
  return files
}

test('挑战时播放音乐和音效，暂停停下，静音按钮只管本机并在刷新后保留', async ({ page }) => {
  const read = await listen(page)
  const files = audioFiles(page)
  await importFixture(page, 'battlesound', save => giveTeam(save, TEAM, 60))
  await page.goto('/#/expedition')
  expect(files).toEqual([])
  await page.getByTestId('campaign-challenge').click()
  await expect.poll(async () => (await read()).music).toBe(1)
  await expect.poll(async () => (await read()).sfx).toBeGreaterThan(2)
  expect([...new Set(files)].sort()).toEqual(['/audio/battle-sfx.mp3', '/audio/bgm-battle.mp3'])

  await page.getByTestId('battle-play').click()
  await expect.poll(async () => (await read()).music).toBe(0)
  await page.getByTestId('battle-play').click()
  await expect.poll(async () => (await read()).music).toBe(1)
  // 从停下的位置接着放
  const { offsets } = await read()
  expect(offsets[1]).toBeGreaterThan(offsets[0])

  const mute = page.getByTestId('battle-mute')
  await mute.click()
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(async () => (await read()).music).toBe(0)
  const silent = (await read()).sfx
  await page.waitForTimeout(1200)
  expect((await read()).sfx).toBe(silent)

  await page.getByTestId('battle-skip').click()
  files.length = 0
  await page.goto('/#/settings')
  await page.reload()
  await expect(page.getByTestId('settings-music')).toHaveText('开')
  await expect(page.getByTestId('settings-sfx')).toHaveText('开')
  await page.getByTestId('gate-duel-arena').click()
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await mute.click()
  await expect.poll(async () => (await read()).music).toBe(1)
  expect(files).toContain('/audio/bgm-duel.mp3')
})

test('音乐和音效分别关闭，写入账号存档', async ({ page }) => {
  const read = await listen(page)
  const files = audioFiles(page)
  await importFixture(page, 'soundswitch', save => giveTeam(save, TEAM, 60))
  await page.goto('/#/settings')
  await page.getByTestId('settings-music').click()
  await expect(page.getByTestId('settings-music')).toHaveText('关')
  await page.reload()
  await expect(page.getByTestId('settings-music')).toHaveText('关')
  await page.getByTestId('gate-demo-31').click()
  await expect.poll(async () => (await read()).sfx).toBeGreaterThan(2)
  expect((await read()).music).toBe(0)
  expect(files.some(f => f.includes('bgm'))).toBe(false)
  await page.getByTestId('gate-close').click()

  await page.getByTestId('settings-sfx').click()
  await expect(page.getByTestId('settings-sfx')).toHaveText('关')
  await page.getByTestId('settings-music').click()
  await expect(page.getByTestId('settings-music')).toHaveText('开')
  const before = (await read()).sfx
  await page.getByTestId('gate-demo-31').click()
  await expect.poll(async () => (await read()).music).toBe(1)
  await page.waitForTimeout(1500)
  expect((await read()).sfx).toBe(before)
  expect(files).toContain('/audio/bgm-boss.mp3')
})
