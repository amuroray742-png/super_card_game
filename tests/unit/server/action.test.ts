/**
 * 服务端权威动作接口单测（真实后端 + 临时内存库）。
 *
 * 覆盖：
 * - 建档 / 重复建档 / 无存档动作
 * - 抽卡扣费（服务端记账）
 * - **幂等**：同一个 actionId 重放只扣一次费
 * - **串行**：同账号并发动作排队执行，不丢档
 * - **失败即原子**：业务失败 → 存档一字节未变
 * - 离线收益补算（断网不损失挂机收益）
 * - 存量档导入（迁移路径）
 * - 协议级失败：400 / 401 / 429
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp, type AppBundle } from '../../../server/src/app.ts'
import { dispatchAction } from '../../../server/src/game/dispatcher.ts'
import { GameService } from '../../../server/src/game/service.ts'
import { UserLock } from '../../../server/src/game/lock.ts'
import { WindowLimiter } from '../../../server/src/rateLimit.ts'
import { createNewSave } from '../../../src/core/save/schema.ts'
import { readActionLog, readSave, writeSave, writeFlag } from '../../../server/src/game/repo.ts'
import { ACCOUNT, FIRST_CLEAR_COMPENSATED_FLAG, LEGACY_MIGRATED_FLAG } from '../../../src/core/config/account.ts'
import { deserialize, serialize, exportSave, SAVE_VERSION } from '../../../src/core/save/serialize.ts'
import { GACHA, START_RESOURCES } from '../../../src/core/config/economy.ts'
import { RELIC_INDEX } from '../../../src/core/config/relics.ts'
import { dungeonStageId } from '../../../src/core/config/dungeons.ts'
import { createHeroState } from '../../../src/core/systems/growth.ts'
import { markTutorialDone } from '../helpers.ts'
import { grantHero } from '../../../src/core/systems/actions.ts'
import type { PackOpenResult } from '../../../src/core/systems/actions.ts'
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

/** 发一个动作 */
async function post(
  token: string,
  actionId: string,
  action: unknown,
): Promise<{ status: number; body: ActionResponse }> {
  const res = await bundle.app.inject({
    method: 'POST',
    url: '/api/action',
    headers: auth(token),
    payload: { actionId, action },
  })
  return { status: res.statusCode, body: res.json() as ActionResponse }
}

/** 拉取服务端存档（服务端权威版本） */
async function pullSave(token: string) {
  const res = await bundle.app.inject({ method: 'GET', url: '/api/save', headers: auth(token) })
  if (res.statusCode !== 200) return null
  const body = res.json() as { payload: string; savedAt: number; offline?: unknown }
  return { ...JSON.parse(body.payload), savedAt: body.savedAt, offline: body.offline }
}

/** 取开包结果（响应里的 result 是所有动作结果的联合类型） */
function pullResult(body: ActionResponse): PackOpenResult {
  return body.result as PackOpenResult
}

/** 建档并返回令牌 */
async function withSave(username: string) {
  const acc = await signUp(username)
  const created = await post(acc.accessToken, 'create-1', { type: 'save.create' })
  expect(created.body.ok).toBe(true)
  return acc
}

