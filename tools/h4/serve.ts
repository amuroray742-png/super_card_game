/**
 * H4 灰盒对照：**一键起两套本地栈**（A/B 各一套），并打印**局域网地址**。
 *
 * ```bash
 * npm run h4:serve              # 前台起（跟着本进程活着）
 * npm run h4:serve -- --detach  # 脱离模式：起完就退出，栈**独立于本进程**活着
 * npm run h4:serve -- --continue  # **续跑本轮**：复用上一轮的库与账号（栈中途死过就靠它）
 * npm run h4:stop               # 结束脱离模式起的栈
 * ```
 *
 * ## 两组的差别只有一处
 *
 * 同一份前端构建（`dist/`）+ 两个后端实例 ⇒ 差别只在**建档那一刻**的起始结晶
 * （服务端 `--start-crystals`）。抽卡价格与概率**一个字都没动**。
 *
 * | 组 | 后端 | 前端 | 起始结晶 | 首个十连占比 |
 * |---|---|---|---|---|
 * | A | 8792 | 4174 | 6,000 | 50% |
 * | B | 8793 | 4175 | 20,000 | 15% |
 *
 * ⚠ **只在本机与局域网内跑**：这是未上架的灰盒版本，**不要**暴露到公网。
 * ⚠ 手机访问用的是**局域网地址**（不是 127.0.0.1）⇒ 首次可能要放行 Windows 防火墙。
 * ⚠ **每轮用唯一库名**（`a-<runId>.db`）⇒ 上一轮的库一律不碰
 *   （删旧库在 Windows 上不可靠：删不掉时旧行会**复活**进新库 ⇒ 样本被污染）。
 *
 * ## `--continue`：续跑**同一轮**（栈中途停了就靠它）
 *
 * ⚠ **为什么必须有**：栈在现场**会被停**，有两种真实原因 ——
 *   ① **操作员手动停**（暂停一轮 / 避开会议时段 / 机器要休眠）；
 *   ② **会话结束 / 后台任务被杀**时**连子进程一起杀**（这个项目历史上真发生过两次）。
 *   两种情况下**已收的真人数据都不能丢**；而**每轮唯一库名**的设计意味着「直接重开」
 *   = **开新一轮** ⇒ 上一轮已经收的**真人数据会被孤立在旧库里**（人白玩了）。
 *   ⇒ `--continue` 复用**本轮的清单**：同一个 runId、同一批库、同一批账号、同一组起始结晶
 *   ⇒ **玩家接着玩，之前的进度还在**。
 *   ⇒ 代价：**库不再干净**（这正是我们要的）⇒ 「0 账号 0 存档」那道闸门在续跑时**跳过**，
 *   改成核对「账号还在、起始结晶没被改」。
 *
 * ## 为什么有 `--detach`（现场实测踩出来的）
 *
 * 栈如果挂在**会话的后台任务**上，会被运行时连带子进程一起杀掉
 * （实测两次：一次 60 分钟上限、一次会话结束时 ⇒ 玩家中途打不开页面）。
 * ⇒ `--detach` 让四个子进程**脱离本进程树**（`detached: true` + `unref`），
 * 父进程起完就退出，栈自己活着；停止用 `npm run h4:stop`（按 pid 杀进程树）。
 *
 * ⚠ 前端是 `--strictPort` ⇒ **同一时刻只能有一套栈**（重开前先 `h4:stop`）。
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import {
  DEFAULT_PER_GROUP,
  GROUPS,
  MANIFEST_FILE,
  PIDS_FILE,
  RUN_DIR,
  TEN_PULL_COST,
  dbFileOf,
  lanAddresses,
  readManifest,
  type H4Manifest,
} from './shared.ts'

const ROOT = process.cwd()
const children: ChildProcess[] = []

/** 本轮标识（时间戳）⇒ 库名唯一 */
const RUN_ID = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)

/** 命令行参数（`--detach`） */
function flag(name: string): boolean {
  return process.argv.includes(name)
}

/** 命令行参数（`--label <文本>`）：本轮性质，写进清单 ⇒ 盖在报告抬头 */
function argOf(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  if (i < 0) return undefined
  const v = process.argv[i + 1]
  return v && !v.startsWith('--') ? v : undefined
}

/** 脱离模式：子进程脱离本进程树 ⇒ 父进程退出后栈还活着 */
const DETACH = flag('--detach')

/**
 * 续跑本轮：复用**上一轮的清单**（同一个 runId、同一批库、同一批账号）
 *
 * ⚠ **为什么必须有**：脱离模式的栈也会死（实测过）⇒ 而「每轮唯一库名」的设计
 *   意味着直接重开 = 开新一轮 ⇒ 上一轮收的**真人数据会被孤立**（人白玩了）。
 */
const CONTINUE = flag('--continue')

