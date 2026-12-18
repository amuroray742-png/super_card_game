import {
  canCleanMail,
  mailVisible,
  mailState,
  positiveId,
  type Inbox,
  type Letter,
  type MailDraft,
  type MailOperation,
} from '../../../src/core/systems/mail.ts'
import { openingFinished } from '../../../src/core/systems/tutorial.ts'
import type { SaveData } from '../../../src/core/model/types.ts'
import type { Db } from '../db.ts'
import { ApiError, ERROR_CODES } from '../errors.ts'
import { readFlag, readSave, writeFlag } from './repo.ts'

// 单调版本随领取事务更新。其他设备清理收件箱后也能发现钱包变化。
const CLAIM_VERSION = 'mail.claimVersion'
export function mailVersion(db: Db, userId: number) {
  return readFlag(db, userId, CLAIM_VERSION) ?? 0
}

export function checkMailAccess(db: Db, userId: number) {
  const row = readSave(db, userId)
  if (!row || !openingFinished(JSON.parse(row.payload) as SaveData))
    throw new ApiError(403, ERROR_CODES.MAIL_LOCKED)
}
// 发件人、收件范围和其他玩家资料均不下发。已领/过期保留期结束后只保留投递凭证。
function letters(db: Db, userId: number, unclaimed = false, id?: number): Letter[] {
  const rows = db
    .prepare(
      `SELECT b.id,b.draft,b.sent_at AS sentAt,b.expires_at AS expiresAt,
    d.delivered_at AS deliveredAt,d.read_at AS readAt,d.claimed_at AS claimedAt
    FROM mail_deliveries d JOIN mail_batches b ON d.batch_id=b.id
    WHERE d.user_id=? AND d.deleted_at IS NULL ${unclaimed ? 'AND d.claimed_at IS NULL' : ''}
    ${id === undefined ? '' : 'AND b.id=?'} ORDER BY d.delivered_at DESC,b.id DESC`,
    )
    .all(userId, ...(id === undefined ? [] : [id]))
  return rows.map(({ draft, ...fields }) => {
    const { title, body, rewards } = JSON.parse(String(draft)) as MailDraft
    return { ...fields, title, body, rewards } as Letter
  })
}
export function pendingMail(db: Db, userId: number, now: number, id?: number) {
  return letters(db, userId, true, id).filter((l) => mailState(l, now) === 'pending')
}
export function markClaims(db: Db, userId: number, ids: number[], now: number) {
  const write = db.prepare(`UPDATE mail_deliveries SET claimed_at=?,read_at=COALESCE(read_at,?)
    WHERE user_id=? AND batch_id=? AND claimed_at IS NULL AND deleted_at IS NULL
    AND EXISTS (SELECT 1 FROM mail_batches WHERE id=batch_id AND (expires_at IS NULL OR expires_at>?))`)
  for (const id of ids)
    if (write.run(now, now, userId, id, now).changes !== 1) throw Error('投递状态已变化，回滚本次领取')
  writeFlag(db, userId, CLAIM_VERSION, mailVersion(db, userId) + 1)
}
export function inbox(db: Db, userId: number, now: number, op?: MailOperation): Inbox {
  const claimVersion = mailVersion(db, userId)
  const all = letters(db, userId)
  const visible = all.filter((l) => mailVisible(l, now))
  const remove = db.prepare(
    'UPDATE mail_deliveries SET deleted_at=? WHERE user_id=? AND batch_id=? AND deleted_at IS NULL',
  )
  for (const l of all) if (!mailVisible(l, now)) remove.run(now, userId, l.id)
  if (op === undefined) return { now, claimVersion, letters: visible }
  if (op?.type === 'clean') {
    const kept: Letter[] = []
    for (const l of visible) {
      if (canCleanMail(l, now)) remove.run(now, userId, l.id)
      else kept.push(l)
    }
    return { now, claimVersion, letters: kept }
  }
  if (!op || !['read', 'delete'].includes(op.type) || !positiveId(op.id))
    throw new ApiError(400, ERROR_CODES.INVALID_PAYLOAD)
  const letter = visible.find((l) => l.id === op.id)
  if (!letter) throw new ApiError(404, ERROR_CODES.NOT_FOUND)
  if (op.type === 'read') {
    if (letter.readAt === null) {
      db.prepare(
        'UPDATE mail_deliveries SET read_at=? WHERE user_id=? AND batch_id=? AND read_at IS NULL',
      ).run(now, userId, letter.id)
      letter.readAt = now
    }
    return { now, claimVersion, letters: visible }
  }
  if (mailState(letter, now) === 'pending') throw new ApiError(409, ERROR_CODES.MAIL_PROTECTED)
  remove.run(now, userId, letter.id)
  return { now, claimVersion, letters: visible.filter((l) => l !== letter) }
}
