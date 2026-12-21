import { randomBytes } from 'node:crypto'
import { ACCOUNT } from '../../src/core/config/account.ts'
import { type Db, transaction } from './db.ts'
import { hashToken } from './token.ts'
import { ApiError, ERROR_CODES } from './errors.ts'

/** 明文仅返回给发码终端，已用码立即失效，无需保存领取者身份。 */
export function issueInvites(db: Db, count: number, now: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > ACCOUNT.INVITE_BATCH_MAX) {
    throw new Error('单次生成数量为 1 至 ' + ACCOUNT.INVITE_BATCH_MAX)
  }
  const expiresAt = now + ACCOUNT.INVITE_TTL_MS
  return transaction(db, () => {
    db.prepare('DELETE FROM registration_invites WHERE expires_at <= ?').run(now)
    const insert = db.prepare('INSERT INTO registration_invites(digest, expires_at) VALUES (?, ?)')
    const codes = Array.from({ length: count }, () => {
      const code = randomBytes(ACCOUNT.INVITE_BYTES).toString('hex')
      insert.run(hashToken(code), expiresAt)
      return code
    })
    return { codes, expiresAt }
  })
}

/** 预查避免无效注册消耗口令计算资源，最终资格在建号事务内重新判定。 */
export function checkInvite(db: Db, input: unknown): string {
  const code = typeof input === 'string' ? input.trim().toLowerCase() : ''
  if (code.length !== ACCOUNT.INVITE_BYTES * 2) throw new ApiError(403, ERROR_CODES.INVITE_INVALID)
  const digest = hashToken(code)
  if (!db.prepare('SELECT 1 FROM registration_invites WHERE digest=? AND expires_at>?').get(digest, Date.now())) {
    throw new ApiError(403, ERROR_CODES.INVITE_INVALID)
  }
  return digest
}

export function consumeInvite(db: Db, digest: string, now: number): void {
  const result = db.prepare('DELETE FROM registration_invites WHERE digest=? AND expires_at>?').run(digest, now)
  if (result.changes !== 1) throw new ApiError(403, ERROR_CODES.INVITE_INVALID)
}