describe('动作接口：建档', () => {
  it('没有存档时执行动作 → 200 + ok:false + SAVE_MISSING', async () => {
    const acc = await signUp('alice')
    const res = await post(acc.accessToken, 'a1', { type: 'daily.signIn' })
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(false)
    expect(res.body.code).toBe('SAVE_MISSING')
  })

  it('save.create 建档成功，随后 GET /api/save 能取到', async () => {
    const acc = await signUp('alice')
    const res = await post(acc.accessToken, 'a1', { type: 'save.create' })
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(true)
    expect(res.body.save?.payload).toBeTruthy()
    expect(JSON.parse(res.body.save!.payload)).not.toHaveProperty('rng')

    const save = await pullSave(acc.accessToken)
    expect(save).not.toBeNull()
    expect(save?.player.crystals).toBe(START_RESOURCES.crystals)
  })

  it('重复 save.create → ok:false SAVE_EXISTS（不覆盖已有进度）', async () => {
    const acc = await withSave('alice')
    const res = await post(acc.accessToken, 'a2', { type: 'save.create' })
    expect(res.body.ok).toBe(false)
    expect(res.body.code).toBe('SAVE_EXISTS')
  })

  it('服务端生成的随机种子非零且各账号不同（不得用常量种子）', async () => {
    const a = await withSave('alice')
    const b = await withSave('bob')
    const saveA = deserialize(readSave(bundle.db, a.user.id)!.payload)
    const saveB = deserialize(readSave(bundle.db, b.user.id)!.payload)
    expect(saveA.rng.seed).not.toBe(0)
    expect(saveA.rng.seed).not.toBe(saveB.rng.seed)
    expect(await pullSave(a.accessToken)).not.toHaveProperty('rng')
  })

  it('首次载入旧档即轮换公开过的随机状态，玩家进度与保底进度仍能读取', async () => {
    const acc = await withSave('alice')
    const now = Date.now()
    const old = { ...createNewSave(now, 42), version: 5 }
    old.rng.counter = 7
    old.player.silver = 789
    old.gacha.pitySSR = 30
    writeSave(bundle.db, acc.user.id, serialize(old), now, now)

    expect(await pullSave(acc.accessToken)).toMatchObject({
      version: SAVE_VERSION, player: { silver: 789 }, gacha: { pitySSR: 30 },
    })
    const stored = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(stored.rng.seed).not.toBe(0)
    expect(stored.rng.seed).not.toBe(42)
    expect(stored.rng.counter).toBe(0)
    await pullSave(acc.accessToken)
    expect(deserialize(readSave(bundle.db, acc.user.id)!.payload).rng).toEqual(stored.rng)
  })
})

