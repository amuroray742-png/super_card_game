/** 单独的备份进程，无网络。重启时按最近有效快照的年龄续排，避免重启耗尽保留份数。 */
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HOUR = 60 * 60 * 1000
const interval = 6 * HOUR
const retry = HOUR / 12
const db = process.env.SGW_DB_PATH
if (!db) throw new Error('请指定 SGW_DB_PATH')
const dir = process.env.SGW_BACKUP_DIR || join(dirname(db), 'backups')
const script = fileURLToPath(new URL('./db-backup.mjs', import.meta.url))

function age() {
  let latest = 0
  try {
    for (const f of readdirSync(dir)) {
      if (!/^app-\d{8}-\d{6}(-\d{3})?\.db$/.test(f)) continue
      const stat = statSync(join(dir, f))
      if (stat.isFile() && stat.size > 0) latest = Math.max(latest, stat.mtimeMs)
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  return latest && latest <= Date.now() ? Date.now() - latest : Infinity
}

function tick() {
  let wait = retry
  try {
    if (age() >= interval) {
      execFileSync(process.execPath, ['--no-warnings', script], { stdio: 'inherit' })
    }
    wait = Math.max(retry, interval - age())
  } catch (error) {
    console.error('[backup] 执行失败，稍后重试', error.message)
    if (process.argv.includes('--once')) process.exitCode = 1
  }
  if (!process.argv.includes('--once')) setTimeout(tick, wait)
}

if (process.argv.includes('--check')) {
  if (age() > interval + retry) {
    console.error('[backup] 尚无可用快照或快照过期')
    process.exitCode = 1
  }
} else tick()
