/**
 * H4 灰盒对照：**开跑前体检**（一次把「现场会翻车的点」全查掉）。
 *
 * ```bash
 * npm run h4:doctor
 * ```
 *
 * ⚠ **为什么要有它**：这一轮要坐 **40 个真人**（每组 20）⇒ 现场翻车一次就白跑一轮。
 *   历史上翻过的车：**栈被会话后台任务杀掉**（玩家中途打不开页面，实测两次）、
 *   **手机连不上局域网地址**（防火墙拦入站，本机自测通 ≠ 手机能连）、
 *   **玩家带着旧会话进来**（客户端自动恢复登录 ⇒ 数据落在别的账号下，不被计入）、
 *   **库不干净**（上一轮残留 ⇒ 新账号「继承」旧存档）。
 *   ⇒ 这四类全部在这里**开跑前**查掉，别等第一个玩家来了才发现。
 *
 * ⚠ **只读**：本脚本**不改任何数据**（只读库、只探端口、只查防火墙规则）。
 *   ⇒ 可以随时重复跑。
 */
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACCOUNTS_FILE,
  COST_PER_PULL,
  DEFAULT_PER_GROUP,
  GROUPS,
  MANIFEST_FILE,
  PIDS_FILE,
  RUN_DIR,
  lanAddresses,
  readManifest,
} from './shared.ts'
import { VARIANT_CHECK_TOLERANCE } from './judge.ts'

type Level = 'ok' | 'warn' | 'bad'

interface Check {
  name: string
  level: Level
  detail: string
  /** 怎么修 */
  fix?: string
}

const checks: Check[] = []

function add(name: string, level: Level, detail: string, fix?: string): void {
  checks.push({ name, level, detail, fix })
}

/** 探一个地址（只做 GET，不带凭据） */
async function probe(url: string): Promise<number | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    return res.status
  } catch {
    return null
  }
}

/** 源目录里最新的 mtime（用来查「dist 比源码旧 ⇒ 测的是旧构建」） */
function newestMtime(dir: string): number {
  let newest = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) newest = Math.max(newest, newestMtime(p))
    else newest = Math.max(newest, statSync(p).mtimeMs)
  }
  return newest
}

/**
 * 防火墙规则在不在
 *
 * ⚠ **用 `netsh` 而不是 `Get-NetFirewallRule`**：后者读规则要**管理员权限**
 *   （实测非提权 shell 报 `Access is denied` ⇒ 会被误判成「规则不存在」⇒ **假警报**）。
 *   `netsh advfirewall firewall show rule` 不需要提权。
 */
