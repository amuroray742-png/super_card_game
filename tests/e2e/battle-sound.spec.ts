import { expect, test, type Page } from '@playwright/test'
import { giveTeam, importFixture } from './helpers'
import { BGM_LOOP, UI_SPRITE } from '../../src/core/config/audio-sprite.ts'

const TEAM = ['hanxin', 'luban', 'zhugeliang', 'libai', 'xiangyu', 'chengjisihan'] as const

/** 记录真实启动和停止的音源。循环的是音乐，其余是音效。clips 是音效时长，loops 是正在放的音乐的循环终点。 */
async function listen(page: Page) {
  await page.addInitScript(() => {
    const log = { music: 0, sfx: 0, offsets: [] as number[], clips: [] as number[], loops: [] as number[] }
    const { start, stop } = AudioBufferSourceNode.prototype
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      if (this.loop) {
        log.music++
        log.offsets.push(offset!)
        log.loops.push(this.loopEnd)
      } else {
        log.sfx++
        log.clips.push(duration!)
      }
      return duration === undefined ? start.call(this, when, offset) : start.call(this, when, offset, duration)
    }
    AudioBufferSourceNode.prototype.stop = function (when) {
      if (this.loop) {
        log.music--
        log.loops.splice(log.loops.indexOf(this.loopEnd), 1)
      }
      return stop.call(this, when)
    }
    Object.assign(window, { soundLog: log })
  })
  return () => page.evaluate(() => ({ ...(window as unknown as { soundLog: { music: number; sfx: number; offsets: number[]; clips: number[]; loops: number[] } }).soundLog }))
}
/** 正在放的曲目名 */
const tracks = (log: { loops: number[] }) =>
  log.loops.map(end => Object.entries(BGM_LOOP).find(([, loop]) => Math.abs(end - 0.125 - loop) < 0.001)?.[0])
const heard = (log: { clips: number[] }) =>
  log.clips.map(d => Object.entries(UI_SPRITE).find(([, clips]) => clips[0][1] === d)?.[0]).filter(Boolean)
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
  // 导入前置存档会经过招募页，那里会提前下载音效，刷新后重新统计
  files.length = 0
  await page.reload()
  await expect(page.getByTestId('campaign-challenge')).toBeVisible()
  expect(files).toEqual([])
  await page.getByTestId('campaign-challenge').click()
  await expect.poll(async () => tracks(await read())).toEqual(['battle'])
  await expect.poll(async () => (await read()).sfx).toBeGreaterThan(2)
  // 首次点击才下载，只取用得到的
  expect([...new Set(files)].sort()).toEqual(['/audio/battle-sfx.mp3', '/audio/bgm-battle.mp3', '/audio/bgm-lobby.mp3', '/audio/ui-sfx.mp3'])

  await page.getByTestId('battle-play').click()
  await expect.poll(async () => (await read()).music).toBe(0)
  await page.getByTestId('battle-play').click()
  await expect.poll(async () => (await read()).music).toBe(1)
  // 从停下的位置接着放
  const { offsets } = await read()
  expect(offsets.at(-1)).toBeGreaterThan(offsets.at(-2)!)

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
  files.length = 0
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
  await expect.poll(async () => tracks(await read())).toEqual(['boss'])
  await page.waitForTimeout(1500)
  expect((await read()).sfx).toBe(before)
  expect(files).toContain('/audio/bgm-boss.mp3')
})

test('页面音乐、战斗和招募之间切换，战斗结束后接着放', async ({ page }) => {
  const read = await listen(page)
  await importFixture(page, 'ambient', save => {
    giveTeam(save, TEAM, 60)
    save.player.crystals = 30000
  })
  await page.goto('/#/expedition')
  await expect(page.getByTestId('campaign-challenge')).toBeVisible()
  expect((await read()).music).toBe(0)
  await page.getByTestId('tab-forge').click()
  await expect.poll(async () => tracks(await read())).toEqual(['lobby'])
  await page.waitForTimeout(1500)
  await page.getByTestId('tab-expedition').click()
  await page.getByTestId('campaign-challenge').click()
  await expect.poll(async () => tracks(await read())).toEqual(['battle'])
  // 结算停留期间保持安静，收起后主界面音乐从停下的位置继续
  await page.getByTestId('battle-skip').click()
  await expect.poll(async () => (await read()).music).toBe(0)
  await page.waitForTimeout(1300)
  expect((await read()).music).toBe(0)
  await page.getByTestId('challenge-replay-close').click()
  await expect.poll(async () => tracks(await read())).toEqual(['lobby'])
  expect((await read()).offsets.at(-1)).toBeGreaterThan(1)

  await page.goto('/#/gacha')
  await expect.poll(async () => tracks(await read())).toEqual(['gacha'])
  await page.getByTestId('tab-forge').click()
  await expect.poll(async () => tracks(await read())).toEqual(['lobby'])
})

test('切页、开面板、升级、拒绝和领取各有声音，关掉音效后全部安静', async ({ page }) => {
  const read = await listen(page)
  await importFixture(page, 'uisound', save => {
    giveTeam(save, TEAM, 20)
    save.items.expBookSmall = 50
  })
  await page.goto('/#/expedition')
  await page.getByTestId('tab-forge').click()
  await expect.poll(async () => tracks(await read())).toEqual(['lobby'])
  await page.waitForTimeout(500)
  await page.getByTestId('tab-formation').click()
  await expect.poll(async () => heard(await read())).toContain('tab')
  await page.getByTestId('formation-slot-0').click()
  await expect.poll(async () => heard(await read())).toContain('open')
  await page.goto('/#/hero/libai')
  await page.getByTestId('feed-count').fill('20')
  await page.getByTestId('feed-books').click()
  await expect.poll(async () => heard(await read())).toContain('levelup')
  await page.goto('/#/stages?pick=main')
  await page.getByTestId('stage-cell-31').click()
  await expect.poll(async () => heard(await read())).toContain('deny')
  await page.goto('/#/daily')
  await page.getByTestId('daily-signin').click()
  await expect.poll(async () => heard(await read())).toContain('claim')
  await page.goto('/#/settings')
  await page.getByTestId('settings-sfx').click()
  await expect(page.getByTestId('settings-sfx')).toHaveText('关')
  const before = (await read()).sfx
  await page.getByTestId('settings-music').click()
  await expect(page.getByTestId('settings-music')).toHaveText('关')
  await expect.poll(async () => (await read()).music).toBe(0)
  await page.getByTestId('tab-forge').click()
  await page.waitForTimeout(400)
  expect((await read()).sfx).toBe(before)
})
