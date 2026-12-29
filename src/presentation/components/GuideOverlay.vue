<script setup lang="ts">
/**
 * **引导层**（细化稿 §7）：描边呼吸高亮 + 底部说明卡。
 *
 * ## 它做什么
 *
 * 1. **高亮框**：绝对定位覆盖在目标元素上（2px 金色描边 + 呼吸辉光 + 顶部箭头）；
 * 2. **说明卡**：固定在底部，含守夜人引子、功能说明与按钮。
 *
 * ## 它**不**做什么
 *
 * ⚠ **不持有权威进度**：开场步骤一律读服务端存档里的 `save.tutorial.openingStep`
 *   （铁律 #11：只有服务端能写存档）。
 * ⚠ **不锁屏**：说明卡之外 `pointer-events: none` ——
 *   真正的「挡住某个功能」靠受限项的**置灰 + 解释**，不靠全屏遮罩（§7.8）。
 * ⚠ **「收起」不推进**：点「知道了」只是收起说明卡，**不推进**教学步骤（D1）。
 *   ⚠ 例外（评审 §14 · B8）：**纯查看型教学**另有一个「跳过」按钮 ——
 *   那四条不教任何操作，强制玩家点「看过了」没有机制价值。
 *
 * ## 让位（§7.4）
 *
 * 战斗回放 / 开包演出 / 离线结算弹窗打开时**隐藏**；
 * 关闭后**回到原步骤**，不重置进度。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { OPENING_WHITELIST_ROUTES } from '../../core/config/tutorial.ts'
import { useGuideStore, type ActiveGuide } from '../stores/guide'
import { useGameStore } from '../stores/game'

const guide = useGuideStore()
const game = useGameStore()
const route = useRoute()
const router = useRouter()

/** 高亮框位置（视口坐标） */
const box = ref<{ top: number; left: number; width: number; height: number; bottom: number } | null>(null)
/** 目标元素是否找得到（找不到 ⇒ 降级为无高亮的全宽说明卡，§7.5） */
const found = ref(false)
/** 已经为哪一组锚点报过「锚点未找到」（同一条只报一次，别在控制台里刷屏） */
let missingWarned = ''
/**
 * **说明卡此刻是否「让点击穿过去」**。
 *
 * ⚠ 默认 **false** = 卡片**吃点击**（见模板上的 `is-pass-through` 与
 *   `.guide-card` 的注释）：卡片是不透明的（`rgba(28, 25, 20, .97)`），
 *   玩家的手指落在卡面上，**预期是「什么都没发生」**，绝不是「点到了卡底下那个按钮」。
 *
 * ⚠ 唯一的例外：卡片**把目标整个盖住**时（目标矮、又正好落在底部那条带上）
 *   ⇒ 让点击穿过去，否则玩家点不到该点的那一步（死路，铁律 #22）。
 *   这时框还在目标上，穿过去的点击至少落在框里。
 */
const passThrough = ref(false)
/** 呼吸强度（0..1） */
const pulse = ref(0.5)
/** 说明卡元素（用于量高度与算避让） */
const cardEl = ref<HTMLElement | null>(null)
/** 收起态的摘要行元素（用于量高度与算避让） */
const chipEl = ref<HTMLElement | null>(null)
/** 当前贴底的说明面板（完整卡片或摘要行，二选一） */
const panelEl = computed(() => cardEl.value ?? chipEl.value)
/** 说明卡的额外上移量（避让目标用；0 = 不上移） */
const cardLift = ref(0)
/** 说明卡是否折叠成一行（实在放不下时**目标优先**，§7.6） */
const compact = ref(false)

/**
 * **当前要提示的那一条教学**（开场步骤优先，其次是页面承载着的模块教学）。
 * ⚠ 形状统一 ⇒ 模板只认一个字段集，不必写两套渲染。
 * ⚠ **开场优先**：开场期间只提示开场三步（门禁期间玩家进不去别的模块）。
 */
const teaching = computed(() => guide.opening ?? pickModule())

/**
 * **同页多模块时挑哪一条**。
 *
 * ⚠ **按「锚点指得到」来挑，而不是按模块表顺序死挑第一条**：
 *   背包页同时承载「背包物资」「队员训练」「遗物装备」三条，
 *   玩家在遗物页时不该看到讲物资的那条 ⇒
 *   逐条解析候选锚点，取**第一个页面上真的能指到**的那条；
 *   一条都指不到 ⇒ 退回第一条（降级为「只有说明卡、没有高亮」，§7.5）。
 */
function pickModule(): ActiveGuide | null {
  const list = guide.activeModules
  if (list.length === 0) return null
  // ⚠ 优先提示玩家刚点的那一条（「未完成的教学」清单 ⇒ 直达）
  //   同一页可能承载多条教学（队员详情页：升星 / 技能升级 / 训练进阶），
  //   默认按模块表顺序挑 ⇒ 玩家点「技能升级」却看到「队员升星」（点 A 弹出 B）。
  // ⚠ 只做「优先」不做「强制」：指不到锚点时仍回落到默认挑选（降级形态，§7.5）。
  const focusId = guide.focusId
  if (focusId) {
    const focused = list.find((m) => m.id === focusId)
    if (focused && resolveAnchor(focused.anchors)) return focused
  }
  for (const item of list) {
    if (resolveAnchor(item.anchors)) return item
  }
  return list[0] ?? null
}

