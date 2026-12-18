import { createHmac } from 'node:crypto'
import { ACCOUNT, normalizeUsername } from '../../../src/core/config/account.ts'
import { MAIL } from '../../../src/core/config/economy.ts'
import {
  attachments,
  parseDraft,
  positiveId,
  type AdminPlayer,
  type AdminSnapshot,
  type MailBatch,
  type MailConfirmation,
  type MailEdit,
  type MailPreview,
} from '../../../src/core/systems/mail.ts'
import { type Db, getRow } from '../db.ts'
import { ApiError, ERROR_CODES } from '../errors.ts'

const changed = () => new ApiError(409, ERROR_CODES.MAIL_CHANGED)
const invalid = () => new ApiError(400, ERROR_CODES.MAIL_INVALID)
export function audit(
  db: Db,
  operator: string,
  event: string,
  detail: string,
  batchId: number | null = null,
) {
  db.prepare('INSERT INTO admin_audit(operator,at,event,batch_id,detail) VALUES(?,?,?,?,?)').run(
    operator,
    Date.now(),
    event,
    batchId,
    detail,
  )
}
export function adminPlayer(db: Db, query: { id?: unknown; username?: unknown }): AdminPlayer {
  const { id, username } = query ?? {}
  const byId = positiveId(id)
  const value = byId ? id : typeof username === 'string' ? normalizeUsername(username) : ''
  const player = getRow<AdminPlayer>(
    db,
    `SELECT u.id,username,created_at AS createdAt,last_login_at AS lastLogin,
    json_extract(s.payload,'$.campaign.clearedStage') AS stage FROM users u
    LEFT JOIN saves s ON s.user_id=u.id WHERE ${byId ? 'u.id' : 'username'}=?`,
    value,
  )
  if (!player) throw new ApiError(404, ERROR_CODES.NOT_FOUND)
  return player
}
function batches(db: Db, now: number, id?: number): MailBatch[] {
  const rows = db
    .prepare(
      `SELECT b.id,b.draft,b.revision,b.updated_at AS updatedAt,b.sent_at AS sentAt,
    b.expires_at AS expiresAt,b.operator,b.target_name AS targetName,
    COUNT(d.batch_id) AS delivered,COUNT(d.read_at) AS read,COUNT(d.claimed_at) AS claimed,
    COUNT(CASE WHEN d.user_id IS NULL AND d.batch_id IS NOT NULL AND d.claimed_at IS NULL THEN 1 END) AS closed
    FROM mail_batches b LEFT JOIN mail_deliveries d ON b.id=d.batch_id ${id === undefined ? '' : 'WHERE b.id=?'}
    GROUP BY b.id ORDER BY b.updated_at DESC,b.id DESC`,
    )
    .all(...(id === undefined ? [] : [id]))
  return rows.map((row) => {
    const { draft, delivered, read, claimed, closed, ...fields } = row
    const batch = { ...fields, draft: JSON.parse(String(draft)) } as MailBatch
    const remaining = attachments(batch.draft.rewards).length ? Number(delivered) - Number(claimed) : 0
    const expired =
      remaining && batch.expiresAt !== null && batch.expiresAt <= now
        ? remaining
        : Math.min(remaining, Number(closed))
    return {
      ...batch,
      stats: {
        delivered: Number(delivered),
        read: Number(read),
        claimed: Number(claimed),
        pending: remaining - expired,
        expired,
      },
    }
  })
}
export function overview(db: Db, now: number): AdminSnapshot {
  const counts = db
    .prepare(
      `SELECT count(*) AS registered,
    count(CASE WHEN last_login_at>=? THEN 1 END) AS active,(SELECT count(*) FROM saves) AS saves FROM users`,
    )
    .get(now - ACCOUNT.ADMIN_ACTIVE_DAYS * MAIL.DAY_MS)!
  return {
    registered: Number(counts.registered),
    active: Number(counts.active),
    saves: Number(counts.saves),
    batches: batches(db, now),
    audit: db
      .prepare('SELECT id,operator,at,event,batch_id AS batchId,detail FROM admin_audit ORDER BY id DESC')
      .all() as unknown as AdminSnapshot['audit'],
  }
}
export function editDraft(db: Db, operator: string, body: MailEdit, now: number) {
  const draft = parseDraft(body?.draft)
  if (!draft) throw invalid()
  const encoded = JSON.stringify(draft)
  let id = body.id
  if (id === null && body.revision === 0) {
    id = Number(
      db
        .prepare('INSERT INTO mail_batches(draft,revision,operator,updated_at) VALUES(?,1,?,?)')
        .run(encoded, operator, now).lastInsertRowid,
    )
  } else {
    if (!positiveId(id) || !positiveId(body.revision)) throw invalid()
    if (
      !db
        .prepare(
          `UPDATE mail_batches SET draft=?,revision=revision+1,operator=?,updated_at=?
      WHERE id=? AND revision=? AND sent_at IS NULL`,
        )
        .run(encoded, operator, now, id, body.revision).changes
    )
      throw changed()
  }
  audit(db, operator, '保存草稿', draft.title, id)
  return batches(db, now, id)[0]!
}
// 预览凭证绑定批次版本和实际收件人 ID。相同人数的名单替换也必须重新确认。
export function preview(db: Db, id: number, revision: number, now: number, secret: Buffer): MailPreview {
  if (!positiveId(id) || !positiveId(revision)) throw invalid()
  const batch = batches(db, now, id)[0]
  if (!batch || batch.sentAt !== null || batch.revision !== revision) throw changed()
  const digest = createHmac('sha256', secret).update(JSON.stringify([id, revision, batch.draft]))
  const target = batch.draft.scope === 'player' ? adminPlayer(db, { id: batch.draft.targetId }) : null
  if (target && target.stage === null) throw new ApiError(404, ERROR_CODES.NOT_FOUND)
  let count = 0
  if (target) {
    digest.update(JSON.stringify([target.id, target.username]))
    count = 1
  } else
    for (const row of db.prepare('SELECT user_id FROM saves ORDER BY user_id').iterate()) {
      digest.update('/' + String(row.user_id))
      count++
    }
  if (!count && batch.draft.scope !== 'future') throw new ApiError(404, ERROR_CODES.NOT_FOUND)
  return { batch, count, target, confirmation: digest.digest('hex') }
}
export function send(db: Db, operator: string, request: MailConfirmation, now: number, secret: Buffer) {
  const { id, confirmation } = request ?? {}
  if (!positiveId(id) || typeof confirmation !== 'string') throw invalid()
  const row = getRow<{ revision: number; confirmation: string | null }>(
    db,
    'SELECT revision,confirmation FROM mail_batches WHERE id=?',
    id,
  )
  if (!row) throw changed()
  if (row.confirmation === confirmation) return batches(db, now, id)[0]!
  const plan = preview(db, id, row.revision, now, secret)
  if (confirmation !== plan.confirmation) throw changed()
  const { days, scope, title } = plan.batch.draft
  const expires = days === null ? null : now + days * MAIL.DAY_MS
  db.prepare(
    `UPDATE mail_batches SET sent_at=?,updated_at=?,expires_at=?,operator=?,confirmation=?,include_new=?,target_name=? WHERE id=? AND sent_at IS NULL`,
  ).run(
    now,
    now,
    expires,
    operator,
    confirmation,
    Number(scope === 'future'),
    plan.target?.username ?? null,
    id,
  )
  const delivered = db
    .prepare(
      `INSERT INTO mail_deliveries(batch_id,user_id,delivered_at)
    SELECT ?,user_id,? FROM saves ${plan.target ? 'WHERE user_id=?' : ''}`,
    )
    .run(id, now, ...(plan.target ? [plan.target.id] : []))
  if (Number(delivered.changes) !== plan.count) throw changed()
  audit(db, operator, '确认投递', title + ' · 已投递 ' + plan.count + ' 人', id)
  return batches(db, now, id)[0]!
}
export function transaction<T>(db: Db, run: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
