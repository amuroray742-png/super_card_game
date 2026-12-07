import { createRouter, createWebHashHistory } from 'vue-router'
import type { RouteLocationNormalized } from 'vue-router'
import { pinia } from './pinia'
import { useAccountStore } from './stores/account'
import { useGameStore } from './stores/game'
import { ACCOUNT_STORAGE_KEYS } from '../core/config/account.ts'
import { TUTORIAL_OPENING_STEP_INDEX } from '../core/config/tutorial.ts'
import { openingBlocksRoute, openingStepOf } from '../core/systems/tutorial.ts'
import { sessionFlags } from '../platform/storage.ts'
import { planRouteRecovery, ROUTE_FALLBACK } from './utils/route-recovery.ts'

/**
 * 路由表 + 登录守卫。
 *
 * 首发为纯前端 H5，使用 hash 模式，避免依赖服务端 rewrite。
 * 导航项（底部标签栏）共 5 个：推征 / 圣殿 / 阵位 / 铸造 / 传承。
 *
 * 守卫职责（顺序固定）：
 *   1. 恢复会话（未登录则拦到 /login）
 *   2. 已登录则载入该账号的存档（只载一次）
 *   3. **开场门禁**：开场未完成时，除白名单外的路由一律重定向回当前步骤的目标路由
 *      （进度读服务端存档 `save.tutorial.openingStep`，细化稿 §5.0）。
 *      浏览器「返回 / 前进」同样重定向回当前步骤（返回键不能带回上一步之前的状态）。
 */