/** 白名单页面（查规则的页面）不打扰玩家 */
const isWhitelisted = computed(() =>
  (OPENING_WHITELIST_ROUTES as readonly string[]).includes(String(route.name ?? '')),
)

/** 引导层是否该出现 */
const visible = computed(() => teaching.value !== null && !guide.suspended && !isWhitelisted.value)

/** 说明卡是否显示（「收起」只折叠卡片，不推进步骤） */
const cardVisible = computed(() => visible.value && !guide.cardHidden)

/**
 * 收起态：一行摘要（信息不被删除，点它能展开）
 *
 * ⚠ 早先的实现是「点了『知道了』⇒ 卡片整个消失，只剩一个点不动的
 *   金色高亮框」⇒ 框在、字没了，教学信息被删除而不是转移
 *   （玩家看到的是「这游戏卡了」）。
 */
const chipVisible = computed(() => visible.value && guide.cardHidden)

/** 是否要显示「前往」按钮（不在目标页时才显示） */
const needGo = computed(
  () => teaching.value?.kind === 'opening' && route.name !== teaching.value!.route,
)

// ─────────────────────────── 目标定位 ───────────────────────────

/**
 * **找目标元素**。
 *
 * ⚠ **两种写法都认**：
 *   ① `data-guide-anchor="<id>"`（模块表里标 `＋` 的：视图新加的锚点）；
 *   ② `data-testid="<id>"`（模块表里标 `✔` 的：现成的 testid 直接可用）。
 *   ⇒ 新旧锚点不用各写一套查找逻辑，也不会因为只加了 testid 就指不到。
 */
function queryAnchor(id: string): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>(`[data-guide-anchor="${id}"]`) ??
    document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  )
}

/**
 * **按候选表找目标**（第一个能指到的）。
 *
 * ⚠ 候选表的顺序就是**优先级**：模块表里排在前面的候选更贴近当前这一步
 *   （例：「遗物装备」先找详情页的「装备到队员」，找不到才退回仓库里的「打开遗物」）。
 */
function resolveAnchor(ids: readonly string[]): HTMLElement | null {
  for (const id of ids) {
    const el = queryAnchor(id)
    if (el) return el
  }
  return null
}

/** 当前锚点候选表 */
const anchorIds = computed(() => teaching.value?.anchors ?? [])

/** 当前锚点候选表里**第一个能指到的** id（用于提示与排障） */
const anchorId = computed(() => {
  for (const id of anchorIds.value) {
    if (queryAnchor(id)) return id
  }
  return anchorIds.value[0] ?? ''
})

let observed: Element | null = null
let observer: ResizeObserver | null = null

function observe(el: Element | null): void {
  if (observed === el) return
  observer?.disconnect()
  observed = el
  if (el && observer) observer.observe(el)
}

/**
 * **目标此刻是不是「真的看得见」**（没被抽屉 / 遮罩这类别的层压住）。
 *
 * ## 为什么必须判这一条（真机首测踩到的）
 *
 * 卡牌收藏教学指着「第一名队员卡」，玩家点开**英灵速览抽屉**之后，
 * 卡牌被抽屉盖住，而高亮框（z 145）比抽屉（z 140）高 ⇒
 * 框**仍然印在原坐标上**，横穿抽屉里的立绘与文字；
 * 抽屉内部上下滚动时「目标没动、框也没动」⇒
 * 玩家看到的是「框没框住卡牌」「滚动时框不跟」。
 *
 * ⚠ 正确的语义不是「框跟着抽屉滚」（那是在指一个已经被盖住的东西），
 *   而是 **§7.5 的降级形态**：指不到就别画框，只留说明卡。
 *
 * ## 判定口径
 *
 * 在「目标 ∩ 视口」里取几个采样点（中心 + 四角偏内），用 `elementsFromPoint`
 * 取该点上的层叠栈，**跳过引导层自己**（说明卡是吃点击的，它压住目标是「我们自己盖住」，
 * 不能据此判定目标不可见），再看第一个外部元素是不是目标本身或其后代。
 * **命中一个采样点就算看得见** ⇒：
 *   - 顶部吸顶栏盖住目标的上半截 ⇒ 下半截的点仍然命中目标 ⇒ 照常画框（只是框会压过吸顶栏，
 *     这是既有形态，不是这次要改的东西）；
 *   - 抽屉 / 遮罩盖住整块 ⇒ 全部采样点都命中外部元素 ⇒ 不画框。
 *
 * ⚠ `elementFromPoint` / `elementsFromPoint` 会自动跳过 `pointer-events: none`
 *   的元素 ⇒ 装饰层、`.guide-layer` 的外壳都不会误判成「遮挡」。
 * ⚠ 采样点**中心优先**：绝大多数情况一次命中就返回，别为了边界情形让每次量都付 5 次命中测试。
 *
 * @param el 目标元素
 * @param r 目标当前的视口矩形（调用方已量好，避免重复读布局）
 */
