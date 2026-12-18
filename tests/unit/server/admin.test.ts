import { afterEach, beforeEach, expect, it } from 'vitest'
import { setupMail } from './mail-fixture.ts'
import { parseDraft, MAIL_KEYS, attachments, mailRewards } from '../../../src/core/systems/mail.ts'
import { HEROES } from '../../../src/core/config/heroes/index.ts'
import { ITEM_IDS } from '../../../src/core/config/items.ts'

let env: Awaited<ReturnType<typeof setupMail>>
beforeEach(async () => {
  env = await setupMail()
})
afterEach(async () => {
  await env.close()
})
it('独立身份，不接受玩家 JWT，注销和更换管理员使旧口令会话失效', async () => {
  const { token } = await env.player('operator')
  await env.call('admin/overview', token, undefined, 401)
  await env.call('admin/send', token, {}, 401)
  await env.call('save', env.admin, undefined, 401)
  await env.ops('logout', {})
  await env.ops('overview', undefined, 401)
  const other = await env.call('admin/login', '', { username: 'operator', password: env.password })
  env.db.exec('UPDATE administrators SET revision=revision+1')
  await env.call('admin/overview', other.token, undefined, 401)
})
it('草稿检查所有资源、数量和范围，按 ID 或账号只返回必要的资料', async () => {
  const { id } = await env.player('alpha')
  const byId = await env.ops('player', { id })
  expect(byId).toEqual(await env.ops('player', { username: 'ALPHA' }))
  expect(byId.stage).toBe(1)
  expect(Object.keys(byId).sort()).toEqual(['createdAt', 'id', 'lastLogin', 'stage', 'username'])
  const { batch } = await env.plan({ rewards: mailRewards(MAIL_KEYS.map((key) => ({ key, amount: 5 }))) })
  expect(attachments(batch.draft.rewards)).toHaveLength(2 + HEROES.length + ITEM_IDS.length)
  for (const rewards of [
    { silver: -1 },
    { silver: 0 },
    { silver: 1.5 },
    { crystals: '7' },
    { silver: 2 ** 53 },
    { heroes: ['test'] },
    { relics: [] },
    { items: { medals: 1 } },
    { shards: { unknown: 1 } },
    { items: [] },
    null,
  ]) {
    await env.ops('draft', { id: null, revision: 0, draft: { ...batch.draft, rewards } }, 400)
  }
  for (const fields of [
    { title: '  ' },
    { days: 4 },
    { targetId: id },
    { scope: 'player', targetId: 0 },
    { scope: 'everyone' },
  ])
    expect(parseDraft({ ...batch.draft, ...fields })).toBeNull()
})
it('名单或内容变化后必须重新预览，重试只投递一次，历史不可修改', async () => {
  const a = await env.player('alpha')
  const b = await env.player('beta', 'new')
  const { batch, confirm, preview } = await env.plan()
  expect(preview.count).toBe(1)
  env.db.prepare('DELETE FROM users WHERE id=?').run(a.id)
  await env.action(b.token, { type: 'save.create' })
  await env.ops('send', confirm, 409)
  const again = await env.ops('preview', { id: batch.id, revision: 1 })
  await env.ops('draft', { ...batch, draft: { ...batch.draft, title: '已更新' } })
  await env.ops('send', { ...confirm, confirmation: again.confirmation }, 409)
  const final = await env.ops('preview', { id: batch.id, revision: 2 })
  const request = { ...confirm, confirmation: final.confirmation }
  const first = await env.ops('send', request)
  expect((await env.ops('send', request)).id).toBe(first.id)
  await env.ops('draft', { ...batch, revision: 2 }, 409)
  const summary = await env.overview()
  expect(summary.batches[0].stats.delivered).toBe(1)
  expect(summary.batches[0].draft.title).toBe('已更新')
  expect(summary.audit.filter((a) => a.event === '确认投递')).toHaveLength(1)
})
it('新档、导入、截止边界与定向投递分开，清除同名旧账号不会转交旧信', async () => {
  const a = await env.player('alpha', 'create')
  const direct = await env.send({ scope: 'player', targetId: a.id })
  const current = await env.send()
  const future = await env.send({ scope: 'future', days: 1 })
  const permanent = await env.send({ scope: 'future', days: null, rewards: {} })
  await env.player('beta')
  env.db.prepare('DELETE FROM users WHERE id=?').run(a.id)
  env.db.prepare('UPDATE mail_batches SET expires_at=? WHERE id=?').run(Date.now(), future.id)
  const other = await env.player('alpha', 'create')
  expect(other.id).not.toBe(a.id)
  expect(env.db.prepare('SELECT batch_id FROM mail_deliveries WHERE user_id=?').all(other.id)).toEqual([
    { batch_id: permanent.id },
  ])
  const { batches } = await env.overview()
  expect(
    [direct, current, future, permanent].map((b) => batches.find((x) => x.id === b.id)!.stats.delivered),
  ).toEqual([1, 1, 2, 3])
})
