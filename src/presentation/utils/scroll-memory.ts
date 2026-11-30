/**
 * **列表页的滚动位置记忆**（返回时回到原处）。
 *
 * ## 为什么不用 Vue Router 的 `savedPosition`
 *
 * 应用的滚动容器是 `.body`（`App.vue` 里 `overflow-y: auto` 的那一个），
 * **不是 window**。Vue Router 的 `savedPosition` 记的是 **window** 的滚动位置 ⇒
 * 在本项目里恒为 0 ⇒ 「从详情页返回，列表回到顶部」。
 *
 * 所以这里自己记 `.body` 的 `scrollTop`，按 `route.fullPath` 存。
 *
 * ⚠ 本文件在 `presentation/` 层，**允许**碰 DOM（铁律 #1 的零 DOM 约束只管
 *   `src/core/`）。
 */

/** key（一般是 `route.fullPath`）→ 滚动位置 */
const positions = new Map<string, number>()

/** 内容区滚动容器（`.body` 是 `.shell` 里独立滚动的那一个） */
function bodyEl(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.body')
}

/** 记下某个页面的滚动位置 */
export function rememberScroll(key: string, top: number): void {
  if (!key) return
  positions.set(key, Math.max(0, Math.round(top)))
}

/** 取回某个页面的滚动位置（没有记录 ⇒ null） */
export function recallScroll(key: string): number | null {
  return positions.has(key) ? (positions.get(key) as number) : null
}

/** 忘掉某个页面的滚动位置 */
export function forgetScroll(key: string): void {
  positions.delete(key)
}

/** 当前内容区的滚动位置 */
export function bodyScrollTop(): number {
  return bodyEl()?.scrollTop ?? 0
}

/** 设置内容区的滚动位置 */
export function setBodyScrollTop(top: number): void {
  const el = bodyEl()
  if (!el) return
  el.scrollTop = Math.max(0, Math.round(top))
}

/**
 * 等「列表真的渲染出来了」再恢复滚动位置。
 *
 * ⚠ 列表内容是**异步**的（存档载入后才有英灵）⇒ 立刻设 `scrollTop`
 *   会设到一个空列表上，等列表渲染出来时位置已经被重置 ⇒ 表现为「没恢复」。
 *
 * @param ready  条件是否满足（列表已渲染）
 * @param timeoutMs 最多等多久（超时 ⇒ **不恢复**）
 * @returns 是否恢复成功
 */
export async function restoreScrollWhenReady(
  key: string,
  ready: () => boolean,
  timeoutMs = 500,
): Promise<boolean> {
  const target = recallScroll(key)
  if (target === null || target <= 0) return false
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (ready()) {
      setBodyScrollTop(target)
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return false
}
