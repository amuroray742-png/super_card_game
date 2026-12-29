import { test, expect } from '@playwright/test'
import { BATTLE } from '../../src/core/config/economy.ts'
import { GATE_ART, GATE_ULTIMATE_ART, gateMotionPath, gateStancePath } from '../../src/core/config/art.ts'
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

test('第一章实战混编只加载参战图集，第四回合周瑜使用独立立绘与动作', async ({ page }) => {
  const resources = new Set<string>()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => resources.add(new URL(r.url()).pathname))
  await importFixture(page, 'mixedteam', (save) => {
    giveTeam(save, ['zhaoyun', 'zhangfei', 'liguang', 'luban', 'zhouyu', 'wangzhaojun'], 31)
    save.campaign.clearedStage = 30
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/stage/31')
  await page.getByRole('button', { name: '战斗预览', exact: true }).click()
  const stage = page.locator('.gate-stage')
  const canvas = stage.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
  for (const path of [
    GATE_ART.courts,
    GATE_ART.guards,
    GATE_ART.guild,
    GATE_ART.techniques,
    GATE_ULTIMATE_ART.dragon.path,
    GATE_ULTIMATE_ART.falcon.path,
    GATE_ULTIMATE_ART.lute.path,
    GATE_ULTIMATE_ART.fire.path,
    gateMotionPath('fire'),
  ]) {
    expect(resources.has(path), path).toBe(true)
  }
  for (const path of [
    GATE_ART.leap,
    GATE_ART.party,
    GATE_ART.voyagers,
    gateMotionPath('orbit'),
    GATE_ULTIMATE_ART.orbit.path,
    GATE_ULTIMATE_ART.quake.path,
    GATE_ULTIMATE_ART.ink.path,
    GATE_ULTIMATE_ART.scroll.path,
  ]) {
    expect(resources.has(path), path).toBe(false)
  }
  await stage.locator('.track-tick').nth(3).click({ force: true })
  await expect(canvas).toHaveAttribute('data-intro', 'zhouyu')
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

test('第二队从八阵图开始连放六人特写，结束后保留原编队', async ({ page }) => {
  test.setTimeout(45000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { accountId } = await importFixture(page, 'secondteam', (save) => giveTeam(save, ['libai'], 1))
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  const button = page.getByTestId('gate-demo-techniques')
  await expect(button).toBeVisible()
  const before = await cachedSaveOf(page, accountId)
  expect(before?.team?.slots[0]).toBe('libai')
  await button.click()
  const canvas = page.locator('.gate-stage .battle-canvas')
  await expect(canvas).toHaveAttribute('data-intro', 'zhugeliang')
  const seen = new Set<string>()
  await expect
    .poll(
      async () => {
        const id = await canvas.getAttribute('data-intro')
        if (id) seen.add(id)
        return [...seen].sort()
      },
      { timeout: 22000, intervals: [65] },
    )
    .toEqual([...BATTLE.GATE_TECHNIQUE_DEMO.ids].sort())
  await page.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  expect((await cachedSaveOf(page, accountId))?.team).toEqual(before?.team)
  expect(errors).toEqual([])
})

test('齐射按队友的实伤显示三连击，缺少个别动作仍可播放和回跳', async ({ page }) => {
  const errors: string[] = []
  const requests = new Set<string>()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => requests.add(new URL(r.url()).pathname))
  await page.route('**' + gateMotionPath('route'), (route) => route.abort())
  await importFixture(page, 'gatevolley', (save) => giveTeam(save, ['libai'], 1))
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  const button = page.getByTestId('gate-demo-voyage')
  await expect(button).toContainText('伊丽莎白一世')
  await button.click()
  const canvas = page.locator('.gate-stage .battle-canvas')
  await expect(canvas).toHaveAttribute('data-intro', 'zhangqian')
  expect(requests.has(gateMotionPath('route'))).toBe(true)
  expect(requests.has(gateMotionPath('fleet'))).toBe(true)
  expect(requests.has(gateMotionPath('salvo'))).toBe(false)
  expect(requests.has(GATE_ULTIMATE_ART.salvo.path)).toBe(false)
  await page.waitForSelector('.gate-stage .battle-canvas[data-combo="3"]', { timeout: 15000 })
  await page.getByTestId('battle-replay').click()
  await expect(canvas).not.toHaveAttribute('data-combo', /.+/)
  await page.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  expect(errors).toEqual([])
})

test('第八队可选从入场开始，默认从最先放终结技的韩非开始。班超与李靖合围时才播放双人特写', async ({ page }) => {
  test.setTimeout(60_000)
  const requests = new Set<string>()
  const errors: string[] = []
  page.on('request', (r) => requests.add(new URL(r.url()).pathname))
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**' + gateStancePath('statute'), (route) => route.abort())
  await importFixture(page, 'gateduet', (save) => giveTeam(save, ['libai'], 1))
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  const opening = page.getByTestId('gate-from-opening')
  const button = page.getByTestId('gate-demo-ambush')
  const canvas = page.locator('.gate-stage .battle-canvas')
  await opening.check()
  await button.click()
  await expect(canvas).toHaveAttribute('data-round', '1')
  await expect(canvas).toHaveAttribute('data-renderer', /^(webgl|layers)$/)
  expect(requests.has(gateStancePath('mirror'))).toBe(true)
  expect(requests.has(gateStancePath('statute'))).toBe(true)
  expect(requests.has(gateStancePath('ox'))).toBe(false)
  await page.getByTestId('gate-close').click()
  await opening.uncheck()
  await button.click()
  await expect(canvas).toHaveAttribute('data-intro', 'hanfei')
  await page.waitForSelector('.gate-stage .battle-canvas[data-duo="true"][data-bond="合围"]', {
    timeout: 30000,
  })
  await page.getByTestId('battle-replay').click()
  await expect(canvas).not.toHaveAttribute('data-bond', /.+/)
  await expect(canvas).toHaveAttribute('data-intro', 'hanfei')
  await page.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  expect(errors).toEqual([])
})

test('第二队动作图集缺失时仍可看立绘和基础动作', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**' + GATE_ART.techniques, (r) => r.abort())
  await importFixture(page, 'gateframes', (save) => giveTeam(save, ['libai'], 1))
  await page.goto('/#/settings')
  const missing = page.waitForEvent(
    'requestfailed',
    (req) => new URL(req.url()).pathname === GATE_ART.techniques,
  )
  await page.getByTestId('gate-demo-techniques').click()
  await missing
  const canvas = page.locator('.gate-stage .battle-canvas')
  await expect(canvas).toHaveAttribute('data-intro', 'luban', { timeout: 10000 })
  await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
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

test('雷壑首领试映从蓄力切到狂暴，跳回合重现旧形态，退场后才显示结果', async ({ page }) => {
  test.setTimeout(50000)
  const errors: string[] = []
  const resources = new Set<string>()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => resources.add(new URL(r.url()).pathname))
  const { accountId } = await importFixture(page, 'stormboss', (save) => {
    giveTeam(save, ['libai'], 1)
    save.settings.speed = 8
    save.settings.skipAnim = true
  })
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  await page.getByTestId('gate-boss-124').click()
  const screen = page.locator('.gate-stage')
  const canvas = screen.locator('.battle-canvas')
  const phase = (name: string) => expect(canvas).toHaveAttribute('data-boss-phase', name, { timeout: 12000 })
  await phase('arrival')
  expect(resources.has(GATE_ART.ravine)).toBe(true)
  expect(resources.has(GATE_ART.thunder)).toBe(true)
  expect(resources.has(GATE_ART.fracture)).toBe(false)
  await expect(canvas).toHaveAttribute('data-speed', '1')
  await phase('charge')
  await phase('enrage')
  await screen.getByTestId('battle-play').click()
  await expect(canvas).toHaveAttribute('data-enraged', 'true')
  await screen.locator('.track-tick').nth(1).click({ force: true })
  await expect(canvas).toHaveAttribute('data-enraged', 'false')
  await phase('charge')
  await screen.locator('.track-tick').nth(2).click({ force: true })
  await expect(canvas).toHaveAttribute('data-enraged', 'true')
  await screen.getByTestId('battle-play').click()
  await phase('release')
  await phase('fall')
  await expect(page.locator('.result-panel')).toHaveCount(0)
  await expect(page.locator('.result-panel')).toBeVisible({ timeout: 12000 })
  await page.getByTestId('battle-replay').click()
  await phase('arrival')
  await expect(canvas).toHaveAttribute('data-enraged', 'false')
  const save = await cachedSaveOf(page, accountId)
  expect(save?.settings).toMatchObject({ speed: 8, skipAnim: true })
  expect(save?.team?.slots[0]).toBe('libai')
  expect(errors).toEqual([])
})

test('荒原巨影缺少补帧时仍能架盾、破盾和结算', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**' + GATE_ART.fracture, (r) => r.abort())
  await importFixture(page, 'giantboss', (save) => giveTeam(save, ['libai'], 1))
  await page.goto('/#/settings')
  const missing = page.waitForEvent(
    'requestfailed',
    (req) => new URL(req.url()).pathname === GATE_ART.fracture,
  )
  await page.getByTestId('gate-boss-31').click()
  await missing
  const canvas = page.locator('.gate-stage .battle-canvas')
  await expect(canvas).toHaveAttribute('data-boss-phase', 'guard')
  await expect(canvas).toHaveAttribute('data-boss-phase', 'break', { timeout: 8500 })
  await page.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
  expect(errors).toEqual([])
})

for (const { stage, scene, atlas, phase, text } of [
  { stage: 62, scene: GATE_ART.dunes, atlas: GATE_ART.mirage, phase: 'summon', text: '蜃楼幻身' },
  { stage: 93, scene: GATE_ART.harbor, atlas: GATE_ART.sovereign, phase: 'regen', text: '再生' },
  { stage: 155, scene: GATE_ART.grove, atlas: GATE_ART.guardian, phase: 'thorns', text: '反伤' },
  { stage: 186, scene: GATE_ART.foundry, atlas: GATE_ART.molten, phase: 'armor', text: '重甲挡下' },
  { stage: 217, scene: GATE_ART.snowfield, atlas: GATE_ART.rime, phase: 'eased', text: '冰甲碎裂' },
  { stage: 248, scene: GATE_ART.reverie, atlas: GATE_ART.weaver, phase: 'summon', text: '织梦丝影' },
  { stage: 279, scene: GATE_ART.chasm, atlas: GATE_ART.watcher, phase: 'gaze', text: '沉渊凝视' },
]) {
  test('第 ' + stage + ' 关试映按战报播放首领机制，跳回合能还原', async ({ page }) => {
    const resources = new Set<string>()
    const errors: string[] = []
    page.on('request', (r) => resources.add(new URL(r.url()).pathname))
    page.on('pageerror', (e) => errors.push(e.message))
    await importFixture(page, 'trial' + stage, (save) => giveTeam(save, ['libai'], 1))
    await page.setViewportSize({ width: 360, height: 640 })
    await page.goto('/#/settings')
    await page.getByTestId('gate-boss-' + stage).click()
    const screen = page.locator('.gate-stage')
    const canvas = screen.locator('.battle-canvas')
    await expect(canvas).toHaveAttribute('data-boss-phase', 'arrival')
    expect(resources.has(scene)).toBe(true)
    expect(resources.has(atlas)).toBe(true)
    expect(resources.has(GATE_ART.echoes)).toBe(stage === 62)
    expect(resources.has(GATE_ART.phantoms)).toBe(stage === 248)
    expect(resources.has(GATE_ART.wilds)).toBe(false)
    await expect(canvas).toHaveAttribute('data-visible-units', '7')
    const summonAt = stage === 248 ? 4 : 3
    if (phase === 'summon')
      await screen
        .locator('.track-tick')
        .nth(summonAt - 1)
        .click({ force: true })
    if (phase === 'gaze') {
      await screen.locator('.track-tick').nth(1).click({ force: true })
      await expect(canvas).toHaveAttribute('data-boss-phase', 'charge')
      await screen.locator('.track-tick').nth(2).click({ force: true })
      await expect(canvas).toHaveAttribute('data-boss-phase', 'release', { timeout: 12000 })
    }
    await expect(canvas).toHaveAttribute('data-boss-phase', phase, { timeout: 14000 })
    if (phase === 'thorns') await expect(canvas).toHaveAttribute('data-impact', 'thorns')
    if (phase === 'armor') expect(resources.has(GATE_ART.frontier)).toBe(false)
    await screen.getByTestId('battle-play').click()
    if (phase === 'summon') {
      await screen.locator('.track-tick').nth(summonAt).click({ force: true })
      await expect(canvas).toHaveAttribute('data-visible-units', '9')
    }
    await screen.getByText('战报', { exact: true }).click()
    await expect(page.getByTestId('battle-log-list')).toContainText(text)
    await screen.getByText('关闭', { exact: true }).click()
    const early = phase === 'armor' || phase === 'eased'
    await screen.locator('.track-tick').nth(early ? 0 : 1).click({ force: true })
    await expect(canvas).toHaveAttribute('data-visible-units', '7')
    await expect(canvas).toHaveAttribute('data-boss-phase', phase === 'gaze' ? 'charge' : early ? 'arrival' : 'idle')
    if (phase === 'gaze') await expect(canvas).toHaveAttribute('data-enraged', 'false')
    if (phase !== 'summon' && phase !== 'regen') {
      await screen.locator('.track-tick').last().click({ force: true })
      // 狂暴可能发生在第 2 至 4 回合末，末回合才能稳定看到变身后的形态。
      if (phase === 'gaze') await expect(canvas).toHaveAttribute('data-enraged', 'true')
      await screen.getByTestId('battle-play').click()
      await expect(canvas).toHaveAttribute('data-boss-phase', 'fall', { timeout: 14000 })
      await expect(page.locator('.result-panel')).toHaveCount(0)
      // 首领倒下后还要播完本回合其余行动，再进入全队庆祝。
      await page.waitForSelector('.gate-stage canvas[data-victory]', { timeout: 12000 })
      await expect(page.locator('.result-panel')).toHaveCount(0)
    } else await screen.getByTestId('battle-skip').click()
    await expect(page.locator('.result-panel')).toBeVisible()
    expect(errors).toEqual([])
  })
}
test('星陨幻象在低内存分层画面起盾、破盾、回跳、击破，重播后仍复用同一份战报', async ({ page }) => {
  const paths = new Set<string>()
  page.on('request', (r) => paths.add(new URL(r.url()).pathname))
  await page.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { value: 2 }))
  await importFixture(page, 'starward', (save) => giveTeam(save, ['libai'], 1))
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/#/settings')
  await page.getByTestId('gate-boss-310').click()
  const screen = page.locator('.gate-stage')
  const canvas = screen.locator('.battle-canvas')
  await expect(canvas).toHaveAttribute('data-renderer', 'layers')
  await expect(canvas).toHaveAttribute('data-boss-phase', 'arrival')
  expect(await canvas.evaluate((el) => (el as HTMLCanvasElement).width / el.clientWidth)).toBeLessThanOrEqual(
    1.5,
  )
  expect(paths.has(GATE_ART.empyrean)).toBe(true)
  expect(paths.has(GATE_ART.starfall)).toBe(true)
  expect(paths.has(GATE_ART.stardust) || paths.has(GATE_ART.fracture)).toBe(false)
  expect([...paths].some((path) => path.includes('gate-world-'))).toBe(false)
  const length = await canvas.getAttribute('data-duration')
  await expect(canvas).toHaveAttribute('data-boss-phase', 'guard')
  const ticks = screen.locator('.track-tick')
  await ticks.nth(2).click({ force: true })
  await expect(canvas).toHaveAttribute('data-boss-phase', 'break', { timeout: 14000 })
  await screen.getByTestId('battle-play').click()
  await ticks.nth(1).click({ force: true })
  await expect(canvas).toHaveAttribute('data-boss-phase', 'guard')
  await ticks.last().click({ force: true })
  await expect(canvas).toHaveAttribute('data-boss-phase', 'idle')
  await screen.getByTestId('battle-play').click()
  await expect(canvas).toHaveAttribute('data-boss-phase', 'fall', { timeout: 12000 })
  await expect(page.locator('.result-panel')).toHaveCount(0)
  await screen.getByTestId('battle-replay').click()
  await expect(canvas).toHaveAttribute('data-boss-phase', 'arrival')
  await expect(canvas).toHaveAttribute('data-duration', length!)
  await screen.getByText('×8', { exact: true }).click()
  await screen.getByTestId('battle-skip').click()
  await expect(page.locator('.result-panel')).toBeVisible()
})

