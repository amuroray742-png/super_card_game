/**
 * H4 灰盒对照：**自动采集**两组的漏斗数据 → 出对比与判定。
 *
 * ```bash
 * npm run h4:collect
 * ```
 *
 * ## 主指标
 *
 * **「首日进入主线补给」** = `save.tutorial.modules.main_idle.started === true`
 * （首胜之后主线补给教学被触发 ⇒ 玩家真的进了那条线）。
 *
 * ⚠ 「首日」在本次口径下 = **该次会话内**（单局 10–15 分钟，远小于 24h）；
 *   若有人隔天才回来，脚本会单独标出来。
 *
 * ## 判定
 *
 * 两组主指标比例差 ≥ **15 个百分点** ⇒ 达到设计稿 §13.7 的 H4 判据。
 * ⚠ **同时打印 Fisher 精确检验的 p 值**：每组 20 人时，15pp 的差异**仍可能**是噪声
 *   ⇒ 按 §13.7「单次对照不作数」，**p ≥ 0.05（α）时结论只能是「再跑一轮」**，不能据此拍板。
 *
 * ## 首战胜率（**一等混淆项**）
 *
 * ⚠ 主指标的触发谓词是 `campaign.clearedStage >= 1` ⇒ **先赢下第一场战斗**才可能点亮。
 *   ⇒ 两组首战胜率差得显著时，主指标的差异就**可能整段来自战斗运气**，
 *   而不是「起始资源花掉的占比」⇒ 这种情况下**不许拍板**（判定档 `confounded`）。
 *   ⇒ 报告里**必须**把两组首战胜率、差值、它自己的 Fisher p 一起写出来。
 */
import { DatabaseSync } from 'node:sqlite'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  COST_PER_PULL,
  FIRST_DAY_MS,
  GROUPS,
  REPORT_FILE,
  TEN_PULL_COST,
  readManifest,
  type H4Group,
} from './shared.ts'
import {
  CONFOUND_MIN_DIFF_PP,
  SIGNIFICANCE_P,
  VARIANT_CHECK_TOLERANCE,
  VERDICT_THRESHOLD_PP,
  checkVariant,
  judgeH4WithConfound,
} from './judge.ts'

interface SaveBodyLike {
  createdAt?: number
  savedAt?: number
  player?: { crystals?: number }
  stats?: { totalPulls?: number }
  campaign?: { clearedStage?: number }
  gacha?: { history?: { at?: number }[] }
  tutorial?: { openingStep?: number; modules?: Record<string, { started?: boolean; done?: boolean }> }
  idle?: { channels?: { main?: { effectiveMs?: number } } }
}

interface PersonRow {
  username: string
  hasSave: boolean
  /** 存档比账号还老 ⇒ 上一轮的残留（库没清干净） */
  stale: boolean
  startCrystals: number | null
  firstPullSec: number | null
  pulls: number
  /** 本人实际花掉的结晶（抽数 × 单抽价；单抽与十连同价 ⇒ 可精确还原） */
  spent: number
  /** 本人花掉的结晶占**本组起始池**的比例（0.5 = 花掉一半） */
  spentShare: number
  /**
   * 「起始池估计」= 当前结余 + 已花掉的结晶 = 本组的起始结晶 + 小额收入（签到等）
   *
   * ⚠ **与抽数无关**（抽得多的组两项同向变动）⇒ 用它做变体自检，
   *   不会因为「两组抽数不一样」而误报变体没生效。
   */
  pool: number
  firstWin: boolean
  mainSupplyStarted: boolean
  mainSupplyDone: boolean
  mainIdleMin: number
  openingStep: number
  playedMin: number | null
  lateDay: boolean
}

/** 一组的采集结果：组内逐人 + **组外的可疑账号** */
interface GroupRead {
  rows: PersonRow[]
  /**
   * ⚠ **组外但有存档的账号**（用户名不以本组前缀开头）
   *
   * ⇒ 说明**有人在别的身份下玩过**（最常见：浏览器里还留着上一次的会话 ⇒
   * 客户端自动恢复登录 ⇒ 玩家实际玩的是**另一个账号** ⇒ 他的数据**不会被计入**）
   * ⇒ 这类人必须**当场补测**（退出登录 / 清站点数据后用清单里的号重玩），否则样本是残的。
   */
  outsiders: string[]
}