describe('动作接口：扣费与幂等', () => {
  it('十连抽卡：服务端扣结晶（6000 → 3000），且不产生负数', async () => {
    const acc = await withSave('alice')
    const res = await post(acc.accessToken, 'pull-1', {
      type: 'gacha.openPack',
      packId: 'pack_standard_ten',
    })
    expect(res.body.ok).toBe(true)
    expect(pullResult(res.body).items).toHaveLength(10)

    const save = await pullSave(acc.accessToken)
    // ⚠ 资源/背包版本 v10：抽卡券退役 → 只扣圣杯结晶
    expect(save?.player.crystals).toBe(START_RESOURCES.crystals - GACHA.COST_SINGLE * 10)
    expect(save?.player.crystals).toBeGreaterThanOrEqual(0)
  })

  it('同一个 actionId 重放 → 结果一致且**只扣一次费**', async () => {
    const acc = await withSave('alice')
    const first = await post(acc.accessToken, 'same-id', {
      type: 'gacha.openPack',
      packId: 'pack_standard_ten',
    })
    expect(first.body.ok).toBe(true)
    expect(first.body.replayed).toBeUndefined()

    const second = await post(acc.accessToken, 'same-id', {
      type: 'gacha.openPack',
      packId: 'pack_standard_ten',
    })
    expect(second.status).toBe(200)
    expect(second.body.ok).toBe(true)
    expect(second.body.replayed).toBe(true)
    expect(JSON.parse(second.body.save!.payload)).not.toHaveProperty('rng')
    expect(pullResult(second.body).items).toEqual(pullResult(first.body).items)

    const save = await pullSave(acc.accessToken)
    // 只扣了一次：结晶 6000 → 3000（没被第二次抽走）
    expect(save?.player.crystals).toBe(START_RESOURCES.crystals - GACHA.COST_SINGLE * 10)
  })

  it('心跳和大量后续动作不淘汰抽卡结果，逾期重试也不再扣费', async () => {
    const acc = await withSave('alice')
    const actionId = 'interrupted-ten-pull'
    const pull = { type: 'gacha.openPack', packId: 'pack_standard_ten' }
    const first = await post(acc.accessToken, actionId, pull)
    expect(first.body.ok).toBe(true)

    const service = new GameService(bundle.db, new UserLock())
    for (let i = 0; i < 70; i++) {
      await service.execute(acc.user.id, { actionId: `hb-${i}`, action: { type: 'idle.heartbeat' } })
      await service.execute(acc.user.id, { actionId: `settings-${i}`, action: { type: 'settings.update', speed: 1 } })
    }
    expect(readActionLog(bundle.db, acc.user.id, 'hb-0')).toBeUndefined()
    const resumed = await post(acc.accessToken, actionId, pull)
    expect(resumed.body).toMatchObject({ ok: true, replayed: true, result: first.body.result })

    bundle.db.prepare('UPDATE action_log SET created_at = ? WHERE user_id = ? AND action_id = ?')
      .run(Date.now() - ACCOUNT.ACTION_REPLAY_WINDOW_MS, acc.user.id, actionId)
    const expired = await post(acc.accessToken, actionId, pull)
    expect(expired.body).toMatchObject({ ok: false, replayed: true, code: 'ACTION_REPLAY_EXPIRED' })
    await post(acc.accessToken, 'settings-prune', { type: 'settings.update', speed: 1 })
    expect(readActionLog(bundle.db, acc.user.id, actionId)?.result).toBe('')
    const retried = await post(acc.accessToken, actionId, pull)
    expect(retried.body).toMatchObject({ ok: false, replayed: true, code: 'ACTION_REPLAY_EXPIRED' })
    expect(await pullSave(acc.accessToken)).toMatchObject({
      player: { crystals: START_RESOURCES.crystals - GACHA.COST_SINGLE * 10 },
      stats: { totalPulls: 10 },
    })
  })

  it('不同 actionId → 各自扣费（结晶见底后拒绝，不产生负数）', async () => {
    const acc = await withSave('alice')
    await post(acc.accessToken, 'pull-1', { type: 'gacha.openPack', packId: 'pack_standard_ten' })
    const res = await post(acc.accessToken, 'pull-2', {
      type: 'gacha.openPack',
      packId: 'pack_standard_ten',
    })
    expect(res.body.ok).toBe(true)
    expect(res.body.result).toMatchObject({ crystalsUsed: GACHA.COST_SINGLE * 10 })

    const save = await pullSave(acc.accessToken)
    expect(save?.player.crystals).toBe(0)
  })

  it('余额不足 → ok:false INSUFFICIENT_FUNDS，且存档一字节未变', async () => {
    const acc = await withSave('alice')
    await post(acc.accessToken, 'pull-1', { type: 'gacha.openPack', packId: 'pack_standard_ten' })
    await post(acc.accessToken, 'pull-2', { type: 'gacha.openPack', packId: 'pack_standard_ten' })

    const before = await pullSave(acc.accessToken)
    const res = await post(acc.accessToken, 'pull-3', {
      type: 'gacha.openPack',
      packId: 'pack_standard_ten',
    })
    expect(res.status).toBe(200)
    expect(res.body.ok).toBe(false)
    expect(res.body.code).toBe('INSUFFICIENT_FUNDS')
    expect(JSON.parse(res.body.save!.payload)).not.toHaveProperty('rng')

    const after = await pullSave(acc.accessToken)
    expect(after?.player.crystals).toBe(before?.player.crystals)
    expect(after?.stats.totalPulls).toBe(before?.stats.totalPulls)
  })

  it('失败的 actionId 不写幂等日志 → 可以重试', async () => {
    const acc = await withSave('alice')
    // 先把结晶花光，下一次召唤才会失败
    await post(acc.accessToken, 'pull-1', { type: 'gacha.openPack', packId: 'pack_standard_ten' })
    await post(acc.accessToken, 'pull-2', { type: 'gacha.openPack', packId: 'pack_standard_ten' })

    const fail = await post(acc.accessToken, 'retry-id', {
      type: 'gacha.openPack',
      packId: 'pack_standard_ten',
    })
    expect(fail.body.ok).toBe(false)
    const rows = bundle.db
      .prepare('SELECT * FROM action_log WHERE action_id = ?')
      .all('retry-id')
    expect(rows).toHaveLength(0)
  })
})

