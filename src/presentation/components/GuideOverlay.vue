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
import { useGuideStore } from '../stores/guide'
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

/** 当前步骤定义 */
const step = computed(() => guide.current)

/** 白名单页面（查规则的页面）不打扰玩家 */
const isWhitelisted = computed(() =>
  (OPENING_WHITELIST_ROUTES as readonly string[]).includes(String(route.name ?? '')),
)

/** 引导层是否该出现 */
const visible = computed(() => guide.active && !guide.suspended && !isWhitelisted.value)

/** 说明卡是否显示（「知道了」只收起卡片，不推进步骤） */
const cardVisible = computed(() => visible.value && !guide.cardHidden)

/** 是否要显示「前往」按钮（不在目标页时才显示） */
const needGo = computed(() => step.value !== null && route.name !== step.value!.route)

/** 目标锚点 id */
const anchorId = computed(() => step.value?.anchor ?? '')

// ─────────────────────────── 目标定位 ───────────────────────────

function findTarget(): HTMLElement | null {
  const id = anchorId.value
  if (!id) return null
  return document.querySelector<HTMLElement>(`[data-guide-anchor="${id}"]`)
}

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
  const el = findTarget()
  if (!el) {
    if (found.value) {
      found.value = false
      box.value = null
      if (import.meta.env.DEV) {
        console.warn(`[guide] 锚点未找到：${anchorId.value}（${step.value?.title ?? ''}）`)
      }
    }
    observe(null)
    return
  }
  observe(el)
  if (scrollFirst) {
    const r = el.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    if (r.top < 0 || r.bottom > vh || r.left < 0 || r.right > vw) {
      el.scrollIntoView({ block: 'center', inline: 'center' })
      requestAnimationFrame(() => measure(false))
      return
    }
  }
  const r = el.getBoundingClientRect()
  found.value = true
  box.value = { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom }
}

/**
 * **避让目标**（§7.6：说明卡不许盖住目标）。
 *
 * 目标在卡片上方 ⇒ 卡片整体上移；实在放不下 ⇒ **目标优先**，卡片折叠成一行。
 */
function layoutCard(): void {
  cardLift.value = 0
  compact.value = false
  const el = cardEl.value
  const b = box.value
  if (!el || !b) return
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
})

/** 步骤 / 路由变化 ⇒ 重新定位目标 */
watch(
  () => [guide.step, route.path, visible.value],
  async () => {
    guide.showCard()
    await nextTick()
    measure(true)
    await nextTick()
    layoutCard()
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
  const def = step.value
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
      v-if="cardVisible && step"
      ref="cardEl"
      class="guide-card"
      :class="{ compact }"
      data-testid="guide-card"
      :style="{ transform: `translateY(-${cardLift}px)` }"
    >
      <p class="guide-narrative" data-testid="guide-narrative">{{ step.narrative }}</p>
      <p v-if="!compact" class="guide-instruction" data-testid="guide-instruction">
        {{ step.instruction }}
      </p>
      <div class="guide-actions">
        <button
          v-if="needGo"
          class="btn btn-primary btn-sm"
          data-testid="guide-go"
          @click="gotoTarget"
        >
          {{ step.actionLabel }}
        </button>
        <button
          v-if="step.step === 1 && !compact"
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
  pointer-events: auto;
  transition: transform 0.18s ease-out;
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
