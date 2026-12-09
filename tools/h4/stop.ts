/**
 * H4 灰盒对照：**结束脱离模式起的栈**。
 *
 * ```bash
 * npm run h4:stop
 * ```
 *
 * ⚠ 按 `server/data/h4/pids.json` 里的 pid **杀整棵进程树**
 *   （前端是 `npm run preview` ⇒ npm 下面还挂着 vite ⇒ 只杀 npm 会留下 vite 占着 4174/4175）。
 * ⚠ 没起过脱离模式的栈 ⇒ 本命令**不做事**（不会误杀别的进程）。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { PIDS_FILE } from './shared.ts'

interface PidsFile {
  runId: string
  startedAt: string
  procs: { label: string; pid: number }[]
}

/** 调 Windows 的 taskkill（杀进程树） */
function taskkill(pid: number): boolean {
  const res = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
  return res.status === 0
}

function main(): void {
  const path = join(process.cwd(), PIDS_FILE)
  if (!existsSync(path)) {
    console.log('[h4] 没有 pids 文件 ⇒ 没有脱离模式起的栈（本命令不做任何事）')
    return
  }
  let data: PidsFile
  try {
    data = JSON.parse(readFileSync(path, 'utf8')) as PidsFile
  } catch {
    console.error('[h4] pids 文件读不出来 ⇒ 手动检查 4174 / 4175 / 8792 / 8793 是否还占着')
    process.exit(1)
  }
  console.log(`[h4] 结束 run ${data.runId} 的栈：`)
  for (const p of data.procs) {
    if (!p.pid) continue
    // ⚠ `/T` = 连子进程一起杀（npm → vite 这条链必须一起收）
    console.log(`  ${p.label} (pid ${p.pid}) ⇒ ${taskkill(p.pid) ? '已结束' : '没找到（可能已退出）'}`)
  }
  try {
    rmSync(path, { force: true })
    console.log('[h4] 已清理 pids 文件')
  } catch {
    console.log('[h4] ⚠ pids 文件清不掉（下次 stop 会再报一次）—— 手动删 server/data/h4/pids.json')
  }
}

main()