declare module 'vue-router' {
  interface RouteMeta {
    /** 无需登录即可访问（登录页、公开合规页） */
    public?: boolean
    /** 底部标签栏标识 */
    tab?: string
  }
}

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/expedition' },
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { public: true } },
    { path: '/expedition', name: 'expedition', component: () => import('./views/ExpeditionView.vue'), meta: { tab: 'expedition' } },
    { path: '/temple', name: 'temple', component: () => import('./views/TempleView.vue'), meta: { tab: 'temple' } },
    { path: '/formation', name: 'formation', component: () => import('./views/FormationView.vue'), meta: { tab: 'formation' } },
    // ⚠ **实施修正（资源/背包版本 v10）**：「铸造」页升级为「背包」。
    //   路径 `/forge` 与路由名 `forge` **全部保留**（E2E / 截图工具 / 任务跳转都不用改），
    //   `/backpack` 只是别名，两者 `meta.tab` 都是 `forge` → 底部标签栏高亮一致。
    { path: '/forge', name: 'forge', component: () => import('./views/BackpackView.vue'), meta: { tab: 'forge' } },
    { path: '/backpack', name: 'backpack', component: () => import('./views/BackpackView.vue'), meta: { tab: 'forge' } },
    { path: '/legacy', name: 'legacy', component: () => import('./views/LegacyView.vue'), meta: { tab: 'legacy' } },
    { path: '/dungeon', name: 'dungeon', component: () => import('./views/DungeonView.vue') },

    { path: '/hero/:id', name: 'hero', component: () => import('./views/HeroDetailView.vue') },
    /**
     * 关卡一览（L2 二级页，推征页一屏化 v13）。
     *
     * ⚠ **不加 `meta.tab`** ⇒ `App.vue` 的 `.top-back` 自动出现（返回按钮白拿），
     *   且底部标签栏不高亮推征页（它不是标签页）。
     * ⚠ `?pick=main` = 「选关模式」：从推征页的主线通道行进来，
     *   点已通关的关卡直接设为挂机目标。
     */
    { path: '/stages', name: 'stages', component: () => import('./views/StagesView.vue') },
    /**
     * 路线图（L2 二级页，首章叙事反馈）。
     *
     * ⚠ **不加 `meta.tab`** ⇒ `App.vue` 的 `.top-back` 自动出现（返回按钮白拿），
     *   且底部标签栏不高亮它（它不是标签页）。
     * ⚠ **开场期间不可达**：开场门禁只放行远征 / 营地 / 当前步骤的目标路由
     *   （`openingAllowedRoutes`）⇒ 这一页在开场三步里会被守卫重定向回当前步骤。
     *   因此远征页的入口**只在开场完成后出现**（不做「点了没反应」的死按钮）。
     */
    { path: '/chapter-route', name: 'chapter-route', component: () => import('./views/ChapterRouteView.vue') },
    /**
     * 套装与保底（L2 二级页，背包页一屏化 v14）。
     *
     * ⚠ **不加 `meta.tab`** ⇒ `App.vue` 的 `.top-back` 自动出现（返回按钮白拿），
     *   且底部标签栏不高亮背包页（它不是标签页）。
     * ⚠ 路径挂在 `/forge` 下：背包页的别名是 `/backpack`，
     *   但**别名不继承子路由** ⇒ 入口一律写绝对路径 `/forge/sets`。
     */
    { path: '/forge/sets', name: 'relic-sets', component: () => import('./views/RelicSetsView.vue') },
    { path: '/stage/:id', name: 'stage', component: () => import('./views/StageDetailView.vue') },
    { path: '/relic/:uid', name: 'relic', component: () => import('./views/RelicDetailView.vue') },
    { path: '/gacha', name: 'gacha', component: () => import('./views/GachaView.vue') },
    { path: '/gacha/:poolId', name: 'gacha-pool', component: () => import('./views/GachaView.vue') },
    { path: '/arena', name: 'arena', component: () => import('./views/ArenaView.vue') },
    { path: '/arena/rank', name: 'arena-rank', component: () => import('./views/ArenaRankView.vue') },
    { path: '/ladder', name: 'ladder', component: () => import('./views/LadderView.vue') },
    { path: '/codex', name: 'codex', component: () => import('./views/CodexView.vue') },
    { path: '/compliance', name: 'compliance', component: () => import('./views/ComplianceView.vue'), meta: { public: true } },
    { path: '/settings', name: 'settings', component: () => import('./views/SettingsView.vue') },
    { path: '/daily', name: 'daily', component: () => import('./views/DailyView.vue') },
    { path: '/guide', name: 'guide', component: () => import('./views/GuideView.vue') },

    { path: '/:pathMatch(.*)*', redirect: '/expedition' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

/**
 * **本轮门禁刚刚把玩家送去了哪个路由**（用来认出「自己发起的重定向」）。
 *
 * ⚠ **为什么不能只看 `redirectedFrom`**：
 *   vue-router 4.6.4 的 `pushWithRedirect` 在守卫重定向时调用的是
 *   `pushWithRedirect(目标, redirectedFrom || toLocation)` ——
 *   传下去的是**最初那个 `redirectedFrom`**。
 *   于是「主入口 `/` → 记录重定向到 `/expedition` → 守卫再重定向到 `/gacha`」
 *   这条链上，**每一轮的 `to.redirectedFrom.path` 都还是 `/`**。
 *   ⇒ 只看 `redirectedFrom` 会把「守卫自己发起的重定向」也当成落地
 *   ⇒ 无限重定向（页面卡死、URL 不更新、Chromium 100% CPU）。
 *
 * ⚠ **为什么不用「一次性 flag」**：
 *   一次性 flag 能止住循环，但代价是「同一页面会话里登出再登录」
 *   也丢掉了落地判定（登录后停在远征页而不是当前步骤）。
 *   而远征页**本来就在放行名单里**（`OPENING_SAFE_ROUTES`），
 *   玩家照样看得到引导卡与「前往招募」—— 但落点不一致，没必要的。
 *
 * ⇒ 用这个标记记住「上一轮是我重定向的」，下一轮就不再当落地判定。
 */
let gateRedirectTo: string | null = null

/**
 * **浏览器「返回 / 前进」标记**（popstate）。
 *
 * ⚠ **为什么要自己记**：vue-router 的守卫拿不到「这次导航是不是 popstate」——
 *   `info.delta` 只存在于 history 监听器里，守卫看不见。
 *   而细化稿 §5.0 要求「返回时重定向到当前步骤」，必须能分辨返回与普通跳转。
 *
 * ⚠ **为什么读它要放在第一个 `await` 之后**：
 *   `popstate` 派发时，**vue-router 的监听器先跑**（它内部才发起导航），
 *   本监听器**后**跑 ⇒ 守卫的同步前缀会在标记写入之前执行。
 *   守卫第一行就是 `await account.ensureRestored()`，
 *   而 `await` 一定让到微任务 ⇒ 读标记时它已经写好了。
 *
 * ⚠ **「返回键」怎么认**：靠 `event.state`（见下面的监听器注释）——
 *   「浏览器自己改 URL」也会派发 popstate，不区分就会把正常跳转当成返回键。
 */
let popNavigation = false
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (event) => {
    // ⚠ **只有「真的回退 / 前进」才算返回键**。
    //
    //   浏览器**自己改 URL**（地址栏输入 / 外链 / E2E 的 `page.goto`）
    //   **也会**派发 popstate，但那种事件的 `event.state` 是 `null`；
    //   真正的历史遍历会带上 vue-router 存的状态对象（带 `position`）。
    //   ⇒ 这与 vue-router 自己算 `delta` 的口径**完全一致**
    //   （`state` 为 null ⇒ 算不出 delta ⇒ 不算遍历，见 vue-router 的 popStateHandler）。
    //
    //   ⚠ **不这么判的后果**：玩家（或脚本）正常跳到一个**白名单 / 已放行**页面，
    //   会被当成「按了返回键」⇒ 强行拽回当前步骤
    //   ⇒ 白名单（合规公示 / 设置）形同虚设。
    //   历史教训：E2E「离线只读」用例只是 `page.goto('/#/gacha')`（同一个 hash），
    //   就被拽到了「阵位」页 ⇒ 后面所有断言全在错误的页面上跑。
    popNavigation = event.state != null
  })
}

