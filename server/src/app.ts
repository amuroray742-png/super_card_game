/**
 * Fastify 应用装配。
 *
 * `buildApp` 把「配置 → 数据库 → 路由」组装成一个可测试的实例：
 * 测试用 `:memory:` 库 + 临时密钥注入，E2E 用真实 server 代码 + 临时 DB 文件，
 * 保证测的就是生产代码路径。
 */
import Fastify, { type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import { openDb, type Db } from './db.ts'
import { makeAuthGuard } from './authGuard.ts'
import { createLimiter, registerAuthRoutes } from './routes/auth.ts'
import { registerSaveRoutes } from './routes/save.ts'
import { registerRelicRoutes } from './routes/relics.ts'
import { registerAccountRoutes } from './routes/account.ts'
import { registerHealthRoutes } from './routes/health.ts'
import { registerAdminRoutes } from './routes/admin.ts'
import { registerClientErrorRoutes } from './routes/client-error.ts'
import { registerMailRoutes } from './routes/mail.ts'
import { registerActionRoutes } from './routes/action.ts'
import { GameService } from './game/service.ts'
import { UserLock } from './game/lock.ts'
import { WindowLimiter } from './rateLimit.ts'
import { ApiError, ERROR_CODES } from './errors.ts'
import { ACCOUNT } from '../../src/core/config/account.ts'

export interface AppOptions {
  publicTest?: boolean
  enableAdmin?: boolean
  registrationClosed?: boolean
  behindProxy?: boolean
  dbPath: string
  jwtSecret: string
  accessTokenTtlSec: number
  refreshTokenTtlSec: number
  corsOrigins: string[]
  logger?: boolean
  /**
   * **灰盒对照测试专用**：新号起始结晶的覆盖（缺省 = core 的 `START_RESOURCES.crystals`）。
   *
   * ⚠ 生产实例**不要传** ⇒ 生产口径与「一处定义」的铁律都不受影响。
   */
  startCrystals?: number
  /**
   * **灰盒对照测试专用**：**禁止导入旧档**（`save.import` 一律当作 `save.create`）。
   *
   * ⚠ 生产实例**不要传**（缺省 false = 旧档照常迁移）。
   */
  noLegacyImport?: boolean
}

export interface AppBundle {
  app: FastifyInstance
  db: Db
  close: () => Promise<void>
}

export function buildApp(options: AppOptions): AppBundle {
  const app = Fastify({
    logger: options.logger ?? false,
    // 仅 Compose 隔离网内启用，入口 Nginx 必须覆盖客户端转发头。
    trustProxy: options.behindProxy ? (_address, hop) => hop === 0 : false,
  })
  const db = openDb(options.dbPath)
  const limiter = createLimiter()
  const authGuard = makeAuthGuard(options.jwtSecret)

  if (!options.publicTest) {
    app.register(cors, {
      origin: options.corsOrigins,
      credentials: false,
      methods: ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS'],
    })
  }

  // 统一错误体：{ error, message? }
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) {
      return reply.code(err.statusCode).send({
        error: err.code,
        message: err.message,
        ...(err.extra ?? {}),
      })
    }
    const status = (err as { statusCode?: number }).statusCode
    if (status === 400 || status === 413) {
      return reply.code(status).send({ error: ERROR_CODES.INVALID_PAYLOAD, message: '请求格式不正确' })
    }
    req.log.error(err)
    return reply.code(500).send({ error: ERROR_CODES.INTERNAL, message: '服务器内部错误' })
  })

  registerHealthRoutes(app, db)
  registerClientErrorRoutes(app, db)
  if (!options.publicTest || options.enableAdmin) registerAdminRoutes(app, db)
  registerMailRoutes(app, db, authGuard)
  registerAuthRoutes(app, {
    policy: {
      registration: options.registrationClosed ? 'closed' : options.publicTest ? 'invite' : 'open',
      allowLegacyImport: !options.publicTest && !options.noLegacyImport,
    },
    limitByIp: !!options.publicTest,
    db,
    jwtSecret: options.jwtSecret,
    accessTokenTtlSec: options.accessTokenTtlSec,
    refreshTokenTtlSec: options.refreshTokenTtlSec,
    limiter,
    authGuard,
  })

  // 服务端权威：唯一能改存档的是 GameService（客户端只发意图）
  const service = new GameService(db, new UserLock(), {
    publicTest: options.publicTest,
    startCrystals: options.startCrystals,
    noLegacyImport: options.noLegacyImport,
  })
  const actionLimiter = new WindowLimiter(
    ACCOUNT.ACTION_MAX_PER_WINDOW,
    ACCOUNT.ACTION_WINDOW_MS,
  )
  registerActionRoutes(app, { service, limiter: actionLimiter, authGuard })
  registerSaveRoutes(app, { authGuard, service })
  registerRelicRoutes(app, { authGuard, service })
  registerAccountRoutes(app, { db, authGuard })

  return {
    app,
    db,
    close: async () => {
      await app.close()
      db.close()
    },
  }
}
