import { existsSync } from 'node:fs'
import { loadConfig } from './config.ts'
import { openDb } from './db.ts'
import { issueInvites } from './invites.ts'

const config = loadConfig()
if (!config.publicTest || !existsSync(config.dbPath)) {
  throw new Error('请先启动测试服，并在同一数据卷中执行发码命令')
}
const db = openDb(config.dbPath)
try {
  const command = process.argv[2]
  if (command === 'count') {
    const row = db.prepare('SELECT COUNT(*) AS n FROM registration_invites WHERE expires_at > ?').get(Date.now())
    console.log('未使用且有效的邀请码数量', row?.n)
  } else if (command === 'revoke-all') {
    console.log('已撤销未使用的邀请码', db.prepare('DELETE FROM registration_invites').run().changes)
  } else if (command === 'issue') {
    if (!process.stdout.isTTY) throw new Error('请在交互终端发码，避免邀请码进入日志')
    const batch = issueInvites(db, Number(process.argv[3]), Date.now())
    console.log('一次性邀请码，仅在此显示。有效期至', new Date(batch.expiresAt).toISOString())
    console.log(batch.codes.join('\n'))
  } else throw new Error('用法 npm run invites -- issue 数量 | count | revoke-all')
} finally {
  db.close()
}