for (const { stage, scene, atlas, foes } of [
  { stage: 62, scene: GATE_ART.dunes, atlas: GATE_ART.mirage, foes: GATE_ART.echoes },
  { stage: 93, scene: GATE_ART.harbor, atlas: GATE_ART.sovereign, foes: GATE_ART.echoes },
  { stage: 124, scene: GATE_ART.ravine, atlas: GATE_ART.thunder, foes: GATE_ART.wilds },
  { stage: 155, scene: GATE_ART.grove, atlas: GATE_ART.guardian, foes: GATE_ART.wilds },
  { stage: 186, scene: GATE_ART.foundry, atlas: GATE_ART.molten, foes: GATE_ART.frontier },
  { stage: 217, scene: GATE_ART.snowfield, atlas: GATE_ART.rime, foes: GATE_ART.frontier },
  { stage: 248, scene: GATE_ART.reverie, atlas: GATE_ART.weaver, foes: GATE_ART.phantoms },
  { stage: 279, scene: GATE_ART.chasm, atlas: GATE_ART.watcher, foes: GATE_ART.phantoms },
  { stage: 310, scene: GATE_ART.starfall, atlas: GATE_ART.empyrean, foes: GATE_ART.stardust },
]) {
  test('第 ' + (stage - 1) + ' 关玩家编队预览和手动挑战均使用本章像素战场', async ({ page }) => {
    const resources = new Set<string>()
    page.on('request', (r) => resources.add(new URL(r.url()).pathname))
    await importFixture(page, 'field' + stage, (save) => {
      giveTeam(save, ['libai', 'zhaoyun', 'zhangfei'], 120)
      save.campaign.clearedStage = stage - 2
    })
    await page.goto('/#/stage/' + (stage - 1))
    await page.getByRole('button', { name: '战斗预览', exact: true }).click()
    const canvas = page.locator('.gate-stage .battle-canvas')
    await expect(canvas).toHaveAttribute('data-renderer', /webgl|layers/)
    expect(resources.has(scene)).toBe(true)
    expect(resources.has(foes)).toBe(true)
    expect(resources.has(atlas)).toBe(false)
    await page.getByTestId('gate-close').click()
    await expect(canvas).toHaveCount(0)
    const { replay } = await waitForAction(page, 'campaign.challenge', {
      trigger: () => page.getByTestId('stage-challenge').click(),
    })
    await expect(canvas).toHaveAttribute('data-visible-units', String(replay?.roster.length))
    await page.getByTestId('battle-skip').click()
    await expect(page.getByTestId('challenge-replay').locator('.result-panel')).toBeVisible()
  })
}

