/** 「看过了」走真实后端：写进库、被拒时不改存档、同一请求重放只算一次。 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp, type AppBundle } from '../../../server/src/app.ts'
import { createNewSave } from '../../../src/core/save/schema.ts'
import { createHeroState } from '../../../src/core/systems/growth.ts'
import { readSave, writeSave } from '../../../server/src/game/repo.ts'
import { serialize, deserialize } from '../../../src/core/save/serialize.ts'
import type { ActionResponse } from '../../../src/core/systems/action-protocol.ts'

let bundle: AppBundle

const PASSWORD = 'correct-horse-1'

beforeEach(() => {
  bundle = buildApp({
    dbPath: ':memory:',
    jwtSecret: 'test-secret',
    accessTokenTtlSec: 900,
    refreshTokenTtlSec: 30 * 24 * 60 * 60,
    corsOrigins: ['http://127.0.0.1:4173'],
  })
})

afterEach(async () => {
  await bundle.close()
})

async function signUp(username: string) {
  const res = await bundle.app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, password: PASSWORD },
  })
  return res.json() as { accessToken: string; user: { id: number; username: string } }
}

function auth(token: string) {
  return { authorization: `Bearer ${token}` }
}

async function post(token: string, actionId: string, action: unknown) {
  const res = await bundle.app.inject({
    method: 'POST',
    url: '/api/action',
    headers: auth(token),
    payload: { actionId, action },
  })
  return { status: res.statusCode, body: res.json() as ActionResponse }
}

async function pullSave(token: string) {
  const res = await bundle.app.inject({ method: 'GET', url: '/api/save', headers: auth(token) })
  if (res.statusCode !== 200) return null
  const body = res.json() as { payload: string; savedAt: number }
  return JSON.parse(body.payload)
}

/** 建一份可以重整的存档：队员 120 级，打完第五章 */
async function withRebirth(username: string) {
  const acc = await signUp(username)
  const created = await post(acc.accessToken, 'create-1', { type: 'save.create' })
  expect(created.body.ok).toBe(true)

  const now = Date.now()
  const save = createNewSave(now, 42)
  save.heroes.xiangyu = { ...createHeroState('xiangyu', now), level: 120 }
  save.campaign.clearedStage = 5 * 31
  writeSave(bundle.db, acc.user.id, serialize(save), now, now)
  return acc
}

describe('确认通道 · 真实后端', () => {
  it('确认成功 ⇒ 教学进度真的落进服务端存档', async () => {
    const acc = await withRebirth('alice')
    const res = await post(acc.accessToken, 'ack-1', {
      type: 'tutorial.ack',
      moduleId: 'rebirth',
    })
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)

    // 从库里读（不是从回包里读）：进度必须真的落了库
    const stored = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(stored.tutorial.modules.rebirth).toMatchObject({
      done: true,
      started: true,
      doneBy: 'rebirth.explained',
    })
    expect(stored.tutorial.modules.rebirth.doneAt).toBeGreaterThan(0)

    // 客户端拉回来的镜像里也是完成状态
    const mirror = await pullSave(acc.accessToken)
    expect(mirror?.tutorial.modules.rebirth.done).toBe(true)
  })

  it('不能直接确认的引导被拒，进度不变', async () => {
    const acc = await withRebirth('bob')
    const res = await post(acc.accessToken, 'ack-bad', { type: 'tutorial.ack', moduleId: 'main_idle' })
    expect(res.body).toMatchObject({ ok: false, code: 'TUTORIAL_ACK_INVALID' })
    expect(deserialize(readSave(bundle.db, acc.user.id)!.payload).tutorial.modules.main_idle.done).toBe(false)
  })

  it('确认**不产生任何资源变化**（教学不给资源、不改战力）', async () => {
    const acc = await withRebirth('carol')
    const before = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    await post(acc.accessToken, 'ack-1', {
      type: 'tutorial.ack',
      moduleId: 'rebirth',
    })
    const after = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(after.player.silver).toBe(before.player.silver)
    expect(after.player.crystals).toBe(before.player.crystals)
    expect(after.items).toEqual(before.items)
  })

  it('同一个 actionId 重放 ⇒ 只落库一次（幂等日志生效）', async () => {
    const acc = await withRebirth('dave')
    const action = { type: 'tutorial.ack', moduleId: 'rebirth' }
    const first = await post(acc.accessToken, 'same-ack', action)
    expect(first.body.ok).toBe(true)
    const second = await post(acc.accessToken, 'same-ack', action)
    expect(second.body.ok).toBe(true)
    expect(second.body.replayed).toBe(true)

    const stored = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(stored.tutorial.modules.rebirth.done).toBe(true)
  })
})
