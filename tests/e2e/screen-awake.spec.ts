import { expect, test, type Page } from '@playwright/test'
import { giveTeam, importFixture } from './helpers'

const STRONG_TEAM = ['hanxin', 'luban', 'zhugeliang', 'libai', 'xiangyu', 'chengjisihan'] as const

const video = 'video[data-screen-awake]'

async function startBattle(page: Page, name: string) {
  await importFixture(page, name, (save) => giveTeam(save, STRONG_TEAM, 60))
  await page.goto('/#/expedition')
  await page.getByTestId('campaign-challenge').click()
  await expect(page.locator('canvas.battle-canvas')).toHaveAttribute('data-visible-units', /[1-9]/)
}

test('战斗播放期间保持亮屏，切回前台重新申请，播完释放', async ({ page }) => {
  await page.addInitScript(() => {
    const locks: EventTarget[] = []
    const active = new Set<EventTarget>()
    const request = async () => {
      const lock = Object.assign(new EventTarget(), {
        release: async () => {
          if (active.delete(lock)) lock.dispatchEvent(new Event('release'))
        },
      })
      locks.push(lock)
      active.add(lock)
      return lock
    }
    Object.defineProperty(navigator, 'wakeLock', { value: { request } })
    Object.assign(window, { awake: () => [active.size, locks.length] })
  })
  const awake = () => page.evaluate(() => (window as unknown as { awake(): number[] }).awake())
  const setVisible = (state: string) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, state)

  await startBattle(page, 'awakelock')
  await expect.poll(awake).toEqual([1, 1])
  await setVisible('hidden')
  await expect.poll(awake).toEqual([0, 1])
  await setVisible('visible')
  await expect.poll(awake).toEqual([1, 2])
  await expect(page.locator(video)).toHaveCount(0)

  await page.getByTestId('battle-skip').click()
  await expect.poll(awake).toEqual([0, 2])
})

test('局域网 http 没有 Wake Lock 时改用静音视频，且不挡操作', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { value: undefined }))
  await startBattle(page, 'awakevideo')

  // 画面在推进才算真的在播放
  const time = () => page.locator(video).evaluate((el: HTMLVideoElement) => (el.paused ? -1 : el.currentTime))
  await expect.poll(time).toBeGreaterThan(0)
  const before = await time()
  await expect.poll(time).toBeGreaterThan(before)

  await page.getByTestId('battle-skip').click()
  await expect(page.locator(video)).toHaveCount(0)
})
