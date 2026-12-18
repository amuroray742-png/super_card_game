import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify'
import type { MailOperation } from '../../../src/core/systems/mail.ts'
import type { Db } from '../db.ts'
import { ApiError, ERROR_CODES } from '../errors.ts'
import { checkMailAccess, inbox, mailVersion, pendingMail } from '../game/inbox.ts'
import { transaction } from '../game/campaign-mail.ts'

export function registerMailRoutes(app: FastifyInstance, db: Db, authGuard: preHandlerHookHandler) {
  const options = { preHandler: authGuard }
  function account(req: FastifyRequest) {
    if (!req.auth) throw new ApiError(401, ERROR_CODES.UNAUTHORIZED)
    checkMailAccess(db, req.auth.sub)
    return req.auth.sub
  }
  app.get('/api/mail/badge', options, async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    const id = account(req)
    return { pending: pendingMail(db, id, Date.now()).length, claimVersion: mailVersion(db, id) }
  })
  app.get('/api/mail', options, async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    return inbox(db, account(req), Date.now())
  })
  app.post<{ Body: MailOperation }>('/api/mail', options, async (req) =>
    transaction(db, () => inbox(db, account(req), Date.now(), req.body)),
  )
}
