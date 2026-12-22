/** 前端错误上报的前后端共用口径（运维阈值，不属于经济数值）。 */
export const CLIENT_ERROR = {
  /** window 未捕获异常 / Promise 拒绝 / Vue 组件异常 / 路由或启动失败 */
  KINDS: ['error', 'promise', 'vue', 'route'],
  MESSAGE_MAX: 300,
  STACK_MAX: 2_000,
  ROUTE_MAX: 100,
  BROWSER_MAX: 200,
  /** 请求体上限（字节），略大于各字段上限之和的 UTF-8 长度 */
  BODY_MAX: 16 * 1024,
  /** 单次打开页面最多上报的不同错误数，防止循环报错刷屏 */
  PER_PAGE_MAX: 10,
  /** 同一来源每分钟上报上限 */
  MAX_PER_WINDOW: 30,
  WINDOW_MS: 60_000,
  /** 服务端最多保留的不同错误数 */
  ROWS_MAX: 500,
  RETENTION_MS: 30 * 24 * 60 * 60 * 1000,
} as const

export type ClientErrorKind = (typeof CLIENT_ERROR.KINDS)[number]

export interface ClientErrorReport {
  kind: ClientErrorKind
  message: string
  stack: string
  route: string
}

/** 去掉网址参数和疑似令牌的长串，再截断。 */
export function cleanErrorText(text: string, max: number): string {
  return text
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s):]*/g, '$1')
    .replace(/[A-Za-z0-9_-]{32,}(\.[A-Za-z0-9_-]+)*/g, '***')
    .trim()
    .slice(0, max)
}