function firewallRule(): { ok: boolean; note: string } {
  const res = spawnSync(
    'netsh',
    ['advfirewall', 'firewall', 'show', 'rule', 'name=H4 greybox'],
    { encoding: 'utf8', timeout: 20_000 },
  )
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`
  if (!/Rule Name/i.test(out)) {
    return { ok: false, note: '没查到「H4 greybox」规则 ⇒ 手机连局域网地址可能被拦' }
  }
  const enabled = /Enabled:\s*Yes/i.test(out)
  const inbound = /Direction:\s*In\b/i.test(out)
  const allow = /Action:\s*Allow/i.test(out)
  const ports = /LocalPort:\s*([\d,]+)/i.exec(out)?.[1] ?? '?'
  if (enabled && inbound && allow) {
    return { ok: true, note: `Enabled / Inbound / Allow，端口 ${ports}` }
  }
  return { ok: false, note: `规则存在但状态不对（Enabled=${enabled} Inbound=${inbound} Allow=${allow}）` }
}

async function main(): Promise<void> {
  console.log('[h4] ===== 开跑前体检 =====')
  console.log('')

  // ① 清单
  const manifest = readManifest()
  if (!manifest) {
    add('本轮清单', 'bad', `找不到 ${MANIFEST_FILE} ⇒ 还没起栈`, '先跑 `npm run h4:serve -- --detach`')
    report()
    return
  }
  add('本轮清单', 'ok', `run ${manifest.runId}（起于 ${manifest.startedAt}）`)

  // ② 脱离模式的 pid 记录（前台模式的栈会跟着会话死）
  const pidsPath = join(process.cwd(), PIDS_FILE)
  if (existsSync(pidsPath)) {
    add('脱离模式', 'ok', `pids 已记录（${PIDS_FILE}）⇒ 栈不挂在会话进程树上`)
  } else {
    add(
      '脱离模式',
      'warn',
      '没有 pids 记录 ⇒ 栈是前台模式起的 ⇒ **会话结束 / 后台任务被杀时会连子进程一起杀**',
      '改用 `npm run h4:serve -- --detach`（收工 `npm run h4:stop`）',
    )
  }

  // ③ 四个地址
  for (const g of manifest.groups) {
    const web = await probe(`http://127.0.0.1:${g.webPort}/`)
    const api = await probe(`http://127.0.0.1:${g.apiPort}/api/health`)
    if (web === 200 && api === 200) {
      add(`${g.key} 组栈`, 'ok', `前端 ${g.webPort} 与后端 ${g.apiPort} 都在（200）`)
    } else {
      add(
        `${g.key} 组栈`,
        'bad',
        `前端 ${g.webPort} → ${web ?? '连不上'}；后端 ${g.apiPort} → ${api ?? '连不上'}`,
        '栈掉了 ⇒ `npm run h4:stop` 后 `npm run h4:serve -- --detach` 重起（**别让玩家对着死页面**）',
      )
    }
  }

  // ④ 库：账号数 / 存档数 / 残留 / 身份闸门
  for (const mg of manifest.groups) {
    // ⚠ **账号前缀不在清单里**（清单只记库与端口）⇒ 从 `shared.ts` 的组定义取（单一来源）
    const def = GROUPS.find((x) => x.key === mg.key)
    const prefix = def?.usernamePrefix ?? ''
    const g = { key: mg.key, dbFile: mg.dbFile, usernamePrefix: prefix }
    const dbPath = join(process.cwd(), g.dbFile)
    if (!existsSync(dbPath)) {
      add(`${g.key} 组库`, 'bad', `库文件不存在：${g.dbFile}`, '重起栈')
      continue
    }
    const db = new DatabaseSync(dbPath)
    try {
      const users = db.prepare('SELECT id, username, created_at FROM users').all() as {
        id: number
        username: string
        created_at: number
      }[]
      const saves = db.prepare('SELECT user_id, payload FROM saves').all() as {
        user_id: number
        payload: string
      }[]
      const saveByUser = new Map(saves.map((s) => [s.user_id, s.payload]))

      const own = users.filter((u) => u.username.startsWith(g.usernamePrefix))
      if (own.length === 0) {
        add(`${g.key} 组建号`, 'bad', '一个本组账号都没有 ⇒ 还没建号', '跑 `npm run h4:seed`')
      } else if (own.length !== DEFAULT_PER_GROUP) {
        add(
          `${g.key} 组建号`,
          'warn',
          `本组 ${own.length} 个账号（口径是 ${DEFAULT_PER_GROUP}）`,
          '数量不对 ⇒ 要么补建（`npm run h4:seed`），要么在报告里写明实际 n',
        )
      } else {
        add(`${g.key} 组建号`, 'ok', `${own.length} 个账号`)
      }

      const played = own.filter((u) => saveByUser.has(u.id))
      add(
        `${g.key} 组进度`,
        'ok',
        `${played.length} 人已开跑（分母 ${own.length}）${played.length ? '：' + played.map((u) => u.username).join(' / ') : ''}`,
      )

      // ⚠ 身份闸门：组外账号却有存档 ⇒ 有人带着旧会话在玩 ⇒ 他的数据不被计入
      const outsiders = users.filter((u) => !u.username.startsWith(g.usernamePrefix) && saveByUser.has(u.id))
      if (outsiders.length > 0) {
        add(
          `${g.key} 组身份闸门`,
          'bad',
          `**${outsiders.length} 个组外账号有存档**：${outsiders.map((u) => u.username).join(' / ')}` +
            ' ⇒ 多半是**带着旧会话来的**（客户端会自动恢复登录）⇒ 他们的数据**不被计入**',
          '让这些人**当场补测**：退出登录 / 清站点数据后用清单里的号重玩一遍',
        )
      } else {
        add(`${g.key} 组身份闸门`, 'ok', '没有组外账号带存档')
      }

      // ⚠ 残留：存档比账号还老 ⇒ 上一轮的存档混进来了
      const stale: string[] = []
      // ⚠ **逐人变体自检**：起始池估计（结余 + 已花）应 ≈ 本组起始结晶
      //   ⇒ 不对 = 这个账号**不是**从本组的变体开局的（最常见：脏设备把旧档导进来了）
      const offVariant: string[] = []
      const startCrystals = mg.startCrystals
      for (const u of own) {
        const payload = saveByUser.get(u.id)
        if (!payload) continue
        try {
          const body = JSON.parse(payload) as {
            createdAt?: number
            player?: { crystals?: number }
            stats?: { totalPulls?: number }
          }
          if (body.createdAt && u.created_at && body.createdAt < u.created_at - 60_000) {
            stale.push(u.username)
          }
          const crystals = body.player?.crystals ?? 0
          const pulls = body.stats?.totalPulls ?? 0
          const pool = crystals + pulls * COST_PER_PULL
          if (Math.abs(pool - startCrystals) > VARIANT_CHECK_TOLERANCE) {
            offVariant.push(`${u.username}(池 ${pool} ≠ ${startCrystals})`)
          }
        } catch {
          /* 存档解析不了就跳过 */
        }
      }
      if (stale.length > 0) {
        add(
          `${g.key} 组残留存档`,
          'bad',
          `**${stale.length} 个账号带着上一轮的存档**：${stale.join(' / ')} ⇒ 这轮数据不可信`,
          '**重开一轮**（别在脏库上继续跑）',
        )
      } else {
        add(`${g.key} 组残留存档`, 'ok', '没有「存档比账号还老」的账号')
      }
      if (offVariant.length > 0) {
        add(
          `${g.key} 组变体自检（逐人）`,
          'bad',
          `**${offVariant.length} 个账号的起始池不对**：${offVariant.join(' / ')}` +
            ' ⇒ 这些人**不是**从本组变体开局的（最常见：设备没清干净，旧档被导进来了）',
          '**让这些人当场补测**：清掉该站点的数据（退出登录 / 无痕窗口）后用叫号表里的号重玩',
        )
      } else {
        add(
          `${g.key} 组变体自检（逐人）`,
          'ok',
          `有档账号的起始池都 ≈ ${startCrystals}（容差 ±${VARIANT_CHECK_TOLERANCE}）`,
        )
      }
    } finally {
      db.close()
    }
  }

  // ⑤ 账号清单
  const accountsPath = join(process.cwd(), ACCOUNTS_FILE)
  if (!existsSync(accountsPath)) {
    add('账号清单', 'bad', `找不到 ${ACCOUNTS_FILE} ⇒ 现场没号可发`, '跑 `npm run h4:seed`')
  } else {
    const text = readFileSync(accountsPath, 'utf8')
    const rows = text.split('\n').filter((l) => /`h4[ab]\d{2}`/.test(l))
    if (rows.length !== DEFAULT_PER_GROUP * 2) {
      add(
        '账号清单',
        'warn',
        `清单里 ${rows.length} 行账号（口径 ${DEFAULT_PER_GROUP * 2}）⇒ 清单与建号对不上`,
        '重跑 `npm run h4:seed`',
      )
    } else {
      add('账号清单', 'ok', `${rows.length} 行账号（A/B 各 ${DEFAULT_PER_GROUP}）`)
    }
  }

  // ⑥ 防火墙
  const fw = firewallRule()
  if (fw.ok) {
    add('防火墙', 'ok', `「H4 greybox」规则在（${fw.note}）`)
  } else {
    add(
      '防火墙',
      'warn',
      fw.note,
      '手机可能连不上局域网地址 ⇒ 管理员 PowerShell 跑 `server/data/h4/add-fw-rule.ps1`，' +
        '**然后用手机先开一遍登录页**',
    )
  }

  // ⑦ 前端构建产物
  const distIndex = join(process.cwd(), 'dist', 'index.html')
  if (!existsSync(distIndex)) {
    add('前端构建', 'bad', '没有 dist/index.html ⇒ 前端起不来', '跑 `npm run build`')
  } else {
    const distMtime = statSync(distIndex).mtimeMs
    const srcMtime = existsSync(join(process.cwd(), 'src'))
      ? newestMtime(join(process.cwd(), 'src'))
      : 0
    if (srcMtime > distMtime) {
      add(
        '前端构建',
        'warn',
        'dist 比源码旧 ⇒ 现场测的是**旧构建**',
        '跑 `npm run build` 后重启栈（`h4:stop` → `h4:serve -- --detach`）',
      )
    } else {
      add('前端构建', 'ok', 'dist 是最新的')
    }
  }

  // ⑧ 局域网地址
  const ips = lanAddresses()
  if (ips.length === 0) {
    add('局域网地址', 'bad', '取不到局域网 IP ⇒ 手机连不上', '确认已连 Wi-Fi / 有线网')
  } else {
    add('局域网地址', 'ok', ips.map((ip) => `http://${ip}:4174` ).join('  ') + '（A） / 同 IP :4175（B）')
  }

  report()

  console.log('')
  console.log('[h4] 玩家那边只要这两条（**别告诉他们属于哪组**）：')
  for (const g of manifest.groups) {
    const ip = ips[0] ?? '127.0.0.1'
    console.log(`  ${g.key} 组： http://${ip}:${g.webPort}/   账号见 ${ACCOUNTS_FILE}`)
  }
  console.log(`  口令统一：见 ${ACCOUNTS_FILE}（别发给玩家的那份清单之外的东西）`)
  console.log('')
  console.log('[h4] 开跑前最后一步：**用手机先打开一遍登录页**（确认能进、不会被防火墙拦）。')
}

function report(): void {
  const mark: Record<Level, string> = { ok: '✓', warn: '⚠', bad: '✗' }
  for (const c of checks) {
    console.log(`  ${mark[c.level]} ${c.name}：${c.detail}`)
    if (c.level !== 'ok' && c.fix) console.log(`      ⇒ ${c.fix}`)
  }
  const bad = checks.filter((c) => c.level === 'bad').length
  const warn = checks.filter((c) => c.level === 'warn').length
  console.log('')
  if (bad > 0) {
    console.log(`[h4] ⛔ **${bad} 项硬伤、${warn} 项提醒** ⇒ **先别叫第一个玩家**，按上面的「⇒」修完再跑。`)
    process.exitCode = 1
  } else if (warn > 0) {
    console.log(`[h4] ⚠ **无硬伤，${warn} 项提醒** ⇒ 可以开跑，但提醒项自己心里有数。`)
  } else {
    console.log('[h4] ✅ **全部通过** ⇒ 可以开跑。')
  }
}

main().catch((err) => {
  console.error('[h4] 体检脚本出错：', err)
  process.exit(1)
})
