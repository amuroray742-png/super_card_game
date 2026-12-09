/**
 * 灰盒对照开关（`--start-crystals` / `SGW_START_CRYSTALS`）单测。
 *
 * 覆盖三件事：
 * 1. **缺省 = 生产口径**：新号起始结晶仍是 core 的 `START_RESOURCES.crystals`
 *    （开关不设 ⇒ 生产行为一个字节都不变）。
 * 2. **覆盖生效**：新号起始结晶 = 覆盖值。
 * 3. **只发生在建档那一刻**：已存在的存档**不被重置**，
 *    且**抽卡价格与概率一个字都没动**（只改「起始资源」这一项 ⇒ 合规面零改动）。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { buildApp, type AppBundle } from '../../../server/src/app.ts'
import { GACHA, START_RESOURCES, DAILY } from '../../../src/core/config/economy.ts'
import type { ActionResponse } from '../../../src/core/systems/action-protocol.ts'

const PASSWORD = 'correct-horse-1'
const OVERRIDE = 20_000
const TEN_PULL_COST = GACHA.COST_SINGLE * GACHA.TEN_PULL_COUNT

const bundles: AppBundle[] = []

function makeApp(startCrystals?: number): AppBundle {
  const bundle = buildApp({
    dbPath: ':memory:',
    jwtSecret: 'test-secret',
    accessTokenTtlSec: 900,
    refreshTokenTtlSec: 30 * 24 * 60 * 60,
    corsOrigins: ['http://127.0.0.1:4173'],
    startCrystals,
  })
  bundles.push(bundle)
  return bundle
}

afterEach(async () => {
  while (bundles.length) await bundles.pop()!.close()
})

async function signUp(bundle: AppBundle, username: string): Promise<string> {
  const res = await bundle.app.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, password: PASSWORD },
  })
  const body = res.json() as { accessToken: string }
  return body.accessToken
}

async function post(bundle: AppBundle, token: string, actionId: string, action: unknown) {
  const res = await bundle.app.inject({
    method: 'POST',
    url: '/api/action',
    headers: { authorization: `Bearer ${token}` },
    payload: { actionId, action },
  })
  return res.json() as ActionResponse
}

/** 建档后读回存档（走服务端权威接口，不读 DOM） */
async function crystalsOf(bundle: AppBundle, token: string): Promise<number> {
  const res = await bundle.app.inject({
    method: 'GET',
    url: '/api/save',
    headers: { authorization: `Bearer ${token}` },
  })
  // ⚠ 回包形状：{ payload: <存档 JSON 字符串>, savedAt, offline }
  const body = res.json() as { payload?: string }
  if (!body.payload) return -1
  const save = JSON.parse(body.payload) as { player?: { crystals?: number } }
  return save.player?.crystals ?? -1
}

describe('灰盒对照开关 · 起始结晶覆盖', () => {
  it('缺省 ⇒ 新号起始结晶 = core 的 START_RESOURCES.crystals（生产口径不动）', async () => {
    const bundle = makeApp()
    const token = await signUp(bundle, 'grey_default')
    await post(bundle, token, 'act-create-1', { type: 'save.create' })
    expect(await crystalsOf(bundle, token)).toBe(START_RESOURCES.crystals)
  })

  it('给了覆盖值 ⇒ 新号起始结晶 = 覆盖值', async () => {
    const bundle = makeApp(OVERRIDE)
    const token = await signUp(bundle, 'grey_override')
    await post(bundle, token, 'act-create-1', { type: 'save.create' })
    expect(await crystalsOf(bundle, token)).toBe(OVERRIDE)
  })

  it('覆盖只发生在建档那一刻：抽卡扣费后**不被重置**，且十连价一分不差', async () => {
    const bundle = makeApp(OVERRIDE)
    const token = await signUp(bundle, 'grey_once')
    await post(bundle, token, 'act-create-1', { type: 'save.create' })
    expect(await crystalsOf(bundle, token)).toBe(OVERRIDE)

    // 新手十连包：扣的仍是 core 的价（3,000）⇒ **价格与概率一个字都没动**
    const opened = await post(bundle, token, 'act-open-1', {
      type: 'gacha.openPack',
      packId: 'pack_newbie_ten',
    })
    expect(opened.ok).toBe(true)
    expect(await crystalsOf(bundle, token)).toBe(OVERRIDE - TEN_PULL_COST)

    // 后续别的动作**不会**把起始结晶重置回覆盖值
    // ⚠ 签到会发结晶（口径取 core 的 `DAILY`，不写死数字）⇒ 期望值 = 余额 + 签到奖励
    const signInReward = DAILY.SIGN_IN_REWARDS[0].crystals ?? 0
    await post(bundle, token, 'act-signin-1', { type: 'daily.signIn' })
    expect(await crystalsOf(bundle, token)).toBe(OVERRIDE - TEN_PULL_COST + signInReward)
    expect(await crystalsOf(bundle, token)).not.toBe(OVERRIDE)
  })
})
