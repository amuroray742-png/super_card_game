import { existsSync } from 'node:fs'
import { loadConfig } from './config.ts'
import { recentClientErrors } from './client-errors.ts'
import { openDb } from './db.ts'
import { CAMP_GOAL_DAYS, CAMP_GOAL_ORDERS, progressReport, RELIC_GOAL_STAGE, type Ratio } from './game/metrics.ts'

/** 只显示最常见的几条，完整堆栈加 --stack */
const ERROR_LIMIT = 10

const { dbPath } = loadConfig(process.env, [])
if (!existsSync(dbPath)) throw new Error('数据库不存在，请先启动服务')
const db = openDb(dbPath)
try {
  const now = Date.now()
  const show = (label: string, r: Ratio) => console.log(
    `  ${label}  ${r.total ? `${(r.hit / r.total * 100).toFixed(1)}%（${r.hit}/${r.total}）` : '暂无样本'}`)
  const report = progressReport(db, now)
  console.log(`试玩指标：统计 ${report.players} 名新建存档的玩家，升级到本版本前的存档不计入`)
  show('首胜', report.firstWin)
  show('拿到首件遗物', report.firstRelic)
  show(`打到第 ${RELIC_GOAL_STAGE} 关前已有遗物`, report.relicBeforeGoal)
  show('次日回访（按北京时间，次日已结束的玩家）', report.nextDay)
  show(`聚落开放 ${CAMP_GOAL_DAYS} 天内交付 ${CAMP_GOAL_ORDERS} 份委托`, report.campOrders)
  console.log(`  平均派驻的非出战队员  ${report.campReserves === null ? '暂无样本' : `${report.campReserves.toFixed(1)} 人`}`)

  const errors = recentClientErrors(db, now, ERROR_LIMIT)
  console.log(`\n近 30 天前端错误：${errors.length ? `次数最多的 ${errors.length} 种` : '没有记录'}`)
  for (const e of errors) {
    console.log(`  ${e.count} 次 [${e.kind}] ${e.message}`)
    console.log(`    页面 ${e.route || '未知'}，最近 ${new Date(e.last_at).toISOString()}，${e.browser}`)
    if (process.argv.includes('--stack') && e.stack) console.log(e.stack.replace(/^/gm, '    '))
  }
} finally {
  db.close()
}
