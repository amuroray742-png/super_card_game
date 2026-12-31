import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { buildApp, type AppBundle } from '../../../server/src/app.ts'
import { loadConfig } from '../../../server/src/config.ts'
import { issueInvites } from '../../../server/src/invites.ts'
import { hashPassword } from '../../../server/src/password.ts'
import { ACCOUNT } from '../../../src/core/config/account.ts'

const env = { NODE_ENV: 'production', SGW_JWT_SECRET: randomUUID(), SGW_DB_PATH: ':memory:' }
const config = loadConfig({ ...env, SGW_REGISTRATION: 'invite' }, [])
let bundle: AppBundle
beforeEach(() => { bundle = buildApp(config) })
afterEach(async () => { await bundle.close() })
const password = 'test-password'
const signup = (username: string, inviteCode?: string) => bundle.app.inject({
  method: 'POST', url: '/api/auth/register', payload: { username, password, inviteCode },
})

it('生产默认公开注册，拒绝弱密钥、无效策略和起始资源覆盖', () => {
  expect(loadConfig({}, []).publicTest).toBe(false)
  expect(loadConfig(env, []).registration).toBe('open')
  expect(() => loadConfig({ NODE_ENV: 'production' }, [])).toThrow('SGW_JWT_SECRET')
  expect(() => loadConfig({ ...env, SGW_JWT_SECRET: 'short' }, [])).toThrow('SGW_JWT_SECRET')
  expect(() => loadConfig({ ...env, SGW_REGISTRATION: 'opne' }, [])).toThrow('SGW_REGISTRATION')
  expect(() => loadConfig({ ...env, SGW_START_CRYSTALS: '20' }, [])).toThrow('起始资源')
  expect(config.corsOrigins).toEqual([])
  expect(config.enableAdmin).toBe(false)
})

it('注册策略不泄露发码信息，管理接口默认关闭，健康检查验证存档表', async () => {
  const policy = await bundle.app.inject('/api/auth/policy')
  expect(policy.json()).toEqual({ registration: 'invite', allowLegacyImport: false })
  expect(policy.headers['cache-control']).toBe('no-store')
  expect((await bundle.app.inject({ method: 'POST', url: '/api/admin/login' })).statusCode).toBe(404)
  expect((await bundle.app.inject('/api/health')).statusCode).toBe(200)
  bundle.db.exec('DROP TABLE saves')
  expect((await bundle.app.inject('/api/health')).statusCode).toBe(503)
})

it('未提供、错误、过期邀请码均拒绝，数据库仅存摘要', async () => {
  expect(() => issueInvites(bundle.db, ACCOUNT.INVITE_BATCH_MAX + 1, Date.now())).toThrow()
  const [code] = issueInvites(bundle.db, 1, Date.now() - ACCOUNT.INVITE_TTL_MS).codes
  expect(bundle.db.prepare('SELECT digest FROM registration_invites').get()!.digest).not.toBe(code)
  for (const value of [undefined, 'bogus', code]) {
    expect((await signup('tester', value)).json().error).toBe('INVITE_INVALID')
  }
  expect(bundle.db.prepare('SELECT * FROM users').all()).toHaveLength(0)
})

it('并发抢同一码只创建一个账号，注销后不能重用', async () => {
  const [code] = issueInvites(bundle.db, 1, Date.now()).codes
  const responses = await Promise.all([signup('first', code), signup('second', code)])
  expect(responses.map(r => r.statusCode).sort()).toEqual([201, 403])
  const { accessToken, policy } = responses.find(r => r.statusCode === 201)!.json()
  expect(policy.allowLegacyImport).toBe(false)
  const headers = { authorization: 'Bearer ' + accessToken }
  expect((await bundle.app.inject({ method: 'DELETE', url: '/api/account', headers })).statusCode).toBe(204)
  expect((await signup('third', code)).statusCode).toBe(403)
})