function isTargetExposed(el: Element, r: DOMRect): boolean {
  const left = Math.max(r.left, 0)
  const right = Math.min(r.right, window.innerWidth)
  const top = Math.max(r.top, 0)
  const bottom = Math.min(r.bottom, window.innerHeight)
  // 整块都在视口外（滚走了）⇒ 没有可见部分，不该画框
  if (right <= left || bottom <= top) return false
  const w = right - left
  const h = bottom - top
  const samples: readonly (readonly [number, number])[] = [
    [0.5, 0.5],
    [0.5, 0.75],
    [0.5, 0.25],
    [0.25, 0.5],
    [0.75, 0.5],
  ]
  for (const [fx, fy] of samples) {
    const x = left + w * fx
    const y = top + h * fy
    const stack = document.elementsFromPoint(x, y)
    const foreign = stack.find((node) => node.closest('.guide-layer') === null)
    if (foreign && (foreign === el || el.contains(foreign))) return true
  }
  return false
}

/**
 * 量一次目标位置。
 *
 * ⚠ **目标不在可视区时先滚过去**（§7.5）：`scrollIntoView` 会改变滚动位置，
 *   所以滚完要**再量一次**——这里用 `requestAnimationFrame` 等一帧。
 */
function measure(scrollFirst = false): void {
  const el = resolveAnchor(anchorIds.value)
  if (!el) {
    // ⚠ 只有「锚点根本不存在」才值得报警：目标被抽屉盖住 / 滚出视口是
    //   正常的降级形态（见 `isTargetExposed`），天天在控制台里刷告警会把真问题淹掉。
    if (import.meta.env.DEV && missingWarned !== anchorIds.value.join('/')) {
      missingWarned = anchorIds.value.join('/')
      console.warn(`[guide] 锚点未找到：${anchorIds.value.join(' / ')}（${teaching.value?.title ?? ''}）`)
    }
    found.value = false
    box.value = null
    observe(null)
    layoutCard()
    return
  }
  observe(el)
  if (scrollFirst) {
    const r = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (r.top < 0 || r.bottom > vh || r.left < 0 || r.right > vw) {
      el.scrollIntoView({ block: 'center', inline: 'center' })
      // ⚠ 滚完**再量一次**（滚动会改位置）⇒ 排版也必须跟着重排
      requestAnimationFrame(() => {
        measure(false)
        layoutCard()
      })
      return
    }
  }
  const r = el.getBoundingClientRect()
  // ⚠ 被抽屉 / 遮罩盖住 ⇒ **不画框**（§7.5 的降级形态，见 `isTargetExposed`）：
  //   框画在盖住目标的那一层上面，只会让人以为「框错位了」。
  if (!isTargetExposed(el, r)) {
    found.value = false
    box.value = null
    layoutCard()
    return
  }
  found.value = true
  box.value = { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom }
  // ⚠ **量完就排版**：说明卡的避让依赖「目标的位置」，
  //   排版若排在测量之前（或测量被滚动延后），卡片就会停在底部
  //   ⇒ **盖住目标**（竞技场「发起挑战」点不动就是这么来的）。
  layoutCard()
}

/**
 * **说明卡的「展开态高度」**（折叠态会把两行文案各压成一行 ⇒ 卡片会变矮）。
 *
 * ⚠ **为什么折叠判定必须用展开态高度**：
 *   拿「当前 DOM 高度」判定要不要折叠会**自我反馈**：
 *   折叠 ⇒ 卡片变矮 ⇒ 不再与目标重叠 ⇒ 取消折叠 ⇒ 卡片变高 ⇒ 又重叠 ⇒ ……
 *   最终停在哪一相取决于「还能重排几轮」
 *   （实测：同一份 E2E 用例**单跑绿、全量跑红**，差别只是重排轮数）。
 * ⇒ 折叠与否只取决于「目标位置 + 展开态高度」⇒ **确定**，不再抖动。
 *
 * ⚠ 量法：临时摘掉折叠类量一次再挂回去（同一帧内完成 ⇒ 浏览器不会画出中间态）。
 * ⚠ 缓存键带**教学 id / 路由 / 视口尺寸**：文案变了高度会变（窄屏换行更多），
 *   视口变了高度也会变（`.guide-card` 是 `max-height: min(38vh, 210px)` ⇒ **高度也参与**）
 *   ⇒ 键变了自然重量（只记宽度会漏掉「只改高度」的缩放）。
 */
let expandedCacheKey = ''
let expandedCacheH = 0