function readGroup(group: H4Group, dbFile: string): GroupRead {
  const dbPath = join(process.cwd(), dbFile)
  if (!existsSync(dbPath)) return { rows: [], outsiders: [] }
  const db = new DatabaseSync(dbPath)
  try {
    const users = db
      .prepare('SELECT id, username, created_at FROM users ORDER BY username')
      .all() as { id: number; username: string; created_at: number }[]
    const saves = new Map<number, string>()
    for (const row of db.prepare('SELECT user_id, payload FROM saves').all() as {
      user_id: number
      payload: string
    }[]) {
      saves.set(row.user_id, row.payload)
    }

    return {
      // ⚠ **组外但有存档的账号**（不在本组前缀下）⇒ 多半是「带着旧会话来玩」的人
      outsiders: users
        .filter((u) => !u.username.startsWith(group.usernamePrefix) && saves.has(u.id))
        .map((u) => u.username),
      rows: users
        .filter((u) => u.username.startsWith(group.usernamePrefix))
        .map((u) => {
          const payload = saves.get(u.id)
          if (!payload) {
            return {
              username: u.username,
              hasSave: false,
              stale: false,
              startCrystals: null,
              firstPullSec: null,
              pulls: 0,
              spent: 0,
              spentShare: 0,
              pool: 0,
              firstWin: false,
              mainSupplyStarted: false,
              mainSupplyDone: false,
              mainIdleMin: 0,
              openingStep: 0,
              playedMin: null,
              lateDay: false,
            }
        }
        let body: SaveBodyLike = {}
        try {
          body = JSON.parse(payload) as SaveBodyLike
        } catch {
          body = {}
        }
        const createdAt = body.createdAt ?? 0
        const history = body.gacha?.history ?? []
        const firstAt = history.length ? (history[0].at ?? null) : null
        const main = body.idle?.channels?.main
        const mod = body.tutorial?.modules?.main_idle
        const playedMs = body.savedAt && createdAt ? body.savedAt - createdAt : null
        // ⚠ **逐抽计价**（core：单抽与十连同价）⇒ 花费可精确还原 = 抽数 × 单抽价
        const pulls = body.stats?.totalPulls ?? 0
        const spent = pulls * COST_PER_PULL
        return {
          username: u.username,
          hasSave: true,
          // ⚠ 存档比账号还老 ⇒ 这是**上一轮的残留**（库没清干净：新账号"继承"了旧存档）
          stale: createdAt > 0 && u.created_at > 0 && createdAt < u.created_at - 60_000,
          startCrystals: body.player?.crystals ?? null,
          firstPullSec: firstAt !== null && createdAt ? Math.round((firstAt - createdAt) / 1000) : null,
          pulls,
          spent,
          spentShare: group.startCrystals > 0 ? spent / group.startCrystals : 0,
          pool: (body.player?.crystals ?? 0) + spent,
          firstWin: (body.campaign?.clearedStage ?? 0) >= 1,
          mainSupplyStarted: mod?.started === true,
          mainSupplyDone: mod?.done === true,
          mainIdleMin: Math.round((main?.effectiveMs ?? 0) / 60000),
          openingStep: body.tutorial?.openingStep ?? 0,
          playedMin: playedMs !== null ? Math.round(playedMs / 60000) : null,
          lateDay: playedMs !== null && playedMs > FIRST_DAY_MS,
        }
        }),
    }
  } finally {
    db.close()
  }
}

/** Fisher 精确检验与三档判定都在 `judge.ts`（纯函数 ⇒ 可单测） */

function pct(num: number, den: number): string {
  if (den === 0) return '—'
  return `${((num / den) * 100).toFixed(1)}%`
}

