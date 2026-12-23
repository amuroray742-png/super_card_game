/**
 * 屏幕常亮。观看战斗时不触摸屏幕，手机会按系统时间自动锁屏。
 *
 * 优先用浏览器的 Wake Lock。它只在 HTTPS 或本机地址下提供，
 * 局域网 http 试玩和旧系统改为播放一段看不见的静音画面，浏览器播放视频时会保持亮屏。
 * 两种方式都不可用时静默失败，不影响战斗。
 */
let holders = 0
let lock: WakeLockSentinel | null = null
let requesting = false
let stopVideo: (() => void) | null = null

function playBlankVideo(): (() => void) | null {
  const canvas = document.createElement('canvas')
  if (!canvas.captureStream) return null
  canvas.width = canvas.height = 16
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  let shade = 0
  // 画面必须持续有新帧，否则视频会停在等待状态
  const paint = () => {
    shade ^= 1
    ctx.fillStyle = `rgb(${shade},0,0)`
    ctx.fillRect(0, 0, 16, 16)
  }
  paint()
  const stream = canvas.captureStream()
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.setAttribute('aria-hidden', 'true')
  video.dataset.screenAwake = ''
  // Chrome 只为占屏足够大的静音视频保持亮屏，所以铺满全屏并放在界面底下
  video.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;object-fit:fill;opacity:0.01;z-index:-1;pointer-events:none'
  video.srcObject = stream
  document.body.append(video)
  const timer = setInterval(paint, 500)
  void video.play().catch(() => undefined)
  return () => {
    clearInterval(timer)
    stream.getTracks().forEach((track) => track.stop())
    video.srcObject = null
    video.remove()
  }
}

async function sync(): Promise<void> {
  if (holders === 0 || document.visibilityState !== 'visible') {
    stopVideo?.()
    stopVideo = null
    const held = lock
    lock = null
    await held?.release().catch(() => undefined)
    return
  }
  if (lock || stopVideo || requesting) return
  requesting = true
  try {
    const next = await navigator.wakeLock.request('screen')
    lock = next
    next.addEventListener('release', () => {
      if (lock === next) lock = null
    })
  } catch {
    // 浏览器不提供，或被系统拒绝（如省电模式）
    if (holders > 0 && document.visibilityState === 'visible') {
      try {
        stopVideo = playBlankVideo()
      } catch {
        // 见文件头
      }
    }
  } finally {
    requesting = false
  }
  // 等待期间可能已经播完或切到后台
  if (holders === 0 || document.visibilityState !== 'visible') await sync()
}

const onVisibility = () => void sync()

/** 开始保持亮屏，返回释放函数（可重复调用）。多处同时持有时，全部释放后才恢复自动锁屏。 */
export function keepScreenAwake(): () => void {
  let released = false
  // 切到后台时系统会收回常亮，回到前台要重新申请
  if (holders++ === 0) document.addEventListener('visibilitychange', onVisibility)
  void sync()
  return () => {
    if (released) return
    released = true
    if (--holders === 0) document.removeEventListener('visibilitychange', onVisibility)
    void sync()
  }
}
