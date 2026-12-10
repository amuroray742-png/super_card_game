/**
 * 灰盒对照开关（`--no-legacy-import` / `SGW_NO_LEGACY_IMPORT`）单测。
 *
 * ## 这个开关挡的是什么
 *
 * 客户端在「服务端还没有存档」时，会把设备上残留的**存量单槽位 `sgw.save.main`**
 * 导入给**第一个登录的账号**（`takeLegacySave()` ⇒ `save.import`）。
 * ⇒ 灰盒轮次里，一个**设备没清干净**的玩家会带着别人的旧档开局：
 * ① 起始结晶被旧档顶掉（**变体失效**）；
 * ② 教学进度是旧的（**行为数据全废**）。
 *
 * ⇒ 这条通道必须由**服务端**掐断，不能靠「现场提醒大家清缓存」这种人工纪律。
 *
 * ## 覆盖三件事
 *
 * 1. **缺省 = 生产口径**：旧档照常迁移（开关不设 ⇒ 生产行为一个字节都不变）。
 * 2. **开关打开**：旧档**进不来** ⇒ 账号拿到的是**全新档**。
 * 3. **开关 + 变体一起开**：全新档吃**本组的起始结晶**（变体保证成立）。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { buildApp, type AppBundle } from '../../../server/src/app.ts'
import { GACHA, START_RESOURCES } from '../../../src/core/config/economy.ts'
import { createNewSave } from '../../../src/core/save/schema.ts'
import { exportSave } from '../../../src/core/save/serialize.ts'
import type { ActionResponse } from '../../../src/core/systems/action-protocol.ts'

const PASSWORD = 'correct-horse-1'
const OVERRIDE = 20_000
const TEN_PULL_COST = GACHA.COST_SINGLE * GACHA.TEN_PULL_COUNT
/** 旧档里那个**一眼能认出来**的结晶数 */
const LEGACY_CRYSTALS = 999

const bundles: AppBundle[] = []

function makeApp(options: { startCrystals?: number; noLegacyImport?: boolean } = {}): AppBundle {
  const bundle = buildApp({
    dbPath: ':memory:',
    jwtSecret: 'test-secret',
    accessTokenTtlSec: 900,
    refreshTokenTtlSec: 30 * 24 * 60 * 60,
    corsOrigins: ['http://127.0.0.1:4173'],
    ...options,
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

/** 读回存档里的结晶数（走服务端权威接口，不读 DOM） */
async function crystalsOf(bundle: AppBundle, token: string): Promise<number> {
  const res = await bundle.app.inject({
    method: 'GET',
    url: '/api/save',
    headers: { authorization: `Bearer ${token}` },
  })
  const body = res.json() as { payload?: string }
  if (!body.payload) return -1
  const save = JSON.parse(body.payload) as { player?: { crystals?: number } }
  return save.player?.crystals ?? -1
}

/** 造一份「旧档」（带一个能认出来的结晶数），导出成导入通道的 payload */
function legacyPayload(): string {
  const legacy = createNewSave(Date.now() - 10 * 24 * 3600 * 1000, 12345)
  legacy.player.crystals = LEGACY_CRYSTALS
  return exportSave(legacy)
}

describe('灰盒对照开关 · 禁止导入旧档', () => {
  it('缺省 ⇒ 旧档照常迁移（生产口径不动）', async () => {
    const bundle = makeApp()
    const token = await signUp(bundle, 'legacy_default')
    const res = await post(bundle, token, 'act-import-1', {
      type: 'save.import',
      payload: legacyPayload(),
    })
    expect(res.ok).toBe(true)
    expect(await crystalsOf(bundle, token)).toBe(LEGACY_CRYSTALS)
  })

  it('开关打开 ⇒ 旧档进不来：账号拿到的是**全新档**', async () => {
    const bundle = makeApp({ noLegacyImport: true })
    const token = await signUp(bundle, 'legacy_blocked')
    const res = await post(bundle, token, 'act-import-1', {
      type: 'save.import',
      payload: legacyPayload(),
    })
    expect(res.ok).toBe(true)
    // 全新档 ⇒ 结晶是 core 的默认值，**不是**旧档里那个 999
    expect(await crystalsOf(bundle, token)).toBe(START_RESOURCES.crystals)
    expect(await crystalsOf(bundle, token)).not.toBe(LEGACY_CRYSTALS)
  })

  it('开关 + 变体一起开 ⇒ 全新档吃**本组的起始结晶**（变体保证成立）', async () => {
    const bundle = makeApp({ startCrystals: OVERRIDE, noLegacyImport: true })
    const token = await signUp(bundle, 'legacy_variant')
    const res = await post(bundle, token, 'act-import-1', {
      type: 'save.import',
      payload: legacyPayload(),
    })
    expect(res.ok).toBe(true)
    expect(await crystalsOf(bundle, token)).toBe(OVERRIDE)
  })

  it('开关打开后，后续动作照常（不把账号卡住）⇒ 玩家不会被困在加载页', async () => {
    const bundle = makeApp({ startCrystals: OVERRIDE, noLegacyImport: true })
    const token = await signUp(bundle, 'legacy_flow')
    await post(bundle, token, 'act-import-1', { type: 'save.import', payload: legacyPayload() })
    // 十连照常能抽（扣的是 core 的价 ⇒ 价格与概率一个字都没动）
    const opened = await post(bundle, token, 'act-open-1', {
      type: 'gacha.openPack',
      packId: 'pack_newbie_ten',
    })
    expect(opened.ok).toBe(true)
    expect(await crystalsOf(bundle, token)).toBe(OVERRIDE - TEN_PULL_COST)
  })
})
