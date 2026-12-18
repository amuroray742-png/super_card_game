import { randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { ACCOUNT } from '../../../src/core/config/account.ts'
import type { MailEdit, MailConfirmation } from '../../../src/core/systems/mail.ts'
import { type Db, getRow } from '../db.ts'
import { ApiError, ERROR_CODES } from '../errors.ts'
import { verifyPassword } from '../password.ts'
import { RateLimiter } from '../rateLimit.ts'
import { adminPlayer, audit, editDraft, overview, preview, send, transaction } from '../game/campaign-mail.ts'

interface Operator {
  username: string
  password_hash: string
  revision: number
}
export function registerAdminRoutes(app: FastifyInstance, db: Db) {
  const limiter = new RateLimiter(ACCOUNT.LOGIN_MAX_FAILURES, ACCOUNT.LOGIN_FAIL_WINDOW_MS)
  const sessions = new Map<string, { username: string; revision: number; until: number }>()
  const secret = randomBytes(32)
  const prefix = '/api/admin/'
  app.post<{ Body: { username: string; password: string } }>(prefix + 'login', async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    if (limiter.isBlocked(req.ip)) throw new ApiError(429, ERROR_CODES.RATE_LIMITED)
    limiter.recordFailure(req.ip)
    const { username, password } = req.body ?? {}
    const user = getRow<Operator>(
      db,
      "SELECT username,password_hash,revision FROM administrators WHERE role='operator'",
    )
    if (
      !user ||
      user.username !== username ||
      typeof password !== 'string' ||
      password.length > ACCOUNT.PASSWORD_MAX ||
      !(await verifyPassword(password, user.password_hash))
    ) {
      throw new ApiError(401, ERROR_CODES.INVALID_CREDENTIALS)
    }
    limiter.clear(req.ip)
    for (const [token, session] of sessions) if (session.until <= Date.now()) sessions.delete(token)
    const token = randomBytes(32).toString('hex')
    sessions.set(token, { username, revision: user.revision, until: Date.now() + ACCOUNT.ADMIN_SESSION_MS })
    audit(db, username, '登录', '成功')
    return { token, username }
  })
  app.register(async (area) => {
    const tokenOf = (auth?: string) => auth?.match(/^Bearer ([a-f0-9]{64})$/)?.[1] ?? ''
    area.addHook('onRequest', async (req, reply) => {
      reply.header('Cache-Control', 'no-store')
      const session = sessions.get(tokenOf(req.headers.authorization))
      if (
        !session ||
        session.until <= Date.now() ||
        !db
          .prepare("SELECT 1 FROM administrators WHERE username=? AND revision=? AND role='operator'")
          .get(session.username, session.revision)
      )
        throw new ApiError(401, ERROR_CODES.UNAUTHORIZED)
    })
    const operator = (auth?: string) => sessions.get(tokenOf(auth))!.username
    area.post(prefix + 'logout', async (req) => {
      audit(db, operator(req.headers.authorization), '退出', '成功')
      sessions.delete(tokenOf(req.headers.authorization))
      return { ok: true }
    })
    area.get(prefix + 'overview', async () => overview(db, Date.now()))
    area.post<{ Body: { id?: number; username?: string } }>(prefix + 'player', async (req) =>
      adminPlayer(db, req.body),
    )
    area.post<{ Body: MailEdit }>(prefix + 'draft', async (req) =>
      transaction(db, () => editDraft(db, operator(req.headers.authorization), req.body, Date.now())),
    )
    area.post<{ Body: { id: number; revision: number } }>(prefix + 'preview', async (req) =>
      preview(db, req.body?.id, req.body?.revision, Date.now(), secret),
    )
    area.post<{ Body: MailConfirmation }>(prefix + 'send', async (req) => {
      const name = operator(req.headers.authorization)
      try {
        return transaction(db, () => send(db, name, req.body, Date.now(), secret))
      } catch (e) {
        audit(
          db,
          name,
          '投递失败',
          e instanceof ApiError ? e.code : '服务异常',
          Number.isSafeInteger(req.body?.id) ? req.body.id : null,
        )
        throw e
      }
    })
  })
}