function main(): void {
  // ⚠ 库路径取**本轮清单**（`h4:serve` 写的）⇒ 不会读到上一轮的库
  const manifest = readManifest()
  if (!manifest) {
    console.error('[h4] 找不到本轮清单（server/data/h4/manifest.json）⇒ 先跑 `npm run h4:serve`')
    process.exit(1)
  }
  const dbFileOf = (key: 'A' | 'B'): string =>
    manifest.groups.find((g) => g.key === key)?.dbFile ?? ''
  const groups = GROUPS.map((g) => {
    const read = readGroup(g, dbFileOf(g.key))
    return { g, rows: read.rows, outsiders: read.outsiders }
  })
  const lines: string[] = []
  const out = (s = ''): void => {
    console.log(s)
    lines.push(s)
  }

  out('# H4 灰盒对照 · 采集报告')
  out('')
  // ⚠ **本轮性质**（起栈时 `--label` 写的；采集时 `--label` 可覆盖）⇒ 盖在抬头
  //   ⇒ **看报告第一眼就知道这份数据能不能拍板**（机器人干跑的报告绝不能当真人数据用）
  const cliLabel = (() => {
    const i = process.argv.indexOf('--label')
    const v = i >= 0 ? process.argv[i + 1] : undefined
    return v && !v.startsWith('--') ? v : undefined
  })()
  const label = cliLabel ?? manifest.label ?? '（未标注 ⚠ 起栈时加 `--label` 写明本轮性质）'
  out(`> **本轮性质：${label}**`)
  out(`> 口径：主指标 = \`tutorial.modules.main_idle.started\`（玩家进入了「主线补给」这条线）。`)
  out(`> 本轮 run：${manifest.runId}（库：${manifest.groups.map((g) => g.dbFile).join(' / ')}）`)
  out('')

  for (const { g, rows, outsiders } of groups) {
    const started = rows.filter((r) => r.mainSupplyStarted).length
    const balances = rows.filter((r) => r.hasSave).map((r) => r.startCrystals ?? 0)
    const minBal = balances.length ? Math.min(...balances) : 0
    const maxBal = balances.length ? Math.max(...balances) : 0
    const stale = rows.filter((r) => r.stale)
    out(`## ${g.label}`)
    out('')
    out(`- 组设定起始结晶：**${g.startCrystals}**；首个十连 ${TEN_PULL_COST} ⇒ 开场占 **${(g.spendRatio * 100).toFixed(0)}%**`)
    out(`- 样本：**${rows.length}** 人；其中**没有存档**（没打开游戏）的：${rows.filter((r) => !r.hasSave).length} 人`)
    if (stale.length) {
      out(`- ⚠⚠ **${stale.length} 个账号带着「上一轮的残留存档」**（存档比账号还老 ⇒ 库没清干净）：` +
        `${stale.map((r) => r.username).join(' / ')} ⇒ **这轮的数据不可信，重开一轮**`)
    }
    if (outsiders.length) {
      out(`- ⚠⚠ **${outsiders.length} 个「组外账号」有存档**：${outsiders.join(' / ')}` +
        ' ⇒ 多半是**带着旧会话来的**（客户端会自动恢复登录 ⇒ 玩家实际玩的是另一个账号 ⇒ 他的数据**没被计入**）' +
        ' ⇒ **这些人要当场补测**：退出登录 / 清掉该站点数据后，用清单里的号重玩一遍')
    }
    out(`- 本组**当前结晶**区间：${minBal} ~ ${maxBal}（抽完十连的账号应落在 ${g.startCrystals - TEN_PULL_COST} 附近）`)
    out(`- **主指标「进入主线补给」：${started}/${rows.length} = ${pct(started, rows.length)}**`)
    out('')
    out('| 账号 | 有档 | 当前结晶 | 首次十连(秒) | 抽数 | 花费(结晶) | 占起始 | 首胜 | 进主线补给 | 教学完成 | 开场步 | 玩了(分) |')
    out('|---|---|---|---|---|---|---|---|---|---|---|---|')
    for (const r of rows) {
      out(
        `| ${r.username} | ${r.hasSave ? '✓' : '—'} | ${r.startCrystals ?? '—'} | ${r.firstPullSec ?? '—'} | ` +
          `${r.pulls} | ${r.spent} | ${(r.spentShare * 100).toFixed(0)}% | ${r.firstWin ? '✓' : '—'} | ` +
          `${r.mainSupplyStarted ? '✓' : '—'} | ${r.mainSupplyDone ? '✓' : '—'} | ${r.openingStep} | ${r.playedMin ?? '—'} |`,
      )
    }
    out('')
    const savedRows = rows.filter((r) => r.hasSave)
    const aux = {
      首胜: rows.filter((r) => r.firstWin).length,
      教学完成: rows.filter((r) => r.mainSupplyDone).length,
      主线通道有收益: rows.filter((r) => r.mainIdleMin > 0).length,
      平均抽数: rows.length
        ? (rows.reduce((s, r) => s + r.pulls, 0) / rows.length).toFixed(1)
        : '0',
      平均首次十连秒: rows.filter((r) => r.firstPullSec !== null).length
        ? (
            rows.reduce((s, r) => s + (r.firstPullSec ?? 0), 0) /
            rows.filter((r) => r.firstPullSec !== null).length
          ).toFixed(0)
        : '—',
      // ⚠ **实际花费占比**（有档的人平均）：组名里的「花 50% / 15%」说的是**首抽**，
      //   抽得多的玩家早就不止这个比例了 ⇒ 这一行是防止误读的关键
      平均实际花费占比: savedRows.length
        ? `${((savedRows.reduce((s, r) => s + r.spentShare, 0) / savedRows.length) * 100).toFixed(0)}%`
        : '—',
      抽过十连的人数: rows.filter((r) => r.pulls >= TEN_PULL_COST / COST_PER_PULL).length,
    }
    out(`辅助指标：首胜 ${aux.首胜}/${rows.length}（**玩过的人里 ${savedRows.filter((r) => r.firstWin).length}/${savedRows.length}**）· ` +
      `主线补给教学完成 ${aux.教学完成}/${rows.length} · ` +
      `主线通道有收益 ${aux.主线通道有收益}/${rows.length} · 平均抽数 ${aux.平均抽数} · ` +
      `平均首次十连耗时 ${aux.平均首次十连秒}s`)
    out('')
    out(`- **实际花费占比**（有档 ${savedRows.length} 人平均）：**${aux.平均实际花费占比}**；` +
      `抽过十连的有 ${aux.抽过十连的人数} 人。`)
    out(`  ⚠ 组名的「花 ${(g.spendRatio * 100).toFixed(0)}%」说的是**首抽十连**占起始池的比例；` +
      `抽得多的玩家实际花掉的占比更高（逐人见上表「占起始」列）。`)
    out('')
  }

  const [a, b] = groups
  const aStart = a.rows.filter((r) => r.mainSupplyStarted).length
  const bStart = b.rows.filter((r) => r.mainSupplyStarted).length
  const aN = a.rows.length
  const bN = b.rows.length

  // ⚠ **首战胜率的分母 = 实际玩过的人**（有档）：没打开游戏的人既没赢也没输
  //   ⇒ 混进来只会把「参与率」的噪声塞进混淆项里
  const aPlayed = a.rows.filter((r) => r.hasSave)
  const bPlayed = b.rows.filter((r) => r.hasSave)
  const aWin = aPlayed.filter((r) => r.firstWin).length
  const bWin = bPlayed.filter((r) => r.firstWin).length

  const verdict = judgeH4WithConfound(
    // ⚠ **实际玩过的人数**要一起传进去：没打开游戏的人不是有效样本
    //   ⇒ 样本不够时判定必须拒绝给结论（见 `MIN_PLAYED_PER_GROUP`）
    { aStart, aN, bStart, bN, aPlayed: aPlayed.length, bPlayed: bPlayed.length },
    { aWin, aN: aPlayed.length, bWin, bN: bPlayed.length },
  )
  const diffPp = verdict.diffPp
  const p = verdict.p
  const confound = verdict.confound

  out('## 判定')
  out('')
  out(`- A 组（花 50%）：**${aStart}/${aN} = ${pct(aStart, aN)}**`)
  out(`- B 组（花 15%）：**${bStart}/${bN} = ${pct(bStart, bN)}**`)
  out(`- 差值（B − A）：**${diffPp >= 0 ? '+' : ''}${diffPp.toFixed(1)} 个百分点**（判据：≥ ${VERDICT_THRESHOLD_PP}pp）`)
  out(`- Fisher 精确检验（双侧）：**p = ${p.toFixed(3)}**（显著性门槛 α = ${SIGNIFICANCE_P}）`)
  out('')

  out('### 首战胜率（**一等混淆项**）')
  out('')
  out(`- A 组：**${aWin}/${aPlayed.length} = ${pct(aWin, aPlayed.length)}**；B 组：**${bWin}/${bPlayed.length} = ${pct(bWin, bPlayed.length)}**` +
    '（分母 = **实际玩过的人**，不是建号总数 ⇒ 没打开游戏的人不进这个分母）')
  out(`- 差值（B − A）：**${confound.diffPp >= 0 ? '+' : ''}${confound.diffPp.toFixed(1)} 个百分点**` +
    `（混淆门槛：≥ ${CONFOUND_MIN_DIFF_PP}pp 且其 p < ${SIGNIFICANCE_P}）`)
  out(`- 该差值自己的 Fisher 精确检验（双侧）：**p = ${confound.p.toFixed(3)}**`)
  out(`- ${confound.summary}`)
  out('')
  out('> ⚠ **为什么必须看这一项**：主指标（`main_idle`）的触发谓词是 `campaign.clearedStage >= 1`')
  out('> ⇒ **必须先赢下第一场战斗**才可能点亮 ⇒ 两组首战胜率若差得显著，')
  out('> 主指标的差异就**可能整段来自战斗运气** ⇒ 这种情况下**不许拍板 B1**。')
  out('')

  // 变体自检：用「起始池估计」（当前结余 + 已花）的中位数比 ⇒ **与抽数无关**
  //   （抽得多的组两项同向变动 ⇒ 差值不变）
  //   ⇒ 对不上 = 变体没生效 ⇒ 后面所有对比都不算数 ⇒ 直接叫停
  const mid = (xs: number[]): number =>
    xs.length ? [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] : 0
  const midA = mid(aPlayed.map((r) => r.startCrystals ?? 0))
  const midB = mid(bPlayed.map((r) => r.startCrystals ?? 0))
  const poolA = mid(aPlayed.map((r) => r.pool))
  const poolB = mid(bPlayed.map((r) => r.pool))
  const startA = GROUPS.find((g) => g.key === 'A')?.startCrystals ?? 0
  const startB = GROUPS.find((g) => g.key === 'B')?.startCrystals ?? 0
  const expectedGap = startB - startA
  const variant = checkVariant(poolA, poolB, expectedGap)
  const aPlayers = aPlayed.length
  const bPlayers = bPlayed.length
  const noData = aPlayers === 0 && bPlayers === 0
  const thin = !noData && (aPlayers === 0 || bPlayers === 0)
  if (noData) {
    out('- **变体自检**：本轮**还没有任何存档** ⇒ 变体自检**跳过**（等有人玩过再看两组的「起始池估计」中位数差）')
  } else if (thin) {
    // ⚠ 一组有人、另一组没人 ⇒ 中位数不可比 ⇒ **不是**「变体没生效」，是**样本太薄**
    out(`- **变体自检**：**样本太薄**（A 组 ${aPlayers} 人有档 / B 组 ${bPlayers} 人有档）⇒ 中位数不可比 ⇒ 变体自检**无法判定**（不是「变体没生效」）⇒ 先把两组都跑够人再谈这条`)
  } else {
    out(`- **变体自检**：起始池估计（结余 + 已花）中位数 A=${poolA} / B=${poolB} ⇒ 差 **${variant.gap}**` +
      `（应差 ${expectedGap}，容差 ±${VARIANT_CHECK_TOLERANCE}）${variant.ok ? ' ⇒ **变体生效**' : ' ⇒ ⚠ **对不上，先查变体再谈结论**'}`)
    out(`  （参考：当前结晶中位数 A=${midA} / B=${midB}——**会随抽数漂移**，不能用来判变体）`)
  }
  out('')

  out(`**判定档：\`${verdict.tier}\`**`)
  out('')
  out(verdict.summary)
  out('')
  out('> ⚠ **已知混淆**（本轮按拍板**不加第三组**）：B 组整体购买力更大 ⇒ 差异可能混着')
  out('> 「花掉的占比」与「起始资源更多」两种原因 ⇒ 结论只能到「**这个方向的差异值得重视**」，')
  out('> 不能说「已经证明是花掉的占比造成的」。')
  out('')

  writeFileSync(join(process.cwd(), REPORT_FILE), `${lines.join('\n')}\n`, 'utf8')
  console.log(`\n报告已写入 ${REPORT_FILE}`)
}

main()
