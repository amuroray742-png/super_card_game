import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { loadConfig } from '../../../server/src/config.ts'
import { buildApp } from '../../../server/src/app.ts'
import { issueInvites } from '../../../server/src/invites.ts'
import { openDb } from '../../../server/src/db.ts'

it('在临时库演练 v5 升级、快照校验、重启去重、过期检测和停服恢复', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'daidan-db-'))
  const path = join(dir, 'app.db')
  const backups = join(dir, 'backups')
  const env = { SGW_DB_PATH: path, SGW_BACKUP_DIR: backups, NODE_ENV: 'production', SGW_JWT_SECRET: randomUUID() }
  const run = (tool: string, ...args: string[]) => spawnSync(process.execPath,
    ['--no-warnings', tool === 'invite-cli' ? 'server/src/invite-cli.ts' : 'tools/' + tool + '.mjs', ...args],
    { env: { ...process.env, ...env, SGW_REGISTRATION: 'invite', SGW_START_CRYSTALS: '' }, encoding: 'utf8' })
  const config = loadConfig({ ...env, SGW_REGISTRATION: 'invite' }, [])
  try {
    const before = openDb(path)
    before.exec('DROP TABLE registration_invites; PRAGMA user_version = 5;')
    before.close()
    const app = buildApp(config)
    const password = randomUUID()
    let snapshot: string
    try {
      const [a, b] = issueInvites(app.db, 2, Date.now()).codes
      const register = (username: string, inviteCode: string) => app.app.inject({
        method: 'POST', url: '/api/auth/register', payload: { username, password, inviteCode },
      })
      const session = (await register('playera', a)).json()
      const action = await app.app.inject({ method: 'POST', url: '/api/action',
        headers: { authorization: 'Bearer ' + session.accessToken },
        payload: { actionId: randomUUID(), action: { type: 'save.create' } } })
      expect(action.json().ok).toBe(true)
      expect(run('db-schedule', '--check').status).toBe(1)
      expect(run('db-schedule', '--once').status).toBe(0)
      expect(run('db-schedule', '--once').status).toBe(0)
      expect(run('db-schedule', '--check').status).toBe(0)
      expect(readdirSync(backups)).toHaveLength(1)
      snapshot = join(backups, readdirSync(backups)[0])
      utimesSync(snapshot, new Date(0), new Date(0))
      expect(run('db-schedule', '--check').status).toBe(1)
      expect((await register('playerb', b)).statusCode).toBe(201)
    } finally { await app.close() }
    expect(run('db-restore', '--from', snapshot).status).toBe(0)
    const restored = buildApp(loadConfig({ ...env, SGW_REGISTRATION: 'open' }, []))
    try {
      const login = (username: string) => restored.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } })
      const original = await login('playera')
      expect(original.statusCode).toBe(200)
      expect(original.json().policy).toEqual({ registration: 'open', allowLegacyImport: false })
      const save = await restored.app.inject({ url: '/api/save', headers: { authorization: 'Bearer ' + original.json().accessToken } })
      expect(save.statusCode).toBe(200)
      expect((await login('playerb')).statusCode).toBe(401)
      expect(restored.db.prepare('PRAGMA integrity_check').get()?.integrity_check).toBe('ok')
      expect(run('invite-cli', 'revoke-all').status).toBe(0)
      expect(restored.db.prepare('SELECT * FROM registration_invites').all()).toHaveLength(0)
    } finally { await restored.close() }
  } finally { rmSync(dir, { recursive: true, force: true }) }
}, 30_000)