describe('动作接口：串行与幂等', () => {
  it('同账号并发两个不同 actionId → 串行执行，进度不丢', async () => {
    const acc = await withSave('alice')
    const [a, b] = await Promise.all([
      post(acc.accessToken, 'c-1', { type: 'gacha.openPack', packId: 'pack_standard_ten' }),
      post(acc.accessToken, 'c-2', { type: 'gacha.openPack', packId: 'pack_standard_ten' }),
    ])
    expect(a.body.ok).toBe(true)
    expect(b.body.ok).toBe(true)

    const save = await pullSave(acc.accessToken)
    expect(save?.player.crystals).toBe(0)
    expect(save?.stats.totalPulls).toBe(20)
  })

  it('同账号并发同一个 actionId → 只扣一次费', async () => {
    const acc = await withSave('alice')
    const [a, b] = await Promise.all([
      post(acc.accessToken, 'same', { type: 'gacha.openPack', packId: 'pack_standard_ten' }),
      post(acc.accessToken, 'same', { type: 'gacha.openPack', packId: 'pack_standard_ten' }),
    ])
    expect(a.body.ok).toBe(true)
    expect(b.body.ok).toBe(true)

    const save = await pullSave(acc.accessToken)
    expect(save?.stats.totalPulls).toBe(10)
    expect(save?.player.crystals).toBe(START_RESOURCES.crystals - GACHA.COST_SINGLE * 10)
  })
})

