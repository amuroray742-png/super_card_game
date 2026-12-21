/**
 * 服务端进程入口。
 *
 * 用法：
 *   npm run server:start                       # 默认 127.0.0.1:8787，DB 落在 server/data/app.db
 *   npm run server:start -- --port 9000 --db /tmp/x.db
 */
import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'

const config = loadConfig()

const { app, close } = buildApp({ ...config, logger: true })

app
  .listen({ host: config.host, port: config.port })
  .then(() => {
    console.log(`[server] 已启动 http://${config.host}:${config.port}（DB: ${config.dbPath}）`)
  })
  .catch((err) => {
    console.error('[server] 启动失败', err)
    process.exit(1)
  })

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void close().then(() => process.exit(0))
  })
}
