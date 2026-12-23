import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildApp, type AppBundle } from '../../../server/src/app.ts'
import { openDb } from '../../../server/src/db.ts'
import { recentClientErrors, saveClientError } from '../../../server/src/client-errors.ts'
import { progressReport, RELIC_GOAL_STAGE, startProgress, trackProgress } from '../../../server/src/game/metrics.ts'
import { CLIENT_ERROR } from '../../../src/core/config/client-error.ts'
import { createNewSave } from '../../../src/core/save/schema.ts'
import type { RelicInstance } from '../../../src/core/model/types.ts'
import { AccountError } from '../../../src/platform/account.ts'
import { describeClientError } from '../../../src/platform/client-error.ts'

/** 上一版的数据库升级后要补上营地指标表，否则所有动作都会失败 */
it('v7 数据库升级后有营地指标表', () => {
  const dir = mkdtempSync(join(tmpdir(), 'daidan-v7-'))
  const path = join(dir, 'app.db')
  const old = openDb(path)
  old.exec('DROP TABLE camp_progress; PRAGMA user_version = 7;')
  old.close()
  const db = openDb(path)
  try {
    expect(db.prepare('SELECT COUNT(*) AS n FROM camp_progress').get()!.n).toBe(0)
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

const DAY = 24 * 60 * 60 * 1000
/** 北京时间 2026-12-01 23:00，再过一小时就是次日 */
const START = Date.parse('2026-12-01T23:00:00+08:00')
let bundle: AppBundle

beforeEach(() => {
  bundle = buildApp({
    dbPath: ':memory:', jwtSecret: 'test-secret', accessTokenTtlSec: 900,
    refreshTokenTtlSec: 3600, corsOrigins: [],
  })
})
afterEach(() => bundle.close())

const report = (payload: unknown) => bundle.app.inject({ method: 'POST', url: '/api/client-error', payload: payload as object })
const sample = { kind: 'vue', message: 'TypeError: x', stack: 'at a.js:1:1', route: '/camp?from=1' }

async function signUp(username: string) {
  const res = await bundle.app.inject({
    method: 'POST', url: '/api/auth/register', payload: { username, password: 'test-password' },
  })
  return res.json() as { accessToken: string; user: { id: number } }
}

describe('前端错误上报', () => {
  it('未登录也能上报，相同错误归并计数，不保存网址参数', async () => {
    expect((await report(sample)).statusCode).toBe(204)
    expect((await report(sample)).statusCode).toBe(204)
    const rows = recentClientErrors(bundle.db, Date.now(), 10)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'vue', message: 'TypeError: x', route: '/camp', count: 2 })
  })

  it('拒绝不合法与超大请求，超过频率后限流', async () => {
    for (const bad of [{}, { ...sample, kind: 'other' }, { ...sample, message: '' }, { ...sample, stack: 1 }]) {
      expect((await report(bad)).statusCode).toBe(400)
    }
    expect((await report({ ...sample, stack: 'x'.repeat(CLIENT_ERROR.BODY_MAX) })).statusCode).toBe(413)
    expect(recentClientErrors(bundle.db, Date.now(), 10)).toHaveLength(0)
    let last = 0
    for (let i = 0; i <= CLIENT_ERROR.MAX_PER_WINDOW; i++) last = (await report(sample)).statusCode
    expect(last).toBe(429)
  })

  it('条数与保留时间都有上限', () => {
    const save = (message: string, at: number) =>
      saveClientError(bundle.db, { kind: 'error', message, stack: '', route: '' }, '', at)
    save('expired', START - CLIENT_ERROR.RETENTION_MS - 1)
    for (let i = 0; i < CLIENT_ERROR.ROWS_MAX + 5; i++) save(`e${i}`, START + i)
    const rows = recentClientErrors(bundle.db, START, 10_000)
    expect(rows).toHaveLength(CLIENT_ERROR.ROWS_MAX)
    expect(rows.some((r) => ['expired', 'e0', 'e4'].includes(r.message))).toBe(false)
  })

  it('客户端清洗令牌与参数，跳过断网等预期内错误', () => {
    const error = new Error(`boom ${'a'.repeat(64)} http://h/assets/ChallengeReplay-AbCd1234.js?token=1`)
    const described = describeClientError('error', error, '#/relic/r1?x=1')!
    expect(described.message).toBe('Error: boom *** http://h/assets/ChallengeReplay-AbCd1234.js')
    expect(described.route).toBe('/relic/r1')
    expect(describeClientError('promise', new AccountError('NETWORK', 0), '')).toBeNull()
    expect(describeClientError('error', 'ResizeObserver loop limit exceeded', '')).toBeNull()
  })
})

describe('试玩指标', () => {
  const relic = {} as RelicInstance
  const at = (stage: number, relics: RelicInstance[] = []) => {
    const save = createNewSave(START, 1)
    save.campaign.clearedStage = stage
    save.relics = relics
    return save
  }

  it('首次达成只记一次，第 10 关目标按先后判断', async () => {
    const [a, b] = [(await signUp('player_a')).user.id, (await signUp('player_b')).user.id]
    for (const id of [a, b]) startProgress(bundle.db, id, START)
    trackProgress(bundle.db, a, at(1, [relic]), START + 1)
    trackProgress(bundle.db, a, at(RELIC_GOAL_STAGE - 1), START + 2)
    trackProgress(bundle.db, b, at(RELIC_GOAL_STAGE - 1), START + 1)
    trackProgress(bundle.db, b, at(RELIC_GOAL_STAGE, [relic]), START + 2)
    expect(progressReport(bundle.db, START + 3)).toEqual({
      players: 2,
      firstWin: { hit: 2, total: 2 },
      firstRelic: { hit: 2, total: 2 },
      relicBeforeGoal: { hit: 1, total: 2 },
      nextDay: { hit: 0, total: 0 },
      campOrders: { hit: 0, total: 0 },
      campReserves: null,
    })
  })

  it('次日按北京时间计，当天和第三天回来都不算，次日未结束不进分母', async () => {
    const ids: number[] = []
    for (const [i, back] of [30 * 60_000, 2 * 60 * 60_000, 2 * DAY].entries()) {
      const id = (await signUp(`return_${i}`)).user.id
      ids.push(id)
      startProgress(bundle.db, id, START)
      trackProgress(bundle.db, id, at(0), START + back)
    }
    expect(progressReport(bundle.db, START + 2 * 60 * 60_000).nextDay.total).toBe(0)
    expect(progressReport(bundle.db, START + 2 * DAY).nextDay).toEqual({ hit: 1, total: 3 })
  })

  it('营地：7 天内交付够 5 份才算达成，派驻只数没有出战的队员', async () => {
    const day = (n: number) => START + n * DAY
    const camp = (delivered: number) => {
      const save = at(31)
      save.camp.openedAt = START
      save.camp.delivered = delivered
      save.camp.buildings.farm.posts = ['libing', 'likui', null]
      save.team.slots[0] = 'libing'
      return save
    }
    for (const [i, reach] of [6, 8].entries()) {
      const id = (await signUp(`camp_${i}`)).user.id
      trackProgress(bundle.db, id, camp(0), START)
      trackProgress(bundle.db, id, camp(5), day(reach))
      trackProgress(bundle.db, id, camp(9), day(30))
      bundle.db.prepare('INSERT INTO saves(user_id, payload, saved_at, updated_at) VALUES (?, ?, 0, 0)').run(id, JSON.stringify(camp(9)))
    }
    expect(progressReport(bundle.db, day(6)).campOrders.total).toBe(0)
    expect(progressReport(bundle.db, day(30)).campOrders).toEqual({ hit: 1, total: 2 })
    expect(progressReport(bundle.db, day(30)).campReserves).toBe(1)
  })

  it('走真实接口：建档才开始统计，心跳不算回访，注销一并删除', async () => {
    const { accessToken, user } = await signUp('real_player')
    const headers = { authorization: `Bearer ${accessToken}` }
    const act = (actionId: string, action: object) =>
      bundle.app.inject({ method: 'POST', url: '/api/action', headers, payload: { actionId, action } })
    expect(progressReport(bundle.db, Date.now()).players).toBe(0)
    await act('create', { type: 'save.create' })
    expect(progressReport(bundle.db, Date.now()).players).toBe(1)

    bundle.db.prepare('UPDATE player_progress SET started_at = started_at - ? WHERE user_id = ?').run(DAY, user.id)
    const returned = () => bundle.db.prepare('SELECT next_day_at AS at FROM player_progress').get()!.at
    await act('beat', { type: 'idle.heartbeat' })
    expect(returned()).toBeNull()
    await bundle.app.inject({ url: '/api/save', headers })
    expect(returned()).not.toBeNull()

    await bundle.app.inject({ method: 'DELETE', url: '/api/account', headers })
    expect(progressReport(bundle.db, Date.now()).players).toBe(0)
  })
})
