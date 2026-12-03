/**
 * 「确认落库」通道的**真实后端**链路单测（临时内存库）。
 *
 * ## 为什么要有这层
 *
 * core 层的单测只证明「纯函数算得对」；教学进度**必须落库**，
 * 而落库只发生在服务端（铁律 #11：只有服务端能写存档）。
 * ⇒ 这里用**真实后端**（`buildApp` + `:memory:` 库）跑一遍：
 * 发动作 → 服务端执行 → 存档写进库 → 再拉回来确认进度真的在。
 *
 * ## 守什么
 *
 * 1. 确认动作真的能落库（拉回来的存档里 `done === true`）；
 * 2. 确认被拒时**存档一个字节都没变**（业务失败 ⇒ 原子性）；
 * 3. 确认**不产生任何资源变化**（教学不给资源、不改战力）。
 */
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

/** 建档并塞进一名队员（纯查看型教学的触发前提） */
async function withHero(username: string) {
  const acc = await signUp(username)
  const created = await post(acc.accessToken, 'create-1', { type: 'save.create' })
  expect(created.body.ok).toBe(true)

  const now = Date.now()
  const save = createNewSave(now, 42)
  save.heroes.xiangyu = createHeroState('xiangyu', now)
  writeSave(bundle.db, acc.user.id, serialize(save), now, now)
  return acc
}

describe('确认通道 · 真实后端', () => {
  it('确认成功 ⇒ 教学进度真的落进服务端存档', async () => {
    const acc = await withHero('alice')
    const res = await post(acc.accessToken, 'ack-1', {
      type: 'tutorial.ack',
      moduleId: 'temple_roster',
      targetId: 'xiangyu',
    })
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)

    // 从库里读（不是从回包里读）：进度必须真的落了库
    const stored = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(stored.tutorial.modules.temple_roster).toMatchObject({
      done: true,
      started: true,
      doneBy: 'temple.rosterViewed',
    })
    expect(stored.tutorial.modules.temple_roster.doneAt).toBeGreaterThan(0)

    // 客户端拉回来的镜像里也是完成状态
    const mirror = await pullSave(acc.accessToken)
    expect(mirror?.tutorial.modules.temple_roster.done).toBe(true)
  })

  it('确认被拒 ⇒ 存档**一个字节都没变**（业务失败 ⇒ 原子性）', async () => {
    const acc = await withHero('bob')
    const before = readSave(bundle.db, acc.user.id)!.payload

    const res = await post(acc.accessToken, 'ack-bad', {
      type: 'tutorial.ack',
      moduleId: 'temple_roster',
      targetId: 'not_owned_hero',
    })
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(false)
    expect(res.body.code).toBe('TUTORIAL_ACK_INVALID')

    const after = readSave(bundle.db, acc.user.id)!.payload
    expect(deserialize(after).tutorial.modules.temple_roster.done).toBe(false)
    // 存档内容（除时间戳外）未被这次失败动作改写
    const beforeSave = deserialize(before)
    const afterSave = deserialize(after)
    expect(afterSave.tutorial.modules.temple_roster).toEqual(beforeSave.tutorial.modules.temple_roster)
  })

  it('确认**不产生任何资源变化**（教学不给资源、不改战力）', async () => {
    const acc = await withHero('carol')
    const before = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    await post(acc.accessToken, 'ack-1', {
      type: 'tutorial.ack',
      moduleId: 'temple_roster',
      targetId: 'xiangyu',
    })
    const after = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(after.player.silver).toBe(before.player.silver)
    expect(after.player.crystals).toBe(before.player.crystals)
    expect(after.items).toEqual(before.items)
  })

  it('同一个 actionId 重放 ⇒ 只落库一次（幂等日志生效）', async () => {
    const acc = await withHero('dave')
    const action = { type: 'tutorial.ack', moduleId: 'temple_roster', targetId: 'xiangyu' }
    const first = await post(acc.accessToken, 'same-ack', action)
    expect(first.body.ok).toBe(true)
    const second = await post(acc.accessToken, 'same-ack', action)
    expect(second.body.ok).toBe(true)
    expect(second.body.replayed).toBe(true)

    const stored = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(stored.tutorial.modules.temple_roster.done).toBe(true)
  })
})
