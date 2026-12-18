import { randomUUID } from 'node:crypto'
import { expect } from 'vitest'
import { buildApp } from '../../../server/src/app.ts'
import { hashPassword } from '../../../server/src/password.ts'
import type { MailDraft, MailBatch, MailPreview, AdminSnapshot } from '../../../src/core/systems/mail.ts'
import { createNewSave } from '../../../src/core/save/schema.ts'
import { exportSave } from '../../../src/core/save/serialize.ts'

export async function setupMail() {
  const bundle = buildApp({
    dbPath: ':memory:',
    jwtSecret: randomUUID(),
    accessTokenTtlSec: 900,
    refreshTokenTtlSec: 3600,
    corsOrigins: [],
  })
  const { db, app } = bundle
  const password = randomUUID()
  db.prepare('INSERT INTO administrators(id,username,password_hash) VALUES(1,?,?)').run(
    'operator',
    await hashPassword(password),
  )
  async function call(url: string, token: string, payload?: unknown, status = 200) {
    const r = await app.inject({
      method: payload === undefined ? 'GET' : 'POST',
      url: '/api/' + url,
      headers: { authorization: 'Bearer ' + token },
      payload: payload as object,
    })
    expect(r.statusCode, r.body.slice(0, 240)).toBe(status)
    return r.json()
  }
  const admin = (await call('admin/login', '', { username: 'operator', password })).token as string
  const ops = (path: string, body?: unknown, status?: number) => call('admin/' + path, admin, body, status)
  const action = (token: string, a: object, actionId: string = randomUUID(), status = 200) =>
    call('action', token, { actionId, action: a }, status)
  async function player(username: string, mode: 'new' | 'create' | 'import' = 'import') {
    const { user, accessToken: token } = await call('auth/register', '', { username, password }, 201)
    if (mode === 'import') {
      const save = createNewSave(Date.now(), 123)
      save.tutorial.openingStep = 4
      save.campaign.clearedStage = 1
      expect((await action(token, { type: 'save.import', payload: exportSave(save) })).ok).toBe(true)
    } else if (mode === 'create') expect((await action(token, { type: 'save.create' })).ok).toBe(true)
    return { id: user.id as number, token: token as string }
  }
  const overview = () => ops('overview') as Promise<AdminSnapshot>
  async function plan(fields: Partial<MailDraft> = {}) {
    const draft: MailDraft = {
      title: '补给',
      body: '请查收',
      scope: 'existing',
      targetId: null,
      days: 30,
      rewards: { silver: 9 },
      ...fields,
    }
    const batch: MailBatch = await ops('draft', { draft, id: null, revision: 0 })
    const p: MailPreview = await ops('preview', { id: batch.id, revision: batch.revision })
    return { batch, confirm: { id: batch.id, confirmation: p.confirmation }, preview: p }
  }
  async function send(fields?: Partial<MailDraft>): Promise<MailBatch> {
    return ops('send', (await plan(fields)).confirm)
  }
  return { ...bundle, admin, call, action, ops, player, overview, plan, send, password }
}