/**
 * **导航结束 ⇒ 标记作废**。
 *
 * ⚠ **为什么需要**：vue-router 遇到「重复导航」（目标路由 == 当前路由）会
 *   **直接判为 NAVIGATION_DUPLICATED，守卫根本不跑**
 *   （见 vue-router 的 `pushWithRedirect`：`isSameRouteLocation` ⇒ 提前失败）。
 *   ⇒ 守卫没跑 ⇒ 没人读走 `popNavigation` ⇒ **标记会漏到下一次导航**，
 *   那一次正常跳转就会被误判成「按了返回键」。
 *   守卫正常读到标记时自己会清零；这里补的是「守卫没跑」那条路。
 */
router.afterEach(() => {
  popNavigation = false
})

router.beforeEach(async (to) => {
  const account = useAccountStore(pinia)
  // 会话恢复是幂等的：多处触发只会真正恢复一次
  await account.ensureRestored()

  // ⚠ 读「返回 / 前进」标记**必须在这个 await 之后**（见 `popNavigation` 的说明）
  const isPop = popNavigation
  popNavigation = false

  // ── 未登录 ──────────────────────────────────────────
  if (!account.isAuthenticated) {
    // 登出后清掉「已载入」标记，换账号时重新载入存档
    useGameStore(pinia).invalidate()
    gateRedirectTo = null
    if (to.meta.public) return true
    const redirect = to.fullPath && to.fullPath !== '/' ? to.fullPath : undefined
    return { path: '/login', query: redirect ? { redirect } : {} }
  }

  // ── 已登录 ──────────────────────────────────────────
  if (to.path === '/login') {
    gateRedirectTo = null
    return { path: '/' }
  }

  const game = useGameStore(pinia)
  if (game.loaded && (game.offline || account.offline)) await game.reconnect()
  if (!game.loaded) {
    await game.load()
  }

  // ── 开场门禁（细化稿 §5.0）────────────────────────────────
  //
  // ⚠ **开场进度读服务端存档**（`save.tutorial.openingStep`）——
  //   客户端不持有权威进度（铁律 #11）。刷新 / 换设备都按存档接续。
  //
  // 门禁口径：
  //   - 从**主入口**（`/`）落地 ⇒ 送到当前步骤的目标路由（第 1 步直达招募）；
  //   - 白名单（登录 / 合规 / 设置 / 回看）始终可达；
  //   - 其余路由 ⇒ 重定向回当前步骤的目标路由（深链不能跳过开场）。
  const step = openingStepOf(game.save)
  if (step >= 1 && step <= 3) {
    const def = TUTORIAL_OPENING_STEP_INDEX.get(step)
    if (def) {
      const name = String(to.name ?? '')
      // ⚠ **落地判定**：玩家从主入口 `/` 进来 ⇒ 送到当前步骤的目标路由（第 1 步直达招募）。
      //   「上一轮是门禁自己重定向的」⇒ 这一轮**不是**落地（否则会成环，见文件上方说明）。
      const isGateRedirect = gateRedirectTo !== null
      const isLanding = !isGateRedirect && to.redirectedFrom?.path === '/'
      // ⚠ **浏览器返回 / 前进 ⇒ 重定向回当前步骤**（细化稿 §5.0「浏览器返回」）：
      //   返回键不能把玩家带回上一步之前的状态。
      //   「上一轮是门禁自己重定向的」同样要排除（那一轮已经在去当前步骤的路上了）。
      const isBack = !isGateRedirect && isPop && name !== def.route
      if (isLanding || isBack || openingBlocksRoute(name, step)) {
        gateRedirectTo = def.route
        // ⚠ `replace: true`：门禁改写的是**当前这条**历史记录，
        //   不是再压一条新的 ⇒ 返回键不会攒出一串「被拦过的地址」。
        return { name: def.route, replace: true }
      }
    }
  }
  gateRedirectTo = null

  return true
})

