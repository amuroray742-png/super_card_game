import { reportClientError, watchClientErrors } from '../platform/client-error.ts'

if (location.pathname === '/admin' || location.pathname === '/admin/') {
  void import('./admin/start.ts')
} else {
  watchClientErrors()
  import('./main.ts').catch((error: unknown) => {
    console.error('[entry] 主程序加载失败', error)
    reportClientError('route', error)
  })
}