function expandedHeight(card: HTMLElement): number {
  const key = `${teaching.value?.id ?? ''}|${String(route.name ?? '')}|${window.innerWidth}x${window.innerHeight}`
  if (key === expandedCacheKey && expandedCacheH > 0) return expandedCacheH
  const had = card.classList.contains('compact')
  if (had) card.classList.remove('compact')
  const h = card.offsetHeight
  if (had) card.classList.add('compact')
  expandedCacheKey = key
  expandedCacheH = h
  return h
}

/**
 * **避让目标**（§7.6：说明卡不许盖住目标）。
 *
 * 目标在卡片上方 ⇒ 卡片整体上移；实在放不下 ⇒ **目标优先**，卡片折叠成一行。
 *
 * ⚠ 折叠与否只看「目标位置 + 展开态高度」⇒ **确定**（不随重排轮数漂移）。
 */
function layoutCard(): void {
  cardLift.value = 0
  compact.value = false
  passThrough.value = false
  const panel = panelEl.value
  const b = box.value
  if (panel && b) {
    const vh = window.innerHeight
    // 底栏高度随机型变，从卡片自己的 `bottom`（底栏 + 8px）反推，不另写一份
    const tabH = parseFloat(getComputedStyle(panel).bottom) - 8
    const card = cardEl.value
    // ⚠ 折叠判定一律用**展开态高度**（见 expandedHeight 的注释：不自我反馈）
    const expandedH = card ? expandedHeight(card) : panel.offsetHeight
    // 抬升量按**当前渲染高度**算（折叠态下卡片是矮卡）
    const actualH = panel.offsetHeight
    const cardTop = vh - tabH - 8 - expandedH
    // 目标与卡片区域重叠吗？
    if (b.bottom > cardTop && b.top < vh - tabH) {
      const lift = vh - b.top + 8 - (tabH + 8)
      if (b.top - 8 >= expandedH) {
        // 目标上方放得下整张卡 ⇒ 抬到目标上方
        cardLift.value = lift
      } else {
        // ⚠ 放不下 ⇒ **目标优先**：折叠成一行；
        //   再按折叠后的高度抬起来（别盖住目标）
        compact.value = true
        if (lift + actualH <= vh - 8) cardLift.value = lift
      }
    }
    // ⚠ **卡片是否「整个盖住了目标」**：只有这样才让点击穿过去（见 `passThrough`）。
    //   用几何算，**不读 `getBoundingClientRect`** —— 抬升有 0.18s 过渡，
    //   量到的是动画中间态（判错一次就会让卡片在下一次重排时换一个口径）。
    const top = vh - tabH - 8 - actualH - cardLift.value
    const bottom = vh - tabH - 8 - cardLift.value
    const coversFully =
      b.top >= top - 1 &&
      b.bottom <= bottom + 1 &&
      b.left >= 7 &&
      b.left + b.width <= window.innerWidth - 7
    passThrough.value = coversFully
  }
  // ⚠ 高度变了 ⇒ 抽屉要重新让位 ⇒ 锚点位置也会变 ⇒ 重量一次
  // ⚠ **最多重排 3 轮**：避让（卡片抬高）与让位（抽屉上移）会互相影响，
  //   来回跳就是死循环（页面直接卡住）⇒ 到上限就停，位置不完美但页面是活的。
  if (publishCardHeight() && relayoutRounds < 3) {
    relayoutRounds += 1
    requestAnimationFrame(() => {
      measure(false)
      layoutCard()
    })
  }
}

// ─────────────────────────── 让位给抽屉 ───────────────────────────

/**
 * **把说明卡占位的高度写成 CSS 变量 `--guide-card-h`**（写在 `documentElement` 上）。
 *
 * ⚠ **为什么必须有这一步**（实测踩过的坑）：
 *   说明卡是**贴底**的（z-index 145），抽屉 `.sheet-mask` 也是**贴底**的（z-index 140）
 *   ⇒ 两者**必然重叠**；卡片（连同它的按钮）默认吃点击
 *   ⇒ **卡片会把抽屉底栏的按钮截走**（trace 实锤：点击落到 `guide-dismiss`，
 *   抽屉里的「保存当前编队」「看过了」点不动）。
 *
 * ⚠ **为什么不用「把卡片 z-index 降到 139」**：那样抽屉里的教学（战术偏好 / 背包物资）
 *   **永远看不到说明卡** —— 文案与锚点都在抽屉里。
 * ⇒ 口径：**抽屉给卡片让位**（`global.css` 里 `.sheet` / `.sheet-col` 抬底边），
 *   卡片落在抽屉**下面**，两者不再重叠。
 *
 * @returns 高度是否变了（变了 ⇒ 抽屉要重新布局 ⇒ 锚点位置也变了）
 */
let publishedCardH = -1

/**
 * **连续重排轮数**（防死循环）。
 *
 * ⚠ 避让（卡片抬高）与让位（抽屉上移）**互相影响**：
 *   卡片抬高 → 抽屉上移 → 锚点位置变 → 卡片又要抬高 ……
 *   ⇒ 不设上限会变成 rAF 死循环（页面直接卡住，自动化里表现为「点击永远点不到」）。
 */
