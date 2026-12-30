import { test, expect, type Page } from '@playwright/test'
import { OPENING_VIDEO } from '../../src/core/config/art.ts'
import { OPENING_AUDIO } from '../../src/core/config/audio.ts'
import { cachedSaveOf, importFixture, loginAccount, registerAccount, seedSession, uniqueUsername } from './helpers'

async function firstVisit(page: Page) {
  const session = await registerAccount(uniqueUsername('film'))
  await seedSession(page, session)
  await page.goto('/#/')
  await expect(page.getByTestId('opening-film')).toHaveAttribute('data-shot', 'ladder')
  return session
}

test('首登播放 60 秒《收帆》，暂停后接着播，三人接力后交还招募，不代抽', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const session = await firstVisit(page)
  const film = page.getByTestId('opening-film')
  const video = film.locator('video')
  await expect(video).toHaveAttribute('src', OPENING_VIDEO)
  await expect(film).toHaveAccessibleName('开场影片《收帆》')
  await expect(video).toHaveJSProperty('duration', 60)
  await expect(video).toHaveJSProperty('videoWidth', 480)
  await expect(video).toHaveJSProperty('videoHeight', 848)
  const before = await cachedSaveOf(page, session.user.id)
  await expect(page.getByTestId('guide-card')).toHaveCount(0)
  await page.getByRole('button', { name: '暂停播放' }).click()
  await expect(video).toHaveJSProperty('paused', true)
  await expect(film).toHaveAttribute('data-shot', 'ladder')
  await page.getByRole('button', { name: '继续播放' }).click()
  await expect(video).toHaveJSProperty('paused', false)
  // 媒体时钟独立于页面定时器，定位到真实片段并由播放器自然播完。
  for (const [time, shot] of [
    [3, 'sails'], [5, 'wring'], [8, 'bowl'], [12, 'canal'], [15, 'cart'], [18, 'guard'],
    [22, 'rift'], [25.2, 'answer'], [26.3, 'winch'], [27.4, 'clear'], [31, 'hero'],
    [35, 'armor'], [37, 'archer'], [39, 'arrow'], [40.5, 'pierce'], [43.5, 'flag'],
    [46.2, 'fire'], [48, 'rescue'], [50.6, 'charge'], [53.5, 'sweep'], [56, 'advance'], [58.35, 'title'],
  ] as const) {
    await video.evaluate((el: HTMLVideoElement, target) => { el.currentTime = target }, time)
    await expect(film).toHaveAttribute('data-shot', shot)
  }
  await expect(film).toHaveCount(0)
  await expect(page.getByTestId('guide-narrative')).toContainText('援军守住了车。领队，招募远征队')
  await expect(page.getByTestId('guide-highlight')).toBeVisible()
  await expect(page.getByTestId('gacha-buy-pack_newbie_ten')).toBeEnabled()
  const after = await cachedSaveOf(page, session.user.id)
  expect(after?.tutorial?.openingStep).toBe(1)
  expect(after?.stats?.totalPulls).toBe(0)
  expect(after?.player?.crystals).toBe(before?.player?.crystals)
})

test('跳过只关闭影片，换设备仍在第一步，回看后留在原页', async ({ page, browser }) => {
  const session = await firstVisit(page)
  await page.getByTestId('opening-skip').click()
  await expect(page.getByTestId('guide-card')).toBeVisible()
  expect((await cachedSaveOf(page, session.user.id))?.stats?.totalPulls).toBe(0)
  const other = await browser.newPage()
  try {
    await seedSession(other, await loginAccount(session.user.username))
    await other.goto('/#/')
    await expect(other.getByTestId('guide-card')).toBeVisible()
    await expect(other.getByTestId('opening-film')).toHaveCount(0)
    await other.goto('/#/settings')
    await other.getByRole('button', { name: /查看新手引导/ }).click()
    await other.getByTestId('opening-replay').click()
    await expect(other.getByTestId('opening-film')).toHaveAttribute('data-shot', 'ladder')
    await other.getByTestId('opening-skip').click()
    await expect(other).toHaveURL(/#\/guide$/)
    await expect(other.getByTestId('guide-current-go')).toHaveText('前往招募')
  } finally { await other.close() }
})

test('开场画面加载失败直接交还招募', async ({ page }) => {
  const session = await registerAccount(uniqueUsername('fail'))
  await seedSession(page, session)
  await page.route('**' + OPENING_VIDEO, route => route.abort())
  await page.goto('/#/')
  await expect(page.getByTestId('guide-card')).toBeVisible()
  await expect(page.getByTestId('opening-film')).toHaveCount(0)
  await expect(page.getByTestId('guide-compliance')).toBeEnabled()
})

test('导入的第一步旧档不自动播放', async ({ page }) => {
  await importFixture(page, 'film', () => {}, { openingDone: false, tutorialDone: false })
  await expect(page.getByTestId('guide-card')).toBeVisible()
  await expect(page.getByTestId('opening-film')).toHaveCount(0)
})

for (const active of ['music', 'sfx'] as const) test(`回看只加载启用的 ${active} 分轨，播完回到原页`, async ({ page }) => {
  const downloads: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/audio/opening-')) downloads.push(path)
  })
  await importFixture(page, 'hear', save => {
    save.settings.music = active === 'music'
    save.settings.sfx = active === 'sfx'
  })
  await page.goto('/#/guide')
  await expect(page.getByTestId('opening-replay')).toContainText('回看开场《收帆》 · 60 秒')
  await page.getByTestId('opening-replay').click()
  const film = page.getByTestId('opening-film')
  await expect(film).toHaveAttribute('data-shot', 'ladder')
  const video = film.locator('video')
  await expect(video).toHaveJSProperty('muted', true)
  await video.evaluate((el: HTMLVideoElement) => { el.currentTime = 59 })
  await expect(page.getByTestId('opening-film')).toHaveCount(0)
  await expect(page.getByTestId('opening-replay')).toBeVisible()
  await expect(page).toHaveURL(/#\/guide$/)
  expect(downloads).toEqual([OPENING_AUDIO[active]])
})
