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
 * ⚠ **不跳过**：「知道了」只是收起说明卡，**不推进**教学步骤（D1）。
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
/** 呼吸强度（0..1） */
const pulse = ref(0.5)
/** 说明卡元素（用于量高度与算避让） */
const cardEl = ref<HTMLElement | null>(null)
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

/** 说明卡是否显示（「知道了」只收起卡片，不推进步骤） */
const cardVisible = computed(() => visible.value && !guide.cardHidden)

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
 * 量一次目标位置。
 *
 * ⚠ **目标不在可视区时先滚过去**（§7.5）：`scrollIntoView` 会改变滚动位置，
 *   所以滚完要**再量一次**——这里用 `requestAnimationFrame` 等一帧。
 */
function measure(scrollFirst = false): void {
  const el = resolveAnchor(anchorIds.value)
  if (!el) {
    if (found.value) {
      found.value = false
      box.value = null
      if (import.meta.env.DEV) {
        console.warn(`[guide] 锚点未找到：${anchorIds.value.join(' / ')}（${teaching.value?.title ?? ''}）`)
      }
    }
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
  found.value = true
  box.value = { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom }
  // ⚠ **量完就排版**：说明卡的避让依赖「目标的位置」，
  //   排版若排在测量之前（或测量被滚动延后），卡片就会停在底部
  //   ⇒ **盖住目标**（竞技场「发起挑战」点不动就是这么来的）。
  layoutCard()
}

/**
 * **避让目标**（§7.6：说明卡不许盖住目标）。
 *
 * 目标在卡片上方 ⇒ 卡片整体上移；实在放不下 ⇒ **目标优先**，卡片折叠成一行。
 */
function layoutCard(): void {  cardLift.value = 0
  compact.value = false
  const el = cardEl.value
  const b = box.value
  if (el && b) {
    const vh = window.innerHeight
    const tabH = 58
    const cardH = el.offsetHeight
    const cardTop = vh - tabH - 8 - cardH
    // 目标与卡片区域重叠吗？
    if (b.bottom > cardTop && b.top < vh - tabH) {
      const lift = vh - b.top + 8 - (tabH + 8)
      if (lift + cardH <= vh - 8) {
        cardLift.value = lift
      } else {
        compact.value = true
      }
    }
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
 *   ⇒ 两者**必然重叠**；卡片虽然 `pointer-events: none`，但卡片里的**按钮**是 `auto`
 *   ⇒ **卡片按钮会把抽屉底栏的按钮截走**（trace 实锤：点击落到 `guide-dismiss`，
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
  const el = cardEl.value
  // ⚠ 卡片不可见时高度记 0 ⇒ 抽屉回到原来的位置（不留残余占位）
  const h = cardVisible.value && el ? el.offsetHeight + 8 : 0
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
 * **辉光只在引导层可见时跑**。
 *
 * ⚠ 引导层是**全局常驻挂载**的（`App.vue`），而 `visible` 在开场结束后
 *   一直是 false ⇒ 若 rAF 循环不跟着停，就是**整个游戏生命周期都在 60fps 空转**
 *   （每帧还写一次 ref ⇒ 触发 Vue 重渲染）⇒ 手机上白烧电、后台更耗。
 */
watch(
  visible,
  (on) => {
    if (on && !reduced.value) startPulse()
    else stopPulse()
  },
  { immediate: true },
)

// ─────────────────────────── 生命周期 ───────────────────────────

function onScroll(): void {
  measure(false)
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
  stopPulse()
  // ⚠ 引导层没了 ⇒ 抽屉必须回到原来的位置（别留一截空占位）
  publishedCardH = -1
  document.documentElement.style.removeProperty('--guide-card-h')
})

/**
 * **卡片显隐 ⇒ 抽屉的让位高度跟着变**。
 *
 * ⚠ 「知道了」收起卡片后，抽屉要**弹回原位**（否则底下留一条空白）。
 */
watch(cardVisible, () => {
  publishCardHeight()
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

    <!-- 说明卡 -->
    <div
      v-if="cardVisible && teaching"
      ref="cardEl"
      class="guide-card"
      :class="{ compact }"
      data-testid="guide-card"
      :style="{ transform: `translateY(-${cardLift}px)` }"
    >
      <p class="guide-narrative" data-testid="guide-narrative">{{ teaching.narrative }}</p>
      <p v-if="!compact" class="guide-instruction" data-testid="guide-instruction">
        {{ teaching.instruction }}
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
          v-if="teaching.kind === 'opening' && teaching.id === '1' && !compact"
          class="btn btn-sm btn-ghost"
          data-testid="guide-compliance"
          @click="openCompliance"
        >
          概率与保底公示
        </button>
        <button
          class="btn btn-sm btn-ghost"
          data-testid="guide-dismiss"
          @click="guide.hideCard()"
        >
          知道了
        </button>
      </div>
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
   * ⚠ **说明卡本身不吃点击**（只有里面的按钮吃）：
   *   它是贴底的一张卡 ⇒ 盖住页面底部那一块。
   *   若整张卡都 `pointer-events: auto`，玩家（在自动化里也一样）
   *   就点不到卡片下面那个按钮 —— 引导层反而成了「挡路的」。
   *   ⇒ 卡片只负责「看」，按钮才负责「点」（铁律 #29 的「可点性」原则）。
   */
  pointer-events: none;
  transition: transform 0.18s ease-out;
}

.guide-card button {
  pointer-events: auto;
}

.guide-card.compact {
  max-height: none;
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

.guide-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
</style>
