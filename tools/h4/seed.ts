/**
 * H4 灰盒对照：**批量建号**（现场不用手打 40 个账号）。
 *
 * ```bash
 * npm run h4:seed                 # 每组 20 个（DEFAULT_PER_GROUP）
 * npm run h4:seed -- --per-group 6
 * ```
 *
 * ⚠ 建号**不建档**：存档是玩家**第一次打开游戏**时由服务端建的
 *   （`save.create`）⇒ 起始结晶的覆盖在那时才生效 ⇒ 变体不会串台。
 * ⚠ 清单落在 `server/data/h4/accounts.md`（**不入库**：里面有口令）。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACCOUNTS_FILE,
  CALL_SHEET_FILE,
  DEFAULT_PASSWORD,
  DEFAULT_PER_GROUP,
  GROUPS,
  RUN_DIR,
  readManifest,
} from './shared.ts'

interface SeedRow {
  group: 'A' | 'B'
  username: string
  password: string
  url: string
  created: boolean
  note: string
}

function argOf(argv: string[], flag: string): string | undefined {
  const i = argv.indexOf(flag)
  if (i < 0) return undefined
  const v = argv[i + 1]
  return v && !v.startsWith('--') ? v : undefined
}

async function register(apiPort: number, username: string, password: string): Promise<SeedRow> {
  const base = `http://127.0.0.1:${apiPort}`
  try {
    const res = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    if (res.status === 201) {
      return { group: 'A', username, password, url: base, created: true, note: '已建' }
    }
    const body = (await res.json().catch(() => ({}))) as { code?: string; message?: string }
    const note = res.status === 409 ? '已存在（跳过）' : `${res.status} ${body.code ?? ''} ${body.message ?? ''}`
    return { group: 'A', username, password, url: base, created: false, note }
  } catch (err) {
    return {
      group: 'A',
      username,
      password,
      url: base,
      created: false,
      note: `连不上后端（${String(err)}）`,
    }
  }
}

async function main(): Promise<void> {
  const perGroup = Number.parseInt(
    argOf(process.argv.slice(2), '--per-group') ?? String(DEFAULT_PER_GROUP),
    10,
  )
  const password = argOf(process.argv.slice(2), '--password') ?? DEFAULT_PASSWORD
  const only = argOf(process.argv.slice(2), '--group')?.toUpperCase()

  // ⚠ 端口与库都取**本轮清单**（`h4:serve` 写的）⇒ 不会打到上一轮的库上
  const manifest = readManifest()
  if (!manifest) {
    console.error('[h4] 找不到本轮清单（server/data/h4/manifest.json）⇒ 先跑 `npm run h4:serve`')
    process.exit(1)
  }
  const portOf = (key: 'A' | 'B'): number =>
    manifest.groups.find((g) => g.key === key)?.apiPort ?? GROUPS.find((g) => g.key === key)!.apiPort

  mkdirSync(RUN_DIR, { recursive: true })

  const rows: SeedRow[] = []
  for (const g of GROUPS) {
    if (only && only !== g.key) continue
    for (let i = 1; i <= perGroup; i += 1) {
      const username = `${g.usernamePrefix}${String(i).padStart(2, '0')}`
      const row = await register(portOf(g.key), username, password)
      rows.push({ ...row, group: g.key })
    }
    console.log(`[h4] ${g.label}：建了 ${rows.filter((r) => r.group === g.key && r.created).length} 个`)
  }

  const lines: string[] = []
  lines.push('# H4 现场账号清单（测完即弃；**不入库**）')
  lines.push('')
  lines.push('> 玩家只需要知道：**地址 + 用户名 + 口令**。别告诉他们属于哪组。')
  lines.push('')
  for (const g of GROUPS) {
    lines.push(`## ${g.label}`)
    lines.push('')
    lines.push(`- 前端地址（手机打开）：\`http://<本机局域网IP>:${g.webPort}/\`（脚本会打印实际地址）`)
    lines.push('')
    lines.push('| # | 用户名 | 口令 | 状态 |')
    lines.push('|---|---|---|---|')
    for (const r of rows.filter((x) => x.group === g.key)) {
      lines.push(`| ${r.username.slice(-2)} | \`${r.username}\` | \`${r.password}\` | ${r.note} |`)
    }
    lines.push('')
  }
  writeFileSync(join(process.cwd(), ACCOUNTS_FILE), `${lines.join('\n')}\n`, 'utf8')

  // ⚠ **叫号表**：把「交替 A/B 的实叫顺序」摊平 ⇒ 观察员顺着往下念即可
  //   （顺序即分配 ⇒ 杜绝「A 组总在上午、B 组总在下午」的时段效应）
  const callLines: string[] = []
  callLines.push(`# H4 现场叫号表（每组 ${perGroup} 人 · 交替 A/B）`)
  callLines.push('')
  callLines.push('> **顺着往下叫** ⇒ 顺序即分配（A、B、A、B…）。别跳着叫。')
  callLines.push('> 一个号只用一次；玩完把这行填了，账号作废。')
  callLines.push('> **别把「组」告诉玩家**（也别让他们看到这张表）。')
  callLines.push('')
  callLines.push('| # | 组 | 账号 | 口令 | 看概率公示？ | 十连时犹豫/退出？ | 玩了(分) | 备注 |')
  callLines.push('|---|---|---|---|---|---|---|---|')
  const byGroup = new Map(GROUPS.map((g) => [g.key, rows.filter((r) => r.group === g.key)]))
  let idx = 0
  for (let i = 1; i <= perGroup; i += 1) {
    for (const g of GROUPS) {
      const r = byGroup.get(g.key)?.[i - 1]
      if (!r) continue
      idx += 1
      callLines.push(
        `| ${idx} | ${g.key} | \`${r.username}\` | \`${r.password}\` |  |  |  |  |`,
      )
    }
  }
  callLines.push('')
  writeFileSync(join(process.cwd(), CALL_SHEET_FILE), `${callLines.join('\n')}\n`, 'utf8')

  console.log('')
  for (const g of GROUPS) {
    const own = rows.filter((r) => r.group === g.key)
    const failed = own.filter((r) => !r.created && !r.note.startsWith('已存在'))
    console.log(`  ${g.label}：${own.length} 个（新建 ${own.filter((r) => r.created).length}，异常 ${failed.length}）`)
    if (failed.length) console.log(`    ⚠ 异常：${failed.map((f) => `${f.username}(${f.note})`).join(' / ')}`)
  }
  console.log('')
  console.log(`清单已写入 ${ACCOUNTS_FILE}`)
  console.log(`叫号表已写入 ${CALL_SHEET_FILE}（交替 A/B 的实叫顺序）`)
  console.log('口令统一：', password)
}

main().catch((err) => {
  console.error('[h4] 建号失败：', err)
  process.exit(1)
})
