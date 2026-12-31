import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { buildApp } from '../../server/src/app.ts'
import { loadConfig } from '../../server/src/config.ts'
import { issueInvites } from '../../server/src/invites.ts'
import { ACCOUNT_STORAGE_KEYS } from '../../src/core/config/account.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { serializePublicSave } from '../../src/core/save/serialize.ts'
import { assertSafeOrigin } from '../../tools/capture/origin-guard.ts'

// 与邮件用例一致，页面仍走同源 API，只有隔离测试的请求转入本轮专用内存库。
for (const registration of ['open', 'invite', 'closed'] as const) {
  test(registration === 'closed' ? '测试服暂停注册，已有账号仍能登录' : registration + ' 注册不读、不覆盖、不标记本地旧档，刷新后仍无导入入口', async ({ page, baseURL }) => {
    assertSafeOrigin(baseURL!)
    const config = loadConfig({ NODE_ENV: 'production', SGW_DB_PATH: ':memory:', SGW_JWT_SECRET: randomUUID(),
      SGW_REGISTRATION: registration }, [])
    const bundle = buildApp(config)
    try {
      const api = await bundle.app.listen({ host: '127.0.0.1', port: 0 })
      const requests: string[] = []
      await page.route('**/api/**', async route => {
        const request = route.request()
        const url = new URL(request.url())
        if (url.pathname === '/api/action') requests.push(request.postDataJSON().action.type)
        await route.fulfill({ response: await route.fetch({ url: api + url.pathname + url.search }) })
      })
      const legacy = serializePublicSave(createNewSave(Date.now(), 42))
      const slot = ACCOUNT_STORAGE_KEYS.SAVE_SLOT_PREFIX + ACCOUNT_STORAGE_KEYS.LEGACY_SAVE_SLOT
      if (process.env.VITE_PUBLIC_TEST === '1') {
        await page.addInitScript(key => localStorage.setItem(key, '/obsolete'), ACCOUNT_STORAGE_KEYS.API_BASE)
      }
      await page.goto('/#/login')
      if (process.env.VITE_PUBLIC_TEST === '1') {
        await expect(page.locator('.login-title')).toBeVisible()
        await expect(page.locator('.addr-edit-toggle')).toHaveCount(0)
      }
      if (registration === 'closed') {
        await expect(page.getByText(/本轮注册已关闭/)).toBeVisible()
        await expect(page.getByRole('button', { name: '注册', exact: true })).toBeDisabled()
        await expect(page.getByRole('button', { name: '登录', exact: true }).last()).toBeEnabled()
        return
      }
      await page.evaluate(({ slot, legacy }) => localStorage.setItem(slot, legacy), { slot, legacy })
      await page.getByRole('button', { name: '注册', exact: true }).click()
      await page.getByLabel('用户名').fill('participant')
      await page.getByLabel('口令').fill(randomUUID())
      const input = page.getByLabel('邀请码')
      if (registration === 'invite') {
        await input.fill('invalid')
        await page.getByRole('button', { name: '注册并进入' }).click()
        await expect(page.getByText(/邀请码无效/)).toBeVisible()
        await input.fill(issueInvites(bundle.db, 1, Date.now()).codes[0])
      } else {
        await expect(page.getByText(/公开测试/)).toBeVisible()
        await expect(input).toHaveCount(0)
      }
      const register = page.waitForRequest(req => new URL(req.url()).pathname === '/api/auth/register')
      await page.getByRole('button', { name: '注册并进入' }).click()
      const payload = (await register).postDataJSON()
      if (registration === 'open') expect(payload).not.toHaveProperty('inviteCode')
      await expect(page).toHaveURL(/#\/gacha/)
      expect(requests).toContain('save.create')
      expect(requests).not.toContain('save.import')
      await page.goto('/#/settings')
      await expect(page.getByText(/本轮测试仅支持新档/)).toBeVisible()
      await page.reload()
      await expect(page.getByText(/本轮测试仅支持新档/)).toBeVisible()
      await expect(page.getByPlaceholder('粘贴存档串')).toHaveCount(0)
      if (process.env.VITE_PUBLIC_TEST === '1') await expect(page.locator('.addr-input')).toHaveCount(0)
      expect(await page.evaluate(key => localStorage.getItem(key), slot)).toBe(legacy)
      expect(await page.evaluate(key => localStorage.getItem(key), ACCOUNT_STORAGE_KEYS.LEGACY_MIGRATED)).toBeNull()
    } finally {
      await page.unrouteAll({ behavior: 'wait' })
      await bundle.close()
    }
  })
}
