import { beforeEach, afterEach, it, expect } from 'vitest'
import { setupMail } from './mail-fixture.ts'
import { HEROES } from '../../../src/core/config/heroes/index.ts'
import { MAIL } from '../../../src/core/config/economy.ts'
import { readSave } from '../../../server/src/game/repo.ts'
import { inbox } from '../../../server/src/game/inbox.ts'
import type { SaveData } from '../../../src/core/model/types.ts'
import type { Inbox } from '../../../src/core/systems/mail.ts'

let env: Awaited<ReturnType<typeof setupMail>>
beforeEach(async () => {
  env = await setupMail()
})
afterEach(async () => {
  await env.close()
})
const list = (token: string) => env.call('mail', token) as Promise<Inbox>
const save = (id: number) => JSON.parse(readSave(env.db, id)!.payload) as SaveData
const claim = (id: number) => ({ type: 'mail.claim', id })
const all = { type: 'mail.claimAll' }
it('开场可收信，服务端在通过前拒绝阅读和领取，玩家不能伪造附件或领取他人的定向邮件', async () => {
  const a = await env.player('alice', 'create'),
    b = await env.player('bob')
  const mail = await env.send({ scope: 'player', targetId: a.id })
  await env.call('mail', a.token, undefined, 403)
  await env.call('mail', a.token, { type: 'read', id: mail.id }, 403)
  expect((await env.action(a.token, all)).code).toBe('TUTORIAL_RESTRICTED')
  expect((await list(b.token)).letters).toEqual([])
  expect((await env.action(b.token, claim(mail.id))).code).toBe('MAIL_UNAVAILABLE')
  await env.call('mail', b.token, { type: 'delete', id: mail.id }, 404)
  await env.action(b.token, { ...claim(mail.id), rewards: { silver: 999 } }, 'tamper-1', 400)
  await env.action(b.token, { ...all, userId: a.id }, 'tamper-2', 400)
})
it('并发单领、全部领取、同一动作重放及长时间后重试只发一次，余额和附件逐项一致', async () => {
  const { id, token } = await env.player('alice')
  const second = (await env.call('auth/login', '', { username: 'alice', password: env.password })).accessToken
  const hero = HEROES[0].id
  const rewards = {
    silver: 19,
    crystals: 23,
    items: { expBookLarge: 7, skillMatGold: 15, relicStoneTier1: 9 },
    shards: { [hero]: 5 },
  }
  const before = save(id)
  const a = await env.send({ rewards })
  const b = await env.send({ rewards })
  expect(save(id)).toEqual(before)
  const [one, batch, retry] = await Promise.all([
    env.action(token, claim(a.id), 'once-1'),
    env.action(second, all, 'whole-1'),
    env.action(token, claim(a.id), 'once-1'),
  ])
  expect(one.ok).toBe(true)
  expect(retry.replayed).toBe(true)
  expect(batch.result.ids).toEqual([b.id])
  expect(one.result.rewards).toEqual(rewards)
  const after = save(id)
  expect(after.player.silver - before.player.silver).toBe(38)
  expect(after.player.crystals - before.player.crystals).toBe(46)
  expect(after.player.shards[hero] - (before.player.shards[hero] ?? 0)).toBe(10)
  expect(after.items.expBookLarge - before.items.expBookLarge).toBe(14)
  expect(after.items.skillMatGold - before.items.skillMatGold).toBe(30)
  expect(after.items.relicStoneTier1 - before.items.relicStoneTier1).toBe(18)
  expect(batch.result.balances.silver).toBe(after.player.silver)
  expect((await env.action(token, all)).ok).toBe(false)
  env.db.prepare('UPDATE action_log SET created_at=0 WHERE action_id=?').run('once-1')
  expect((await env.action(token, claim(a.id), 'once-1')).code).toBe('ACTION_REPLAY_EXPIRED')
  expect((await env.overview()).batches.every((b) => b.stats.claimed === 1 && b.stats.read === 1)).toBe(true)
})
it('阅读、全部领取、删除和清理互相独立，保护未读公告，保留重置前的领取凭证', async () => {
  const { id, token } = await env.player('alice')
  const note = await env.send({ rewards: {} })
  const reward = await env.send({ scope: 'future', days: null })
  await env.send({ scope: 'future', days: null })
  await env.call('mail', token, { type: 'read', id: reward.id })
  expect((await env.call('mail/badge', token)).pending).toBe(2)
  await env.call('mail', token, { type: 'delete', id: reward.id }, 409)
  expect((await env.call('mail', token, { type: 'clean' })).letters).toHaveLength(3)
  const got = await env.action(token, all)
  expect(got.result.rewards).toEqual({ silver: 18 })
  expect((await env.call('mail/badge', token)).pending).toBe(0)
  expect((await env.call('mail', token, { type: 'clean' })).letters).toEqual([
    expect.objectContaining({ id: note.id, readAt: null }),
  ])
  await env.call('mail', token, { type: 'delete', id: note.id })
  const pending = await env.send({ scope: 'future', days: null })
  expect((await env.action(token, { type: 'save.reset' })).ok).toBe(true)
  expect(inbox(env.db, id, Date.now()).letters.map((l) => l.id)).toEqual([pending.id])
  expect(
    env.db
      .prepare('SELECT count(*) AS n FROM mail_deliveries WHERE user_id=? AND claimed_at IS NOT NULL')
      .get(id)?.n,
  ).toBe(2)
})
it('截止瞬间拒领，7 天或 30 天到点消失，保留凭证', async () => {
  const { id, token } = await env.player('alice')
  const a = await env.send()
  const b = await env.send()
  await env.action(token, claim(b.id))
  const t = Date.now()
  env.db.prepare('UPDATE mail_batches SET expires_at=? WHERE id=?').run(t, a.id)
  env.db.prepare('UPDATE mail_deliveries SET claimed_at=? WHERE batch_id=?').run(t, b.id)
  expect((await env.action(token, claim(a.id))).ok).toBe(false)
  expect(inbox(env.db, id, t + MAIL.EXPIRED_DAYS * MAIL.DAY_MS - 1).letters.length).toBe(2)
  expect(inbox(env.db, id, t + MAIL.EXPIRED_DAYS * MAIL.DAY_MS).letters.length).toBe(1)
  expect(inbox(env.db, id, t + MAIL.CLAIMED_DAYS * MAIL.DAY_MS).letters.length).toBe(0)
  expect((await env.overview()).batches.find((x) => x.id === a.id)!.stats.expired).toBe(1)
})
it('写幂等日志失败时存档与领取凭证共同回滚，同一动作可恢复', async () => {
  const { id, token } = await env.player('alice')
  const a = await env.send()
  const before = save(id)
  env.db.exec(
    "CREATE TRIGGER stop_claim BEFORE INSERT ON action_log BEGIN SELECT RAISE(ABORT,'test rollback');END;",
  )
  await env.action(token, claim(a.id), 'rollback-1', 500)
  expect(save(id)).toEqual(before)
  expect((await list(token)).letters[0].claimedAt).toBeNull()
  env.db.exec('DROP TRIGGER stop_claim')
  expect((await env.action(token, claim(a.id), 'rollback-1')).ok).toBe(true)
})
it('合并附件或钱包余额溢出时整批保留待领', async () => {
  const { id, token } = await env.player('alice')
  await env.send({ rewards: { silver: Number.MAX_SAFE_INTEGER } })
  await env.send()
  const before = save(id).player.silver
  expect((await env.action(token, all)).code).toBe('MAIL_OVERFLOW')
  expect(save(id).player.silver).toBe(before)
  expect((await env.call('mail/badge', token)).pending).toBe(2)
})
