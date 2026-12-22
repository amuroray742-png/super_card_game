/**
 * 前端错误上报：POST /api/client-error。
 *
 * 不要求登录，登录页打不开时也要能上报。按来源限流，IP 只留在内存计数里。
 */
import type { FastifyInstance } from 'fastify'
import { CLIENT_ERROR, cleanErrorText } from '../../../src/core/config/client-error.ts'
import { parseClientError, saveClientError } from '../client-errors.ts'
import type { Db } from '../db.ts'
import { ApiError, ERROR_CODES } from '../errors.ts'
import { WindowLimiter } from '../rateLimit.ts'

export function registerClientErrorRoutes(app: FastifyInstance, db: Db): void {
  const limiter = new WindowLimiter(CLIENT_ERROR.MAX_PER_WINDOW, CLIENT_ERROR.WINDOW_MS)
  app.post('/api/client-error', { bodyLimit: CLIENT_ERROR.BODY_MAX }, async (req, reply) => {
    limiter.hit(req.ip)
    if (limiter.isBlocked(req.ip)) throw new ApiError(429, ERROR_CODES.RATE_LIMITED)
    const report = parseClientError(req.body)
    if (!report) throw new ApiError(400, ERROR_CODES.INVALID_PAYLOAD)
    const browser = cleanErrorText(req.headers['user-agent'] ?? '', CLIENT_ERROR.BROWSER_MAX)
    saveClientError(db, report, browser, Date.now())
    return reply.code(204).send()
  })
}
