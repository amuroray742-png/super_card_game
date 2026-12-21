/**
 * 健康检查同时覆盖 API 进程和存档表的可读性，不代替建档写入验收。
 */
import type { FastifyInstance } from 'fastify'
import type { Db } from '../db.ts'

export function registerHealthRoutes(app: FastifyInstance, db: Db): void {
  app.get('/api/health', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store')
    try {
      db.prepare('SELECT 1 FROM saves LIMIT 1').get()
    } catch {
      return reply.code(503).send({ ok: false })
    }
    return reply.code(200).send({ ok: true })
  })
}
