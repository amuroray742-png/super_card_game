import type { Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { GATE_BOSS_DEMOS } from '../../src/core/config/art.ts'

/** 仅由 screenshot.ts 的隔离上下文调用。每次切速都重播同一场，避免短局提前退出。 */
export async function measureGate(page: Page, base: string, out: string, lowMemory: boolean) {
  if (lowMemory)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'deviceMemory', { value: 2 })
    })
  await page.goto(base + '/#/settings')
  const canvas = page.locator('.gate-stage .battle-canvas')
  const results = []
  for (const { stage } of GATE_BOSS_DEMOS) {
    const button = page.getByTestId('gate-boss-' + stage)
    await button.waitFor({ state: 'visible' })
    const start = await button.evaluate((el) => {
      const now = performance.now()
      if (!(el instanceof HTMLButtonElement)) throw Error('未找到首领试映按钮')
      el.click()
      return now
    })
    await page.locator('.gate-stage [data-renderer="layers"],.gate-stage [data-renderer="webgl"]').waitFor()
    const ready = Math.round((await page.evaluate(() => performance.now())) - start)
    for (const speed of [1, 4, 8]) {
      await page
        .locator('.gate-stage .speeds')
        .getByText('×' + speed, { exact: true })
        .click()
      await page.getByTestId('battle-replay').click()
      const sample = await canvas.evaluate(async (el) => {
        let last = await new Promise<number>((resolve) => requestAnimationFrame(resolve))
        const start = last
        const delta: number[] = []
        const progress = el.dataset.progress
        while (last - start < 1100) {
          const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve))
          delta.push(now - last)
          last = now
        }
        if (!el.isConnected || el.dataset.progress === progress) throw Error('试映未推进')
        delta.sort((a, b) => a - b)
        return {
          renderer: el.dataset.renderer,
          fps: Math.round((delta.length * 10000) / (last - start)) / 10,
          p95Ms: Math.round(delta[Math.ceil(delta.length * 0.95) - 1] * 10) / 10,
        }
      })
      results.push({ stage, speed, ready, ...sample })
    }
    if (stage === GATE_BOSS_DEMOS.at(-1)!.stage) await page.screenshot({ path: out })
    await page.getByTestId('gate-close').click()
    await canvas.waitFor({ state: 'detached' })
  }
  console.table(results)
  writeFileSync(out + '.json', JSON.stringify(results, null, 2))
}