let relayoutRounds = 0

function publishCardHeight(): boolean {
  const el = panelEl.value
  // ⚠ 面板不可见时高度记 0 ⇒ 抽屉回到原来的位置（不留残余占位）
  const h = visible.value && el ? el.offsetHeight + 8 : 0
  if (h === publishedCardH) return false
  publishedCardH = h
  const root = document.documentElement
  if (h <= 0) root.style.removeProperty('--guide-card-h')
  else root.style.setProperty('--guide-card-h', `${h}px`)
  return true
}

// ─────────────────────────── 动效 ───────────────────────────

/** 减弱动效：系统设置或系统偏好任一命中 ⇒ 静态描边 */
const reduced = computed(
  () => game.save.settings.skipAnim || prefersReducedMotion(),
)

let raf = 0
let phaseStart = 0

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function tick(now: number): void {
  if (!phaseStart) phaseStart = now
  const t = ((now - phaseStart) % 1600) / 1600
  pulse.value = 0.5 + 0.5 * Math.sin(t * Math.PI * 2)
  raf = requestAnimationFrame(tick)
}

function startPulse(): void {
  if (raf !== 0) return
  phaseStart = 0
  raf = requestAnimationFrame(tick)
}

function stopPulse(): void {
  if (raf !== 0) cancelAnimationFrame(raf)
  raf = 0
  pulse.value = 0.5
}

/**
 * **引导层可见期间的兜底重量**（低频，2Hz）。
 *
 * ⚠ 它只是**兜底**：抽屉开合这类「目标没动、**盖住它的人变了**」由下面的
 *   `MutationObserver`（`onDomMutated`）在下一帧就处理了。
 *   这里保留一个低频轮询，是为了兜住「既不增删节点、也不滚动 / resize」
 *   却让遮挡关系变了的情形（例如只切 class / 改 `pointer-events` 的浮层）。
 *
 * ⚠ 为什么是 2Hz 而不是 rAF：这个量测是纯几何 + 一次命中测试，
 *   2Hz 的开销可以忽略；而引导层只在教学期间出现（不是常驻进程），
 *   拿一个常驻 rAF 去换这点实时性才是真正的浪费（对比 `tick` 的注释）。
 *   `layoutCard()` 的结果是**确定**的（同输入同输出）⇒ 重复量不会抖动。
 *
 * ⚠ 声明必须在 `watch(visible)` **之前**（那个 watcher 是 `immediate` 的，
 *   早于函数体执行 ⇒ 写在后面会撞上 TDZ）。
 */
const WATCHDOG_MS = 500
let watchdog = 0

function startWatchdog(): void {
  if (watchdog !== 0) return
  watchdog = window.setInterval(() => measure(false), WATCHDOG_MS)
}

function stopWatchdog(): void {
  if (watchdog !== 0) window.clearInterval(watchdog)
  watchdog = 0
}

/**
 * **DOM 结构变化 ⇒ 立刻重量**（抽屉 / 遮罩挂载或卸载的**即时**响应）。
 *
 * ⚠ 为什么需要它（真机复验踩到的）：抽屉开合是「目标没动、盖住它的人变了」，
 *   滚动 / resize / 尺寸变化都不会触发；只靠 `WATCHDOG_MS` 轮询的话，
 *   框要等 0–500ms 才消失（实测 157ms）⇒ 玩家看到的是「框闪了一下才没」，
 *   而不是「点开抽屉，框就没了」。抽屉是 `v-if` 挂载 / 卸载节点 ⇒
 *   `MutationObserver(childList)` 在它挂上 DOM 的那一帧就回调 ⇒
 *   下一帧 rAF 重量 ⇒ 框与抽屉开合同步（≤1 帧）。
 *
 * ⚠ **必须忽略引导层自己的结构变化**：框 / 说明卡 / 摘要行都是 `v-if`，
 *   它们随 `found` / `cardVisible` 增删节点也是 childList 变更；
 *   不过滤就会「自己改 DOM ⇒ 又触发自己重量」（虽然结果确定会收敛，
 *   但白白多跑一轮几何量测）。判据：变更的 target 在 `.guide-layer` 内 ⇒ 不看。
 *
 * ⚠ 只观察 `childList`（不观察 attributes）：抽屉开合是节点增删；
 *   而引导层自己的 `:style` / `:class` 更新都是 attribute 变更，
 *   不观察它们本身就少了一大类自激源。watchdog 仍保留作兜底
 *   （例如只切 class 显隐、不增删节点的浮层）。
 */
let domObserver: MutationObserver | null = null
let domRaf = 0

function onDomMutated(records: MutationRecord[]): void {
  const relevant = records.some((rec) => {
    const target = rec.target
    const elem = target instanceof Element ? target : target.parentElement
    return elem !== null && elem.closest('.guide-layer') === null
  })
  if (!relevant || domRaf !== 0) return
  domRaf = requestAnimationFrame(() => {
    domRaf = 0
    if (!visible.value) return
    measure(false)
  })
}

