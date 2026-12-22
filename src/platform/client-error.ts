/**
 * 前端错误上报。
 *
 * 上报失败一律静默：它不能影响游戏，也不能因为自己出错再触发上报。
 */
import {
  CLIENT_ERROR,
  cleanErrorText,
  type ClientErrorKind,
  type ClientErrorReport,
} from '../core/config/client-error.ts'
import { AccountError, resolveApiBase } from './account.ts'

const sent = new Set<string>()

/** 把任意抛出值整理成上报内容。预期内的情况返回 null。 */
export function describeClientError(kind: ClientErrorKind, error: unknown, route: string): ClientErrorReport | null {
  // 断网、登录失效等已有界面提示，不算缺陷
  if (error instanceof AccountError) return null
  const isError = error instanceof Error
  const raw = isError ? `${error.name}: ${error.message}` : String(error ?? '')
  // 浏览器的无害告警
  if (raw.includes('ResizeObserver loop')) return null
  const message = cleanErrorText(raw, CLIENT_ERROR.MESSAGE_MAX)
  if (!message) return null
  return {
    kind,
    message,
    stack: cleanErrorText(isError ? error.stack ?? '' : '', CLIENT_ERROR.STACK_MAX),
    route: route.replace(/^#/, '').split('?')[0]!.slice(0, CLIENT_ERROR.ROUTE_MAX),
  }
}

export function reportClientError(kind: ClientErrorKind, error: unknown): void {
  try {
    const report = describeClientError(kind, error, location.hash)
    // 同一错误可能同时经过路由与 window 两条通道，只报一次
    const key = report && report.message + report.stack
    if (!key || sent.has(key) || sent.size >= CLIENT_ERROR.PER_PAGE_MAX) return
    sent.add(key)
    void fetch(`${resolveApiBase()}/api/client-error`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(report),
      // 路由恢复会立刻重载页面，请求要能活过重载
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // 见文件头
  }
}

/** 须在加载主程序之前调用，否则启动阶段的错误收不到。 */
export function watchClientErrors(): void {
  window.addEventListener('error', (e) => reportClientError('error', e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => reportClientError('promise', e.reason))
}