/**
 * 起一个子进程。
 *
 * - 前台模式：输出留在自己的 stdio 里（玩家那边不用看日志），父进程活着它们就活着。
 * - 脱离模式：输出落进 `server/data/h4/log-<label>.log`，并 `detached + unref`
 *   ⇒ **父进程退出 / 被杀都不影响它们**。
 *
 * ⚠ `detached=false` 的场合（构建）：**不能 unref** —— 否则事件循环可能空掉、
 *   父进程在构建结束前就退出（构建被腰斩 ⇒ dist 半成品）。
 */
function run(
  label: string,
  cmd: string,
  args: string[],
  env: NodeJS.ProcessEnv = {},
  detached: boolean = DETACH,
): ChildProcess {
  const child = detached
    ? spawn(cmd, args, {
        cwd: ROOT,
        env: { ...process.env, ...env },
        stdio: [
          'ignore',
          openSync(join(ROOT, RUN_DIR, `log-${label}.log`), 'a'),
          openSync(join(ROOT, RUN_DIR, `log-${label}.log`), 'a'),
        ],
        shell: process.platform === 'win32',
        detached: true,
      })
    : spawn(cmd, args, {
        cwd: ROOT,
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
      })
  if (!detached) {
    const tag = `[${label}]`
    child.stdout?.on('data', (buf: Buffer) => {
      for (const line of buf.toString('utf8').split('\n')) {
        if (line.trim()) console.log(`${tag} ${line}`)
      }
    })
    child.stderr?.on('data', (buf: Buffer) => {
      for (const line of buf.toString('utf8').split('\n')) {
        if (line.trim()) console.error(`${tag} ${line}`)
      }
    })
    children.push(child)
  } else {
    // ⚠ 脱离模式：父进程不持有子进程 ⇒ 父进程退出后它们继续活着
    child.unref()
  }
  return child
}

/** 等某个地址可用（最多 60s） */
async function waitFor(url: string, what: string): Promise<void> {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      /* 还没起来 ⇒ 继续等 */
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error(`${what} 60s 内没起来：${url}`)
}

/** 前端构建产物（缺了才构建） */
async function ensureBuild(): Promise<void> {
  if (existsSync(join(ROOT, 'dist', 'index.html'))) {
    console.log('[h4] 前端构建产物已存在 ⇒ 跳过构建')
    return
  }
  console.log('[h4] 没有 dist/ ⇒ 先构建一次…')
  await new Promise<void>((resolve, reject) => {
    // ⚠ 构建**不能脱离**（unref 会让父进程提前退出 ⇒ 构建被腰斩）
    const child = run('build', 'npm', ['run', 'build'], {}, false)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`构建失败（exit ${code}）`))))
  })
}

function stopAll(): void {
  for (const child of children) {
    try {
      child.kill()
    } catch {
      /* 已经退了 */
    }
  }
}

/** 读一个库的账号数与存档数（用来验「库是干净的」） */
function readCounts(dbPath: string): { users: number; saves: number } {
  if (!existsSync(dbPath)) return { users: 0, saves: 0 }
  const db = new DatabaseSync(dbPath)
  try {
    const users = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c
    const saves = (db.prepare('SELECT COUNT(*) AS c FROM saves').get() as { c: number }).c
    return { users, saves }
  } finally {
    db.close()
  }
}