describe('动作接口：离线补算与导入', () => {
  it('离线超过阈值 → 载入时补算挂机收益并落库', async () => {
    const acc = await withSave('alice')
    // 造一份「两小时前、带编队」的存档
    const old = createNewSave(Date.now() - 2 * 3600 * 1000, 987654321)
    grantHero(old, 'xiangyu', Date.now())
    grantHero(old, 'hanxin', Date.now())
    old.team.slots[0] = 'xiangyu'
    old.team.slots[1] = 'hanxin'
    // ⚠ 挂机改版 v11：主线通道**跟随最新通关关卡** ⇒ 首胜前（clearedStage = 0）
    //   没有可挂的目标 ⇒ 离线补算产出恒为 0 ⇒ 这里必须预置「已通关第 1 关」。
    old.campaign.clearedStage = 1
    old.idle.channels.main.target = { kind: 'main', stageId: null }
    old.lastTickAt = Date.now() - 2 * 3600 * 1000

    writeSave(bundle.db, acc.user.id, serialize(old), old.savedAt, Date.now())

    const save = await pullSave(acc.accessToken)
    expect(save?.offline).toBeTruthy()
    const offline = save?.offline as { rolls: number; channels: { channel: string }[] }
    expect(offline.rolls).toBeGreaterThan(0)
    // 分通道分段：主线通道有产出
    expect(offline.channels.some((c) => c.channel === 'main')).toBe(true)
    expect(save?.player.silver).toBeGreaterThan(old.player.silver)
    // 结算后账本推进，不会重复结算
    const again = await pullSave(acc.accessToken)
    expect(again?.offline).toBeFalsy()
  })

  it('已有云档禁止导入，即使声明legacy也不授权', async () => {
    const acc = await withSave('alice')
    const before = readSave(bundle.db, acc.user.id)
    const res = await post(acc.accessToken, 'blocked-import', {
      type: 'save.import', legacy: true, payload: exportSave(createNewSave(Date.now(), 42)),
    })
    expect(res.body.code).toBe('IMPORT_FORBIDDEN')
    expect(readSave(bundle.db, acc.user.id)).toEqual(before)
  })

  it('无云档首次迁移，随机与时间由服务端重建', async () => {
    const acc = await signUp('alice')
    // ⚠ **导入只接受当前版本**（遗物副本 v12）：旧版号一律拒绝
    //   ⇒ 这里导入的就是当前版本档，但**随机序列仍由服务端重建**
    //   （客户端提交的种子不作数）。
    const payload = btoa(serialize({ ...createNewSave(Date.now(), 42), version: SAVE_VERSION }))
    const res = await post(acc.accessToken, 'import-2', { type: 'save.import', payload })
    expect(res.body.ok).toBe(true)
    const save = await pullSave(acc.accessToken)
    expect(save).not.toHaveProperty('rng')
    const stored = deserialize(readSave(bundle.db, acc.user.id)!.payload)
    expect(stored.rng.seed).not.toBe(42)
    expect(stored.rng.counter).toBe(0)
    expect(save?.lastTickAt).toBeGreaterThan(Date.now() - 5000)
    // ⚠ 导入事务写两个账号标记：旧档迁移标记 + 首通结晶一次性补发标记
    const flags = bundle.db
      .prepare('SELECT key FROM user_flags WHERE user_id = ?')
      .all(acc.user.id) as { key: string }[]
    const flagKeys = flags.map((f) => f.key)
    expect(flagKeys).toContain(LEGACY_MIGRATED_FLAG)
    expect(flagKeys).toContain(FIRST_CLEAR_COMPENSATED_FLAG)
  })

  it('刷过遗物的存档导出后，能原样导入另一个账号', async () => {
    const before = createNewSave(Date.now(), 42)
    markTutorialDone(before)
    before.campaign.clearedStage = 1
    ;['hanxin', 'libai', 'xiangyu', 'huatuo', 'zhugeliang', 'zhouyu'].forEach((id, i) => {
      before.heroes[id] = { ...createHeroState(id, Date.now()), level: 60 }
      before.team.slots[i] = id
    })
    const from = await signUp('alice')
    expect((await post(from.accessToken, 'seed', { type: 'save.import', payload: exportSave(before) })).body.ok).toBe(true)
    for (let i = 0; i < 4; i++) {
      const res = await post(from.accessToken, 'dig-' + i, { type: 'dungeon.challenge', stageId: dungeonStageId('relicZhanTan', 'easy') })
      expect(res.body.ok).toBe(true)
    }
    const relicsOf = (id: number) => bundle.db
      .prepare('SELECT uid, def_id, level, sub_stats, locked FROM relic_instances WHERE user_id = ? ORDER BY uid').all(id)
    const dropped = relicsOf(from.user.id) as { def_id: string; sub_stats: string }[]
    expect(dropped.length).toBeGreaterThanOrEqual(4)
    expect(dropped.some((r) => (JSON.parse(r.sub_stats) as { stat: string; value: number }[])
      .some((m) => RELIC_INDEX.get(r.def_id)!.subStatPool.every((p) => p.stat !== m.stat || p.value !== m.value)))).toBe(true)

    const text = (await bundle.app.inject({ method: 'GET', url: '/api/save/export', headers: auth(from.accessToken) })).json().text
    const to = await signUp('bob')
    const res = await post(to.accessToken, 'move', { type: 'save.import', payload: text })
    expect(res.body.ok, res.body.message).toBe(true)
    expect(relicsOf(to.user.id)).toEqual(dropped)
  })

  it('迁移标记阻止删云档后重新迁移', async () => {
    const acc = await signUp('alice')
    writeFlag(bundle.db, acc.user.id, LEGACY_MIGRATED_FLAG, 1)
    const res = await post(acc.accessToken, 'again', { type: 'save.import', payload: exportSave(createNewSave(Date.now(), 42)) })
    expect(res.body.code).toBe('IMPORT_FORBIDDEN')
    expect(await pullSave(acc.accessToken)).toBeNull()
  })

  it('事务写标记失败时存档与动作日志一起回滚', async () => {
    const acc = await signUp('alice')
    bundle.db.exec("CREATE TRIGGER reject_migration BEFORE INSERT ON user_flags BEGIN SELECT RAISE(ABORT, 'reject'); END")
    const res = await post(acc.accessToken, 'rollback', { type: 'save.import', payload: exportSave(createNewSave(Date.now(), 42)) })
    expect(res.status).toBe(500)
    expect(await pullSave(acc.accessToken)).toBeNull()
    expect(bundle.db.prepare('SELECT * FROM action_log WHERE user_id = ?').all(acc.user.id)).toHaveLength(0)
  })

  it('导入非法存档 → ok:false IMPORT_INVALID，不建档不占资格', async () => {
    const acc = await signUp('alice')
    const res = await post(acc.accessToken, 'import-3', { type: 'save.import', payload: 'not-base64!!' })
    expect(res.body.ok).toBe(false)
    expect(res.body.code).toBe('IMPORT_INVALID')
    expect(await pullSave(acc.accessToken)).toBeNull()
    expect(bundle.db.prepare('SELECT * FROM user_flags WHERE user_id = ?').all(acc.user.id)).toHaveLength(0)
  })
})

