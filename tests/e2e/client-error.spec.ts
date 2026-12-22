import { test, expect } from '@playwright/test'
import { E2E_API_BASE, seedApiBase } from './helpers'

test('页面异常自动上报到后端，同一错误只报一次', async ({ page }) => {
  await seedApiBase(page)
  const sent: { kind: string; message: string; route: string }[] = []
  page.on('request', (r) => {
    if (r.url() === `${E2E_API_BASE}/api/client-error` && r.method() === 'POST') sent.push(r.postDataJSON())
  })
  await page.goto('/#/login')
  await expect(page.locator('.login-title')).toBeVisible()
  const response = page.waitForResponse((r) => r.url().endsWith('/api/client-error') && r.request().method() === 'POST')
  await page.evaluate(() => {
    const fail = () => { throw new Error('e2e-probe') }
    setTimeout(fail)
    setTimeout(fail)
  })
  expect((await response).status()).toBe(204)
  await page.waitForTimeout(300)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ kind: 'error', message: 'Error: e2e-probe', route: '/login' })
})