function startDomObserver(): void {
  if (domObserver) return
  domObserver = new MutationObserver(onDomMutated)
  domObserver.observe(document.body, { childList: true, subtree: true })
}

function stopDomObserver(): void {
  domObserver?.disconnect()
  domObserver = null
  if (domRaf !== 0) cancelAnimationFrame(domRaf)
  domRaf = 0
}

/**
 * **辉光只在引导层可见时跑**。
 *
 * ⚠ 引导层是**全局常驻挂载**的（`App.vue`），而 `visible` 在开场结束后
 *   一直是 false ⇒ 若 rAF 循环不跟着停，就是**整个游戏生命周期都在 60fps 空转**
 *   （每帧还写一次 ref ⇒ 触发 Vue 重渲染）⇒ 手机上白烧电、后台更耗。
 *
 * ⚠ 兜底重量（`WATCHDOG_MS`）同理：只跟着 `visible` 开关。
 */
watch(
  visible,
  (on) => {
    if (on && !reduced.value) startPulse()
    else stopPulse()
    if (on) {
      startWatchdog()
      startDomObserver()
    } else {
      stopWatchdog()
      stopDomObserver()
    }
  },
  { immediate: true },
)

// ─────────────────────────── 生命周期 ───────────────────────────

/**
 * **滚动 / 尺寸变化 ⇒ 重量**。
 *
 * ⚠ **一帧只量一次**：手机上一次滑动会连发几十个 `scroll` 事件，
 *   而每次量都要做一次命中测试（`elementsFromPoint`，见 `isTargetExposed`）
 *   ⇒ 不合并的话滑动会明显掉帧。合并到 rAF 后每帧最多一次。
 */
let scrollRaf = 0

function onScroll(): void {
  if (scrollRaf !== 0) return
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0
    measure(false)
  })
}

onMounted(() => {
  observer = new ResizeObserver(() => measure(false))
  // 滚动监听用**捕获**阶段：`.body` 里的滚动事件不冒泡，但会被捕获到
  document.addEventListener('scroll', onScroll, { capture: true, passive: true })
  window.addEventListener('resize', onScroll)
  void nextTick(() => measure(true))
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  observed = null
  document.removeEventListener('scroll', onScroll, { capture: true })
  window.removeEventListener('resize', onScroll)
  if (scrollRaf !== 0) cancelAnimationFrame(scrollRaf)
  scrollRaf = 0
  stopWatchdog()
  stopDomObserver()
  stopPulse()
  // ⚠ 引导层没了 ⇒ 抽屉必须回到原来的位置（别留一截空占位）
  publishedCardH = -1
  document.documentElement.style.removeProperty('--guide-card-h')
})

/**
 * **卡片显隐 ⇒ 抽屉的让位高度跟着变**。
 *
 * ⚠ 「收起」折叠卡片后，抽屉要**弹回原位**（否则底下留一条空白）。
 */
watch(cardVisible, async () => {
  await nextTick()
  publishCardHeight()
  // ⚠ 完整卡片与摘要行高度不同 ⇒ 避让量也要重量一次
  layoutCard()
})

/** 步骤 / 路由变化 ⇒ 重新定位目标 */
watch(
  () => [teaching.value?.id ?? '', route.path, visible.value],
  async () => {
    guide.showCard()
    // ⚠ 换了一条教学 ⇒ 重排轮数清零（新一轮的避让与让位重新开始）
    relayoutRounds = 0
    await nextTick()
    // ⚠ `measure` 内部就会排版（避让目标）⇒ 不要再单独排一次
    measure(true)
  },
)

/**
 * **承载的模块清单变了 ⇒ 重新定位**（抽屉开合、面板弹出）。
 *
 * ⚠ 「知道了」只收起说明卡，**不推进**教学 ⇒ 这里**不**调 `showCard()`，
 *   否则玩家收起卡片后随便开一个抽屉，卡片又弹回来（体验很差）。
 */
watch(
  () => guide.activeModules.map((m) => m.id).join(','),
  async () => {
    await nextTick()
    measure(false)
  },
)

/** 让位状态变化 ⇒ 恢复后重新定位 */
watch(
  () => guide.suspended,
  async () => {
    await nextTick()
    measure(false)
  },
)

/** 动效偏好变化 */
watch(reduced, (v) => {
  // ⚠ 同样要看 `visible`：引导层不可见时**不启动**辉光（否则又是常驻空转）
  if (v || !visible.value) stopPulse()
  else startPulse()
})

/** 战斗回放 / 离线结算弹窗打开时让位（§7.4） */
watch(
  () => game.challengeReplay,
  (v) => (v ? guide.suspend('replay') : guide.resume('replay')),
  { immediate: true },
)
watch(
  () => game.offlineReport,
  (v) => (v ? guide.suspend('offline') : guide.resume('offline')),
  { immediate: true },
)

// ─────────────────────────── 交互 ───────────────────────────

