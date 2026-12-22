/**
 * 前端错误归并存储：相同错误只占一行并累计次数。
 *
 * 不记录账号与 IP。条数与保留时间都有上限，匿名接口被刷也撑不大数据库。
 */
import { createHash } from 'node:crypto'
import { CLIENT_ERROR, cleanErrorText, type ClientErrorReport } from '../../src/core/config/client-error.ts'
import { type Db, transaction } from './db.ts'

export interface ClientErrorRow {
  kind: string
  message: string
  stack: string
  route: string
  browser: string
  count: number
  first_at: number
  last_at: number
}

/** 校验并清洗上报。格式不对返回 null。客户端已清洗过，但匿名请求不可信。 */
export function parseClientError(input: unknown): ClientErrorReport | null {
  const body = input as Partial<ClientErrorReport> | null
  if (!body || typeof body !== 'object') return null
  const { kind, message, stack = '', route = '' } = body
  if (!CLIENT_ERROR.KINDS.includes(kind as never)) return null
  if (typeof message !== 'string' || typeof stack !== 'string' || typeof route !== 'string') return null
  const text = cleanErrorText(message, CLIENT_ERROR.MESSAGE_MAX)
  if (!text) return null
  return {
    kind: kind!,
    message: text,
    stack: cleanErrorText(stack, CLIENT_ERROR.STACK_MAX),
    route: cleanErrorText(route.split('?')[0]!, CLIENT_ERROR.ROUTE_MAX),
  }
}

export function saveClientError(db: Db, report: ClientErrorReport, browser: string, now: number): void {
  const fingerprint = createHash('sha256')
    .update([report.kind, report.message, report.stack].join('\n'))
    .digest('hex')
  transaction(db, () => {
    const seen = db.prepare(
      'UPDATE client_errors SET count = count + 1, last_at = ?, route = ?, browser = ? WHERE fingerprint = ?',
    ).run(now, report.route, browser, fingerprint)
    if (seen.changes > 0) return
    db.prepare('DELETE FROM client_errors WHERE last_at < ?').run(now - CLIENT_ERROR.RETENTION_MS)
    // 满了先淘汰最久没再出现的一条
    db.prepare(
      `DELETE FROM client_errors WHERE fingerprint IN (
        SELECT fingerprint FROM client_errors ORDER BY last_at DESC LIMIT -1 OFFSET ?)`,
    ).run(CLIENT_ERROR.ROWS_MAX - 1)
    db.prepare(
      `INSERT INTO client_errors(fingerprint, kind, message, stack, route, browser, count, first_at, last_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(fingerprint, report.kind, report.message, report.stack, report.route, browser, now, now)
  })
}

/** 最近出现过的错误，次数多的在前 */
export function recentClientErrors(db: Db, now: number, limit: number): ClientErrorRow[] {
  return db.prepare(
    `SELECT kind, message, stack, route, browser, count, first_at, last_at FROM client_errors
     WHERE last_at >= ? ORDER BY count DESC, last_at DESC LIMIT ?`,
  ).all(now - CLIENT_ERROR.RETENTION_MS, limit) as unknown as ClientErrorRow[]
}