for (const [stage, mechanic, counter] of [
  [124, 'enrage'],
  [155, 'thorns'],
  [186, 'armor'],
  [217, 'armor', '标定流克制首领'],
  [248, 'summon'],
  [279, 'enrage'],
  [310, 'shieldPhase'],
] as const) {
  test('第 ' + stage + ' 关用玩家编队进入首领战场，关卡预览和手动挑战都能结算', async ({ page }) => {
    await importFixture(page, 'bosslive' + stage, (save) => {
      giveTeam(save, ['libai', counter ? 'zhangliang' : 'zhaoyun', 'zhangfei'], stage >= 248 ? 210 : 150)
      save.campaign.clearedStage = stage - 1
    })
    await page.goto('/#/stage/' + stage)
    if (counter) await expect(page.getByTestId('stage-counter')).toContainText(counter)
    await page.getByRole('button', { name: '战斗预览', exact: true }).click()
    const canvas = page.locator('.gate-stage .battle-canvas')
    await expect(canvas).toHaveAttribute('data-visible-units', '4')
    await page.getByTestId('gate-close').click()
    await expect(canvas).toHaveCount(0)
    const { replay } = await waitForAction(page, 'campaign.challenge', {
      trigger: () => page.getByTestId('stage-challenge').click(),
    })
    expect(replay?.roster.some((u) => u.mechanic === mechanic)).toBe(true)
    if (mechanic === 'thorns') expect(replay?.log.some((e) => e.bossCue === 'thorns')).toBe(true)
    if (stage === 248) expect(replay?.log.filter((e) => e.kind === 'summon' && e.round === 4)).toHaveLength(2)
    if (stage === 279)
      expect(replay?.log.some((e) => e.bossCue === 'release' && e.hits?.[0]?.scope === 'allEnemies')).toBe(
        true,
      )
    if (mechanic === 'armor') {
      expect(replay?.log.some((e) => e.guarded && e.amount > 0)).toBe(true)
      expect(replay?.log.some((e) => e.bossCue === 'eased')).toBe(!!counter)
    }
    await expect(canvas).toHaveAttribute('data-visible-units', '4')
    await page.getByTestId('battle-skip').click()
    await expect(page.getByTestId('challenge-replay').locator('.result-panel')).toBeVisible()
  })
}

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