function gotoTarget(): void {
  const def = teaching.value
  if (!def) return
  void router.push({ name: def.route })
}

function openCompliance(): void {
  void router.push('/compliance')
}

/**
 * **能不能「跳过」当前这条教学**（评审 §14 · B8）。
 *
 * ⚠ 只有**纯查看型**教学为 true（配置里标了 `skippable` 的那四条）
 *   —— 跳过它们不损失任何机制收益。
 */
const canSkip = computed(() => teaching.value?.kind === 'module' && teaching.value.skippable === true)

/**
 * **跳过当前这条教学**（评审 §14 · B8）。
 *
 * ⚠ 动作走**确认通道**（`tutorial.ack` + `skipped: true`）⇒
 *   服务端校验（模块存在 / 已触发 / 标了可跳过）后才落库（铁律 #11）。
 * ⚠ 跳过后这条教学 `done` ⇒ 引导层不再提示，它锁住的功能随之解除。
 */
async function skipTeaching(): Promise<void> {
  const def = teaching.value
  if (!def || def.kind !== 'module') return
  const res = await game.skipTutorial(def.id)
  if (!res) return
  game.notify('已跳过这条教学', 'ok')
}
</script>

<template>
  <div v-if="visible" class="guide-layer" data-testid="guide-layer">
    <!--
      高亮框：**贴在目标上**，不做聚光灯挖洞
      （挖洞在微信内置浏览器与滚动下容易错位，细化稿 §7.2）。
    -->
    <div
      v-if="box && found"
      class="guide-highlight"
      data-testid="guide-highlight"
      :data-guide-anchor-id="anchorId"
      :style="{
        top: `${box.top}px`,
        left: `${box.left}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        boxShadow: reduced
          ? '0 0 0 2px rgba(232, 200, 122, 0.95)'
          : `0 0 ${8 + 14 * pulse}px rgba(232, 200, 122, ${0.25 + 0.35 * pulse})`,
      }"
    >
      <span class="guide-arrow" />
    </div>

    <!-- 说明卡（完整态） -->
    <div
      v-if="cardVisible && teaching"
      ref="cardEl"
      class="guide-card"
      :class="{ compact, 'is-pass-through': passThrough }"
      :data-compact="compact ? 'true' : 'false'"
      data-testid="guide-card"
      :style="{ transform: `translateY(-${cardLift}px)` }"
    >
      <p class="guide-narrative" data-testid="guide-narrative">{{ teaching.narrative }}</p>
      <!--
        ⚠ 功能说明**任何时候都在**（compact 也不例外）：
          早先的实现是「compact 时整行删掉说明」⇒
          玩家在最需要知道「该点哪里」的时刻只拿到一句氛围台词
          ⇒ 教学信息被删除。现在改成「两行都压成一行」（CSS clamp）。
      -->
      <p class="guide-instruction" data-testid="guide-instruction">
        {{ teaching.instruction }}
      </p>
      <!--
        ⚠ **落地提示**（可选）：锚点不在当前页上时（例：遗物强化在详情抽屉里，
          而清单直达的是仓库）⇒ 告诉玩家「到了这儿要点哪里」，别让他以为走错了。
      -->
      <p v-if="teaching.landingHint" class="guide-landing" data-testid="guide-landing">
        {{ teaching.landingHint }}
      </p>
      <div class="guide-actions">
        <button
          v-if="needGo"
          class="btn btn-primary btn-sm"
          data-testid="guide-go"
          @click="gotoTarget"
        >
          {{ teaching.actionLabel }}
        </button>
        <button
          v-if="teaching.kind === 'opening' && teaching.id === '1'"
          class="btn btn-sm btn-ghost"
          data-testid="guide-compliance"
          @click="openCompliance"
        >
          概率与保底公示
        </button>
        <!--
          ⚠ 「跳过」（评审 §14 · B8）：只给**纯查看型**教学
            （配置里标了 `skippable` 的那四条）⇒
            玩家路过时可以「跳过这条教学」，它锁住的功能随之解除。
        -->
        <button
          v-if="canSkip"
          class="btn btn-sm btn-ghost"
          data-testid="guide-skip"
          @click="skipTeaching"
        >
          跳过
        </button>
        <button
          class="btn btn-sm btn-ghost"
          data-testid="guide-dismiss"
          @click="guide.hideCard()"
        >
          收起
        </button>
      </div>
    </div>

    <!--
      收起态：一行摘要。

      ⚠ 为什么要有它：点「收起」后如果什么都不剩，玩家就只剩一个
        **点不动**的金色高亮框（框 pointer-events:none）⇒
        说明被删除、且无法再唤回 ⇒ 看起来像「引导坏了」。
      ⇒ 留一行摘要（引子 + 「展开」）⇒ 信息被折叠，不是被删除。
    -->
    <div
      v-else-if="chipVisible && teaching"
      ref="chipEl"
      class="guide-chip"
      :class="{ 'is-pass-through': passThrough }"
      :style="{ transform: `translateY(-${cardLift}px)` }"
      data-testid="guide-card-collapsed"
    >
      <span class="guide-chip-text" data-testid="guide-chip-text">{{ teaching.narrative }}</span>
      <button
        v-if="needGo"
        class="btn btn-primary btn-sm"
        data-testid="guide-go-collapsed"
        @click="gotoTarget"
      >
        {{ teaching.actionLabel }}
      </button>
      <button
        class="btn btn-sm btn-ghost"
        data-testid="guide-expand"
        @click="guide.showCard()"
      >
        展开
      </button>
    </div>
  </div>
</template>

<style scoped>
/*
 * 引导层（细化稿 §7.3）：
 * z-index 145 —— 高于底部抽屉（140）⇒ 能指向抽屉里的元素；
 * 低于战斗回放（150）⇒ 演出时自动让位；低于 toast（200）⇒ 提示条仍能压在最上面。
 *
 * ⚠ **不用 CSS animation** 做呼吸：CSS 动画的优先级高于行内样式，
 *   会把行内淡入淡出顶掉（AGENTS.md 铁律 #23 的教训）⇒ 辉光由 JS 按时间推导。
 */
.guide-layer {
  position: fixed;
  inset: 0;
  z-index: 145;
  pointer-events: none;
}

.guide-highlight {
  position: absolute;
  border: 2px solid rgba(232, 200, 122, 0.95);
  border-radius: 8px;
  pointer-events: none;
}

.guide-arrow {
  position: absolute;
  top: -9px;
  left: 50%;
  width: 0;
  height: 0;
  transform: translateX(-50%);
  border-left: 7px solid transparent;
  border-right: 7px solid transparent;
  border-top: 8px solid rgba(232, 200, 122, 0.95);
}

.guide-card {
  position: fixed;
  left: 8px;
  right: 8px;
  bottom: calc(var(--tab-h) + 8px);
  max-height: min(38vh, 210px);
  overflow-y: auto;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid rgba(232, 200, 122, 0.45);
  background: rgba(28, 25, 20, 0.97);
  box-shadow: 0 -6px 22px rgba(0, 0, 0, 0.45);
  /*
   * ⚠ **卡片吃点击**（`pointer-events: auto`）—— 真机首测踩到的坑：
   *   早先整张卡是 `pointer-events: none`，只有按钮吃点击 ⇒
   *   卡面是不透明的（`rgba(28, 25, 20, .97)`），玩家的手指落在卡面上，
   *   点击却**穿到卡底下的页面**去了：阵位页点到「空位 4」、图鉴页点到英灵卡、
   *   速览抽屉开着时点到遮罩（直接把抽屉关掉）。
   *   ⇒ 视觉（不透明的一张卡）与行为（点什么都没发生）必须一致。
   *
   * ⚠ 唯一的例外是 `.is-pass-through`：卡片**整个盖住了目标**时（目标矮、
   *   又正好落在底部那条带上），穿过去的点击正是玩家该点的那一步
   *   （否则就是死路，铁律 #22）。由 `layoutCard()` 按几何算，不靠猜。
   */
  pointer-events: auto;
  transition: transform 0.18s ease-out;
}

.guide-card.is-pass-through {
  pointer-events: none;
}

.guide-card button {
  pointer-events: auto;
}

.guide-card.compact {
  max-height: none;
  overflow: hidden;
}

/*
 * ⚠ compact 时**两行都保留**，只是各压成一行（clamp）。
 *   早先的实现是「compact ⇒ 删掉功能说明」⇒
 *   玩家在最需要操作说明的时候只拿到一句氛围台词。
 */
.guide-card.compact .guide-narrative,
.guide-card.compact .guide-instruction,
.guide-card.compact .guide-landing {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.guide-narrative {
  margin: 0 0 6px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--c-gold-2);
}

.guide-instruction {
  margin: 0;
  font-size: 13px;
  line-height: 1.8;
  color: var(--c-text);
}

/** 落地提示：比功能说明更轻的一行（「到了那儿再做什么」） */
.guide-landing {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-gold-2);
}

.guide-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

/*
 * 收起态的摘要行（贴底，与说明卡同一套让位机制）。
 *
 * ⚠ 摘要行**同样吃点击**（与说明卡同一口径：不透明的一行，点上去就不该穿透），
 *   只有「整个盖住目标」时才让开（`.is-pass-through`）。
 */
.guide-chip {
  position: fixed;
  left: 8px;
  right: 8px;
  bottom: calc(var(--tab-h) + 8px);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(232, 200, 122, 0.45);
  background: rgba(28, 25, 20, 0.97);
  box-shadow: 0 -6px 22px rgba(0, 0, 0, 0.45);
  pointer-events: auto;
  transition: transform 0.18s ease-out;
}

.guide-chip.is-pass-through {
  pointer-events: none;
}

.guide-chip button {
  pointer-events: auto;
  flex: none;
}

.guide-chip-text {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--c-gold-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