describe('动作接口：协议级失败', () => {
  it('未登录 → 401', async () => {
    const res = await bundle.app.inject({
      method: 'POST',
      url: '/api/action',
      payload: { actionId: 'x', action: { type: 'daily.signIn' } },
    })
    expect(res.statusCode).toBe(401)
  })

  it('负载不合法 → 400', async () => {
    const acc = await withSave('alice')
    const bad = await bundle.app.inject({
      method: 'POST',
      url: '/api/action',
      headers: auth(acc.accessToken),
      payload: { actionId: 'x', action: { type: 'nope.nope' } },
    })
    expect(bad.statusCode).toBe(400)

    const noId = await bundle.app.inject({
      method: 'POST',
      url: '/api/action',
      headers: auth(acc.accessToken),
      payload: { action: { type: 'daily.signIn' } },
    })
    expect(noId.statusCode).toBe(400)
  })

  it('超出窗口配额 → 429', async () => {
    const service = new GameService(bundle.db, new UserLock())
    const limiter = new WindowLimiter(2, 60_000)
    const ctx = { service, limiter }
    const body = { actionId: 'rl-1', action: { type: 'daily.signIn' } }

    await dispatchAction(ctx, 1, body)
    await dispatchAction(ctx, 1, { ...body, actionId: 'rl-2' })
    await expect(dispatchAction(ctx, 1, { ...body, actionId: 'rl-3' })).rejects.toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMITED',
    })
  })
})

describe('兑换码（码表只在服务端）', () => {
  it('有效码只发一次奖，停用的内部测试码被拒绝', async () => {
    const { accessToken } = await signUp('redeemer')
    await post(accessToken, 'redeem-create', { type: 'save.create' })
    const first = await post(accessToken, 'redeem-1', { type: 'code.redeem', code: ' sgw-welcome-2026 ' })
    expect(first.body.ok).toBe(true)
    const crystals = deserialize(first.body.save!.payload).player.crystals
    expect(crystals).toBe(START_RESOURCES.crystals + 3_000)

    const again = await post(accessToken, 'redeem-2', { type: 'code.redeem', code: 'SGW-WELCOME-2026' })
    expect(again.body).toMatchObject({ ok: false, code: 'CODE_USED' })
    const retired = await post(accessToken, 'redeem-3', { type: 'code.redeem', code: 'SGW-TEST-001' })
    expect(retired.body).toMatchObject({ ok: false, code: 'CODE_INVALID' })
    expect(deserialize(retired.body.save!.payload).player.crystals).toBe(crystals)
  })
})
