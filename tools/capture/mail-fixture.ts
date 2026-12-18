/** 邮件演示专用的临时服务。所有浏览器 API 请求固定转入本次进程的内存数据库。 */
import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { buildApp } from '../../server/src/app.ts'
import { hashPassword } from '../../server/src/password.ts'
import { ACCOUNT_STORAGE_KEYS } from '../../src/core/config/account.ts'
import { TUTORIAL_MODULES } from '../../src/core/config/tutorial.ts'
import { resourceName } from '../../src/core/config/resources.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { exportSave } from '../../src/core/save/serialize.ts'
import type { MailDraft } from '../../src/core/systems/mail.ts'

export async function mailFixture(page: Page, base: string) {
  const origin = new URL(base)
  if (origin.hostname !== '127.0.0.1' || !origin.port || ['5173', '8787'].includes(origin.port))
    throw Error('邮件验收仅限隔离端口')
  const bundle = buildApp({
    dbPath: ':memory:',
    jwtSecret: randomUUID(),
    accessTokenTtlSec: 900,
    refreshTokenTtlSec: 3600,
    corsOrigins: [origin.origin],
  })
  const password = randomUUID()
  bundle.db
    .prepare('INSERT INTO administrators(id,username,password_hash) VALUES(1,?,?)')
    .run('operator', await hashPassword(password))
  const api = await bundle.app.listen({ host: '127.0.0.1', port: 0 })
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url())
    const response = await route.fetch({ url: api + url.pathname + url.search })
    await route.fulfill({ response })
  })
  async function call(path: string, payload?: unknown, token = '') {
    const res = await fetch(api + '/api/' + path, {
      method: payload ? 'POST' : 'GET',
      headers: {
        ...(payload ? { 'content-type': 'application/json' } : {}),
        authorization: 'Bearer ' + token,
      },
      body: payload ? JSON.stringify(payload) : undefined,
    })
    if (!res.ok) throw Error(path + ' ' + res.status)
    return res.json()
  }
  const { user, refreshToken, accessToken } = await call('auth/register', {
    username: 'qingya',
    password: randomUUID(),
  })
  const save = createNewSave(Date.now())
  save.campaign.clearedStage = 1
  save.player.silver = 50000
  save.player.crystals = 6000
  for (const def of TUTORIAL_MODULES) save.tutorial.modules[def.id] = { started: true, done: true }
  const result = await call(
    'action',
    { actionId: randomUUID(), action: { type: 'save.import', payload: exportSave(save) } },
    accessToken,
  )
  if (!result.ok) throw Error('邮件前置导入失败')
  async function admin() {
    await page.goto(origin.origin + '/admin')
    await page.getByLabel('管理员账号').fill('operator')
    await page.getByLabel('管理口令').fill(password)
    await page.getByRole('button', { name: '登录后台' }).click()
    await page.locator('h1').filter({ hasText: '数据概览' }).waitFor()
  }
  async function player(path = 'mail') {
    await page.addInitScript(
      ({ key, session }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session))
      },
      { key: ACCOUNT_STORAGE_KEYS.SESSION, session: { refreshToken, user } },
    )
    await page.goto(origin.origin + '/#/' + path)
  }
  async function deliver(fields: Partial<MailDraft>) {
    const { token } = await call('admin/login', { username: 'operator', password })
    const draft: MailDraft = {
      title: '补给',
      body: '请查收',
      days: 30,
      scope: 'existing',
      targetId: null,
      rewards: {},
      ...fields,
    }
    const { id, revision } = await call('admin/draft', { id: null, revision: 0, draft }, token)
    const { confirmation } = await call('admin/preview', { id, revision }, token)
    const b = await call('admin/send', { id, confirmation }, token)
    await call('admin/logout', {}, token)
    return b
  }
  async function close() {
    await page.unrouteAll({ behavior: 'wait' })
    await bundle.close()
  }
  return {
    admin,
    player,
    deliver,
    user,
    close,
    playerApi: (path: string, body?: unknown) => call(path, body, accessToken),
  }
}

export async function prepareMailCapture(page: Page, url: string, adminView: boolean) {
  const fixture = await mailFixture(page, url)
  const title = '关隘维护补偿',
    body = '上游闸口已修复。感谢领队耐心等候，请查收本次维护补给。'
  try {
    if (adminView) {
      await fixture.admin()
      await page.getByRole('button', { name: '邮件管理' }).click()
      await page.getByLabel('标题').fill(title)
      await page.getByLabel('正文').fill(body)
      for (const [name, n] of [
        [resourceName('crystals'), '600'],
        [resourceName('silver'), '50000'],
        [resourceName('expBookSmall'), '10'],
      ]) {
        await page.getByRole('button', { name: '添加奖励' }).click()
        await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
        await page.getByLabel(name + '数量').fill(n)
      }
      await page.getByRole('button', { name: '保存草稿' }).click()
      await page.getByRole('status').waitFor()
    } else {
      await fixture.deliver({ title: '启程赠礼', body: '愿旅途顺利。', rewards: { silver: 2000 } })
      await fixture.playerApi('action', { actionId: randomUUID(), action: { type: 'mail.claimAll' } })
      await fixture.deliver({
        title: '荒原之息 · 路线更新',
        body: '第二章路线图已开放，点击远征内的路线图查看到站信息。',
        days: null,
      })
      await fixture.deliver({
        title: '远征队补给',
        body: '补给队带回了新的训练物资，请在出发前领取。',
        days: 1,
        rewards: { items: { expBookSmall: 10, relicStoneTier1: 20 } },
      })
      await fixture.deliver({ title, body, rewards: { crystals: 600, silver: 50000 } })
      await fixture.player()
      await page.getByTestId('mail-dot').waitFor()
      await page.locator('article').nth(3).waitFor()
    }
    await page.waitForLoadState('networkidle')
  } finally {
    await fixture.close()
  }
}