/**
 * 已经兜底过的错误（同一个错误对象只处理一次）。
 *
 * ⚠ 同一次失败会被送两遍：`router.onError` 与 `router.isReady()` 的 reject
 *   拿到的是**同一个 error 对象**。不 dedupe 就会出现「先重载、又立刻回退」连着触发。
 */
const handledRouteErrors = new WeakSet<object>()

/**
 * 动态导入（chunk）拉取失败时的兜底（策略见 `utils/route-recovery.ts`）。
 *
 * ⚠ 触发场景：
 *   - dev：Vite 重启 / HMR 后模块图与已加载的页面不一致；
 *   - prod：发版后旧 chunk 失效（文件名 hash 变了）、网络抖动。
 *
 * ⚠ 恢复顺序是「重载一次（并记住要去哪）→ 回退首页 + 提示 → 只提示」，
 *   次数由**会话级计数**控制（`ACCOUNT_STORAGE_KEYS.ROUTE_CHUNK_RETRY`）——
 *   有上限，才不会「重载 → 还是失败 → 再重载」成死循环。
 *
 * @param to 失败时**想去**的路由（重载后要送去这里，不能只回原地）
 * @returns 是否由本次兜底处理（false = 与动态导入无关，原样抛给调用方）
 */
export function handleRouteError(error: unknown, to?: RouteLocationNormalized | null): boolean {
  if (error && typeof error === 'object') {
    if (handledRouteErrors.has(error)) return false
    handledRouteErrors.add(error)
  }
  const key = ACCOUNT_STORAGE_KEYS.ROUTE_CHUNK_RETRY
  const targetKey = ACCOUNT_STORAGE_KEYS.ROUTE_CHUNK_TARGET
  const target = to?.fullPath || ROUTE_FALLBACK
  const action = planRouteRecovery(error, sessionFlags.count(key), target)
  if (action.kind === 'ignore') return false
  sessionFlags.bump(key)
  if (action.kind === 'reload') {
    // ⚠ **必须先记住要去哪**：hash 模式下失败的导航连 URL 都不会改，
    //   不记下来，重载后只会回到失败前那一页 —— 玩家点的目标依然没打开。
    sessionFlags.set(targetKey, action.target)
    location.reload()
    return true
  }
  if (action.kind === 'redirect') {
    sessionFlags.clear(targetKey)
    useGameStore(pinia).notify(action.message, 'warn')
    void router
      .replace(action.to)
      .catch(() => undefined)
      .finally(() => sessionFlags.clear(key))
    return true
  }
  useGameStore(pinia).notify(action.message, 'warn')
  return true
}

router.onError((error, to) => {
  handleRouteError(error, to)
})

/**
 * 重载之后**把玩家要去的那一页补上**。
 *
 * ⚠ 失败的导航被中止时，hash 模式的 URL 不会变 ⇒ 重载后停在原地。
 *   这里把之前记下的目标路由再导航一次：
 *   - 这次能拉下来（多半是瞬时故障）→ 玩家要的页面**真的打开了**；
 *   - 还是拉不下来 → 由 `handleRouteError` 接手（回退首页 + 提示），不会成死循环。
 *
 * @returns 是否发起了重试导航
 */
export async function retryPendingRoute(): Promise<boolean> {
  const key = ACCOUNT_STORAGE_KEYS.ROUTE_CHUNK_RETRY
  const targetKey = ACCOUNT_STORAGE_KEYS.ROUTE_CHUNK_TARGET
  const target = sessionFlags.get(targetKey)
  if (!target) {
    // 没有待重试的目标 ⇒ 本次会话的兜底预算重置（下次故障仍能完整重来一遍）
    sessionFlags.clear(key)
    return false
  }
  sessionFlags.clear(targetKey)
  try {
    await router.replace(target)
  } catch {
    // 失败已由 handleRouteError 接手（回退首页 + 提示），这里不再重复处理
    return false
  }
  sessionFlags.clear(key)
  return true
}