it('同名冲突及事务失败都不耗码', async () => {
  const [a, b] = issueInvites(bundle.db, 2, Date.now()).codes
  const responses = await Promise.all([signup('alice', a), signup('ALICE', b)])
  expect(responses.map(r => r.statusCode).sort()).toEqual([201, 409])
  const remaining = responses[0].statusCode === 201 ? b : a
  bundle.db.exec("CREATE TRIGGER fail_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT, 'failed'); END")
  expect((await signup('retry', remaining)).statusCode).toBe(500)
  bundle.db.exec('DROP TRIGGER fail_session')
  expect((await signup('retry', remaining)).statusCode).toBe(201)
})

it('公开注册无需邀请码，兼容旧客户端且不消耗剩余码', async () => {
  await bundle.close()
  bundle = buildApp(loadConfig({ ...env, SGW_REGISTRATION: 'open' }, []))
  const policy = { registration: 'open', allowLegacyImport: false }
  expect((await bundle.app.inject('/api/auth/policy')).json()).toEqual(policy)
  const [code] = issueInvites(bundle.db, 1, Date.now()).codes
  const created = await signup('tester')
  expect(created.statusCode).toBe(201)
  expect(created.json().policy).toEqual(policy)
  expect((await signup('another', code)).statusCode).toBe(201)
  expect(bundle.db.prepare('SELECT COUNT(*) AS n FROM registration_invites').get()?.n).toBe(1)
  expect((await signup('TESTER')).statusCode).toBe(409)
})

it('关闭注册不影响登录', async () => {
  await bundle.close()
  bundle = buildApp(loadConfig({ ...env, SGW_REGISTRATION: 'closed' }, []))
  bundle.db.prepare('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)')
    .run('alice', await hashPassword(password), Date.now())
  const [code] = issueInvites(bundle.db, 1, Date.now()).codes
  expect((await signup('newuser', code)).json().error).toBe('REGISTRATION_CLOSED')
  expect((await bundle.app.inject('/api/auth/policy')).json().registration).toBe('closed')
  const login = await bundle.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'alice', password } })
  expect(login.statusCode).toBe(200)
  expect(login.json().policy.registration).toBe('closed')
})

it.each(['invite', 'open'])('%s 禁止首次导入且不写入假迁移记录，仍可正常新建', async registration => {
  await bundle.close()
  bundle = buildApp(loadConfig({ ...env, SGW_REGISTRATION: registration }, []))
  const code = registration === 'invite' ? issueInvites(bundle.db, 1, Date.now()).codes[0] : undefined
  const auth = (await signup('player', code)).json()
  const headers = { authorization: 'Bearer ' + auth.accessToken }
  const action = (action: object) => bundle.app.inject({ method: 'POST', url: '/api/action', headers,
    payload: { actionId: randomUUID(), action } })
  expect((await action({ type: 'save.import', payload: 'ignored', legacy: true })).json().code).toBe('IMPORT_FORBIDDEN')
  expect(bundle.db.prepare('SELECT * FROM user_flags').all()).toHaveLength(0)
  expect((await action({ type: 'save.create' })).json().ok).toBe(true)
  const refresh = await bundle.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: auth.refreshToken } })
  expect(refresh.json().policy).toEqual(auth.policy)
})

it.each(['invite', 'open'])('%s 仅在受控反代后按最近一跳区分来源，跨用户名限流', async registration => {
  await bundle.close()
  bundle = buildApp(loadConfig({ ...env, SGW_REGISTRATION: registration, SGW_BEHIND_PROXY: '1' }, []))
  const request = (last: number, index: number) => bundle.app.inject({
    method: 'POST', url: '/api/auth/register', headers: { 'x-forwarded-for': '192.0.2.' + index + ', 192.0.2.' + last },
    payload: { username: 'guest' + index, password: 'short' },
  })
  for (let i = 0; i < ACCOUNT.AUTH_MAX_PER_IP; i++) expect((await request(1, i)).statusCode).toBe(400)
  expect((await request(1, 99)).statusCode).toBe(429)
  expect((await request(2, 99)).statusCode).toBe(400)
})
