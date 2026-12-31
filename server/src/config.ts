/**
 * 服务端配置（环境变量 + 命令行参数）。
 *
 * 优先级：命令行参数 > 环境变量 > 默认值。
 * 命令行参数让 Playwright 的 webServer 能跨平台地指定临时 DB 与端口
 * （npm script 里设置环境变量在 Windows 上需要额外的 cross-env 依赖）。
 */
import { ACCOUNT, type AccessPolicy } from '../../src/core/config/account.ts'

export interface ServerConfig {
  publicTest: boolean
  enableAdmin: boolean
  registration: AccessPolicy['registration']
  behindProxy: boolean
  host: string
  port: number
  /** SQLite 文件路径；`:memory:` 表示内存库（测试用） */
  dbPath: string
  jwtSecret: string
  /** access token 有效期（秒） */
  accessTokenTtlSec: number
  /** refresh token 有效期（秒） */
  refreshTokenTtlSec: number
  /** 允许跨域的来源 */
  corsOrigins: string[]
  /**
   * **灰盒对照测试专用**：新号**起始结晶**的覆盖值（`undefined` = 用 core 的默认值）。
   *
   * ⚠ **生产环境不要设**：设了之后新号的钱包与 `START_RESOURCES` 不一致
   *   （口径分叉 ⇒ 铁律 #5「数值只在一处」被破坏）。
   * ⚠ 只在**建档那一刻**生效：已存在的存档**不受影响**（灰盒是一次性对照）。
   * ⚠ 只改**起始资源**这一项 ⇒ 抽卡价格与概率**一个字都不动**（合规面零改动）。
   */
  startCrystals?: number
  /**
   * **灰盒对照测试专用**：**禁止导入旧档**（`save.import` 一律当作 `save.create`）。
   *
   * ⚠ `false` = 生产口径（旧档照常迁移）⇒ **默认什么都不改**。
   * ⚠ **为什么要它**：脏设备上残留的存量单槽位 `sgw.save.main` 会被客户端
   *   导入给第一个登录的账号 ⇒ 那个账号就不是从本组变体开局的（**变体失效**）。
   */
  noLegacyImport: boolean
}

const DEFAULT_CORS_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  // 截图工具的隔离预览端口（tools/capture/screenshot.ts，AGENTS.md 约定用 4188）
  // ⚠ 漏了它 → 截图场景的账号登录被 CORS 预检拦掉，页面停在登录页找不到「十连」按钮
  'http://127.0.0.1:4188',
  'http://localhost:4188',
]

function argValue(argv: string[], flag: string): string | undefined {
  const i = argv.indexOf(flag)
  if (i < 0) return undefined
  const value = argv[i + 1]
  return value && !value.startsWith('--') ? value : undefined
}

function intOf(value: string | undefined, fallback: number): number {
  if (!value) return fallback
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function loadConfig(
  env: Record<string, string | undefined> = process.env,
  argv: string[] = process.argv.slice(2),
): ServerConfig {
  const publicTest = env.SGW_PUBLIC_TEST === '1' || env.NODE_ENV === 'production'
  const jwtSecret = env.SGW_JWT_SECRET ?? 'dev-only-secret-change-me'
  if (publicTest && jwtSecret.trim().length < ACCOUNT.JWT_SECRET_MIN) {
    throw new Error('测试服必须设置独立的 SGW_JWT_SECRET，至少 ' + ACCOUNT.JWT_SECRET_MIN + ' 位')
  }
  if (publicTest && (env.SGW_START_CRYSTALS || argv.includes('--start-crystals'))) {
    throw new Error('测试服不允许覆盖新号的起始资源')
  }
  // 注册方式独立于生产保护。公开注册仍禁止导档并按来源限流。
  const registration = env.SGW_REGISTRATION ?? 'open'
  if (registration !== 'open' && registration !== 'closed' && (registration !== 'invite' || !publicTest)) {
    throw new Error('SGW_REGISTRATION 配置与服务模式不匹配')
  }
  const origins = (env.SGW_CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  // ⚠ 灰盒对照开关：只在**显式给了正整数**时才覆盖起始结晶（缺省 = 生产口径不动）
  const startCrystalsRaw = argValue(argv, '--start-crystals') ?? env.SGW_START_CRYSTALS
  const startCrystals = Number.parseInt(startCrystalsRaw ?? '', 10)
  const startCrystalsOverride =
    Number.isFinite(startCrystals) && startCrystals > 0 ? startCrystals : undefined

  // ⚠ 灰盒对照开关：**禁止导入旧档**（缺省 = 生产口径照常迁移旧档）
  //   开关形式：`--no-legacy-import` 或 `SGW_NO_LEGACY_IMPORT=1`
  const noLegacyImport =
    argv.includes('--no-legacy-import') ||
    env.SGW_NO_LEGACY_IMPORT === '1' ||
    env.SGW_NO_LEGACY_IMPORT === 'true'

  return {
    publicTest,
    enableAdmin: env.SGW_ENABLE_ADMIN === '1' && env.SGW_BEHIND_PROXY === '1',
    registration,
    behindProxy: env.SGW_BEHIND_PROXY === '1',
    host: argValue(argv, '--host') ?? env.SGW_HOST ?? '127.0.0.1',
    port: intOf(argValue(argv, '--port') ?? env.SGW_PORT, 8787),
    dbPath: argValue(argv, '--db') ?? env.SGW_DB_PATH ?? (publicTest ? 'server/data/playtest.db' : 'server/data/app.db'),
    jwtSecret,
    accessTokenTtlSec: intOf(env.SGW_ACCESS_TOKEN_TTL, ACCOUNT.ACCESS_TOKEN_TTL_SEC),
    refreshTokenTtlSec: intOf(env.SGW_REFRESH_TOKEN_TTL, ACCOUNT.REFRESH_TOKEN_TTL_SEC),
    corsOrigins: publicTest ? [] : origins.length > 0 ? origins : DEFAULT_CORS_ORIGINS,
    startCrystals: startCrystalsOverride,
    noLegacyImport,
  }
}