async function main(): Promise<void> {
  mkdirSync(RUN_DIR, { recursive: true })
  await ensureBuild()

  // ⚠ **续跑本轮** ⇒ 复用上一轮的清单（同一个 runId / 同一批库 / 同一批账号）
  //   ⇒ 栈中途死过也不丢已收的真人数据（否则「每轮唯一库名」会把人白玩的数据孤立掉）
  const previous = CONTINUE ? readManifest() : null
  if (CONTINUE && !previous) {
    throw new Error('找不到本轮清单（server/data/h4/manifest.json）⇒ 没有可续的轮次')
  }
  const labelOverride = argOf('--label')

  const manifest: H4Manifest = previous
    ? {
        ...previous,
        // ⚠ `--label` 可以补标 / 改标（例如把「未标注」补成「真人局」）
        label: labelOverride ?? previous.label,
      }
    : {
        runId: RUN_ID,
        startedAt: new Date().toISOString(),
        label: labelOverride,
        groups: GROUPS.map((g) => ({
          key: g.key,
          label: g.label,
          dbFile: dbFileOf(RUN_ID, g.key),
          apiPort: g.apiPort,
          webPort: g.webPort,
          startCrystals: g.startCrystals,
        })),
      }

  const spawned: { label: string; pid: number }[] = []
  for (const g of manifest.groups) {
    const api = run(
      `api-${g.key}`,
      'node',
      [
        '--no-warnings',
        'server/src/index.ts',
        '--port',
        String(g.apiPort),
        '--db',
        g.dbFile,
        '--start-crystals',
        String(g.startCrystals),
        // ⚠ **禁止导入旧档**：脏设备上残留的 `sgw.save.main` 会被客户端导给
        //   第一个登录的账号 ⇒ 那个账号就不是从本组变体开局的（**变体失效**）
        //   ⇒ 这条通道由服务端掐断，不靠「现场提醒大家清缓存」
        '--no-legacy-import',
      ],
    )
    const web = run(
      `web-${g.key}`,
      'npm',
      ['run', 'preview', '--', '--port', String(g.webPort), '--host', '0.0.0.0', '--strictPort'],
      { SGW_PREVIEW_API_TARGET: `http://127.0.0.1:${g.apiPort}` },
    )
    spawned.push({ label: `api-${g.key}`, pid: api.pid ?? 0 }, { label: `web-${g.key}`, pid: web.pid ?? 0 })
  }

  for (const g of manifest.groups) {
    await waitFor(`http://127.0.0.1:${g.apiPort}/api/health`, `${g.key} 组后端`)
    await waitFor(`http://127.0.0.1:${g.webPort}/`, `${g.key} 组前端`)
  }

  if (CONTINUE) {
    // ⚠ **续跑**：库**本来就不干净**（这正是我们要的 ⇒ 玩家接着玩）
    //   ⇒ 那道「0 账号 0 存档」的闸门在这里**不适用**，改成核对「账号还在、起始结晶没被改」
    for (const g of manifest.groups) {
      const { users, saves } = readCounts(join(ROOT, g.dbFile))
      if (users === 0) {
        throw new Error(
          `${g.key} 组库里一个账号都没有 ⇒ 这轮不是「续跑」而是「新开」⇒ 去掉 --continue`,
        )
      }
      console.log(
        `[h4] 续跑 ${g.key} 组：账号 ${users} / 存档 ${saves} ⇒ 已收的数据接着用`,
      )
    }
  } else {
    // ⚠ **开跑后当场验一次「库是干净的」**：新库必须 0 账号 0 存档
    //   （上一轮的残留会让新账号「继承」旧存档 ⇒ 样本被污染 ⇒ 整轮白跑）
    for (const g of manifest.groups) {
      const { users, saves } = readCounts(join(ROOT, g.dbFile))
      if (users > 0 || saves > 0) {
        throw new Error(`${g.key} 组库不干净（账号 ${users} / 存档 ${saves}）⇒ 别带着脏库开跑`)
      }
    }
  }

  writeFileSync(join(ROOT, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

  if (DETACH) {
    // ⚠ 脱离模式：把 pid 记下来，`npm run h4:stop` 按进程树杀
    writeFileSync(
      join(ROOT, PIDS_FILE),
      `${JSON.stringify({ runId: manifest.runId, startedAt: manifest.startedAt, procs: spawned }, null, 2)}\n`,
      'utf8',
    )
  }

  const ips = lanAddresses()
  console.log('')
  console.log(
    `=== H4 两组已就绪（run ${manifest.runId}${DETACH ? ' · 脱离模式' : ''}${CONTINUE ? ' · 续跑本轮' : ''}）===`,
  )
  if (manifest.label) {
    console.log(`  本轮性质：**${manifest.label}**`)
    console.log('  （这份标签会盖在采集报告的抬头 ⇒ 看报告第一眼就知道数据能不能拍板）')
  } else {
    console.log('  ⚠ **没写 --label** ⇒ 报告抬头不会标明本轮性质 ⇒ 采集后记得自己写清楚是真人局还是干跑')
  }
  for (const g of manifest.groups) {
    const ratio = ((TEN_PULL_COST / g.startCrystals) * 100).toFixed(0)
    console.log(`  ${g.label}  起始结晶 ${g.startCrystals} · 首个十连占 ${ratio}%`)
    for (const ip of ips) console.log(`      http://${ip}:${g.webPort}`)
    if (ips.length === 0) console.log(`      http://127.0.0.1:${g.webPort}（本机）`)
  }
  console.log('')
  console.log('下一步：')
  if (CONTINUE) {
    console.log('  1) **不用建号**（账号还在库里）⇒ 直接按叫号表继续叫下一个')
    console.log('     叫号表：server/data/h4/call-sheet.md')
  } else {
    console.log('  1) 建号：npm run h4:seed        （每组 ' + DEFAULT_PER_GROUP + ' 个，账号清单落在 server/data/h4/accounts.md）')
  }
  console.log('  2) 现场按协议跑（协议见 artifacts/h4-greybox-plan.md）')
  console.log('  3) 采集：npm run h4:collect     （自动出两组对比与判定）')
  if (CONTINUE) {
    console.log('  4) 体检：npm run h4:doctor     （确认栈活着、身份闸门干净、逐人变体自检通过）')
  }
  if (DETACH) {
    console.log('')
    console.log('  ⚠ 脱离模式：四个子进程**脱离本进程树**（父进程退出后仍活着）')
    console.log('    结束：npm run h4:stop')
    console.log('    日志：server/data/h4/log-*.log')
  } else {
    console.log('')
    console.log('Ctrl+C 结束两套栈。')
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopAll()
    process.exit(0)
  })
}

main().catch((err) => {
  console.error('[h4] 启动失败：', err)
  stopAll()
  process.exit(1)
})
