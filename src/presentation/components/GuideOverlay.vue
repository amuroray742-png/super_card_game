<script setup lang="ts">
/**
 * 引导气泡：圈住目标，旁边一句话。
 *
 * 只指看得见的目标，被抽屉盖住或滚出屏幕时整个收起。做没做完由服务端判断，关掉气泡不算做完。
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

interface Box { top: number; left: number; width: number; height: number }

/** 正在显示的引导和它指着的目标。没有目标时只剩「前往」提示，停在 `dock` 高度。 */
const shown = ref<{ guide: ActiveGuide; anchor: string; box: Box | null; dock?: string } | null>(null)

/** 规则、公示和设置页不打扰 */
const quiet = computed(() => (OPENING_WHITELIST_ROUTES as readonly string[]).includes(String(route.name ?? '')))
const candidates = computed(() => (guide.suspended || quiet.value ? [] : guide.candidates))

// ─────────────────────────── 找目标 ───────────────────────────

function findAnchor(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-guide-anchor="${id}"]`)
    ?? document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
}

/** 目标在屏幕内且没被别的层盖住。取几个点看最上层是不是它，跳过引导层自己。 */
function isExposed(el: Element, r: DOMRect): boolean {
  const left = Math.max(r.left, 0)
  const top = Math.max(r.top, 0)
  const width = Math.min(r.right, window.innerWidth) - left
  const height = Math.min(r.bottom, window.innerHeight) - top
  if (width <= 0 || height <= 0) return false
  return [[0.5, 0.5], [0.5, 0.75], [0.5, 0.25], [0.25, 0.5], [0.75, 0.5]].some(([x, y]) => {
    const hit = document
      .elementsFromPoint(left + width * x, top + height * y)
      .find((node) => !node.closest('.guide-layer'))
    return !!hit && el.contains(hit)
  })
}

// 开场步骤，或者从清单点进来的引导，目标不在屏幕内时滚过去一次
let scrollTo = ''

function measure(): void {
  for (const g of candidates.value) {
    for (const anchor of g.anchors) {
      const el = findAnchor(anchor)
      if (!el) continue
      let r = el.getBoundingClientRect()
      if (scrollTo === g.id) {
        scrollTo = ''
        if (r.top < 0 || r.bottom > window.innerHeight) {
          el.scrollIntoView({ block: 'center', inline: 'nearest' })
          r = el.getBoundingClientRect()
        }
      }
      if (!isExposed(el, r)) continue
      shown.value = { guide: g, anchor, box: { top: r.top, left: r.left, width: r.width, height: r.height } }
      return
    }
  }
  const away = candidates.value.find((g) => g.kind === 'opening' && g.route !== route.name)
  shown.value = away ? { guide: away, anchor: '', box: null, dock: dockAt() } : null
}

/** 「前往」提示停在底栏上方，这一页的主按钮也在下半屏时停在它上方，不挡着点 */
function dockAt(): string {
  const main = [...document.querySelectorAll('.body .btn-primary')].find((el) => isExposed(el, el.getBoundingClientRect()))
  const top = main?.getBoundingClientRect().top ?? 0
  return top > window.innerHeight / 2 ? `${window.innerHeight - top + GAP}px` : 'calc(var(--tab-h) + 12px)'
}

let raf = 0
function schedule(): void {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    measure()
  })
}

// 滚动、缩放、抽屉开合都会改变目标位置或遮挡，低频轮询兜住图片加载和过渡动画
let observer: MutationObserver | null = null
let timer = 0

function start(): void {
  if (observer) return
  observer = new MutationObserver((records) => {
    if (records.some((r) => !(r.target as Element).closest?.('.guide-layer'))) schedule()
  })
  observer.observe(document.body, { childList: true, subtree: true })
  timer = window.setInterval(schedule, 500)
  document.addEventListener('scroll', schedule, { capture: true, passive: true })
  window.addEventListener('resize', schedule)
}

function stop(): void {
  observer?.disconnect()
  observer = null
  window.clearInterval(timer)
  document.removeEventListener('scroll', schedule, { capture: true })
  window.removeEventListener('resize', schedule)
}

watch(
  () => [candidates.value.map((g) => g.id).join(), route.path],
  async () => {
    if (candidates.value.length) start()
    else stop()
    const first = candidates.value[0]
    if (first && (first.kind === 'opening' || first.id === guide.focusId)) scrollTo = first.id
    await nextTick()
    measure()
  },
)
// 开场的气泡换个页面就重新出现，否则新玩家会找不到下一步
watch(() => route.path, () => { if (guide.opening) guide.restore(guide.opening.id) })

onMounted(() => {
  if (candidates.value.length) start()
  scrollTo = guide.opening?.id ?? ''
  void nextTick(measure)
})
onBeforeUnmount(() => {
  stop()
  cancelAnimationFrame(raf)
})

watch(() => game.challengeReplay, (v) => (v ? guide.suspend('replay') : guide.resume('replay')), { immediate: true })
watch(() => game.offlineReport, (v) => (v ? guide.suspend('offline') : guide.resume('offline')), { immediate: true })

// ─────────────────────────── 摆放 ───────────────────────────

const GAP = 12
const ROOM = 110
const MARGIN = 8

/** 上方放得下就在上方，其次下方，都不行就压在目标里面。横向跟着目标中心，但不出屏幕。 */
const place = computed(() => {
  const box = shown.value?.box
  if (!box) return { side: 'dock', style: { bottom: shown.value?.dock }, arrow: '' }
  const vw = window.innerWidth
  const vh = window.innerHeight
  const cx = Math.min(Math.max(box.left + box.width / 2, MARGIN + 16), vw - MARGIN - 16)
  const share = (cx - MARGIN) / (vw - MARGIN * 2)
  const x = { left: `${cx}px`, transform: `translateX(${-share * 100}%)` }
  const arrow = `${share * 100}%`
  const bottom = box.top + box.height
  if (box.top >= ROOM) return { side: 'above', style: { ...x, bottom: `${vh - box.top + GAP}px` }, arrow }
  if (vh - bottom >= ROOM) return { side: 'below', style: { ...x, top: `${bottom + GAP}px` }, arrow }
  return { side: 'inside', style: { ...x, top: `${Math.max(box.top, 0) + GAP}px` }, arrow }
})
</script>

<template>
  <div v-if="shown" class="guide-layer" :class="{ still: game.save.settings.skipAnim }" data-testid="guide-layer">
    <div
      v-if="shown.box"
      class="guide-ring"
      data-testid="guide-highlight"
      :data-guide-anchor-id="shown.anchor"
      :style="{
        top: `${shown.box.top}px`,
        left: `${shown.box.left}px`,
        width: `${shown.box.width}px`,
        height: `${shown.box.height}px`,
      }"
    />
    <div class="guide-bubble" :class="place.side" :style="place.style" data-testid="guide-card" role="status">
      <p data-testid="guide-instruction">{{ shown.guide.instruction }}</p>
      <button class="guide-x" data-testid="guide-dismiss" aria-label="关闭提示" @click="guide.dismiss(shown.guide.id)">×</button>
      <div v-if="shown.guide.kind === 'opening' && (!shown.box || shown.guide.id === '1')" class="guide-links">
        <button v-if="!shown.box" class="go" data-testid="guide-go" @click="router.push({ name: shown.guide.route })">
          {{ shown.guide.actionLabel }}
        </button>
        <button v-if="shown.guide.id === '1'" data-testid="guide-compliance" @click="router.push('/compliance')">
          概率与保底公示
        </button>
      </div>
      <i v-if="shown.box" class="guide-tip" :style="{ left: place.arrow }" />
    </div>
  </div>
</template>

<style scoped>
/* 高于抽屉（140）才能指到抽屉里，低于战斗回放（150）和提示条（200） */
.guide-layer {
  position: fixed;
  inset: 0;
  z-index: 145;
  pointer-events: none;
}

.guide-ring {
  position: absolute;
  border-radius: 8px;
  outline: 2px solid #ffe0a1;
  outline-offset: 2px;
  box-shadow: 0 0 16px 4px #ffe0a180;
  animation: guide-glow 1.6s ease-in-out infinite;
}

@keyframes guide-glow {
  50% { box-shadow: 0 0 22px 8px #ffe0a1b0; }
}

.still .guide-ring {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  .guide-ring { animation: none; }
}

.guide-bubble {
  position: absolute;
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  width: max-content;
  max-width: min(300px, calc(100vw - 16px));
  padding: 4px 2px 4px 14px;
  border-radius: 12px;
  background: linear-gradient(#fff5dc, #f3dfb4);
  color: #3a2510;
  box-shadow: 0 6px 20px #000a;
  pointer-events: auto;
}

.guide-bubble.dock {
  left: 50%;
  transform: translateX(-50%);
}

.guide-bubble p {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.4;
}

.guide-x {
  width: 40px;
  height: 40px;
  font-size: 22px;
  line-height: 1;
  color: #7d5a30;
}

.guide-links {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 12px 8px 0;
}

.guide-links button {
  min-height: 34px;
  font-size: 14px;
  color: #6b4517;
  text-decoration: underline;
}

.guide-links .go {
  padding: 0 14px;
  border-radius: 6px;
  background: #3a2510;
  color: #fff0cd;
  text-decoration: none;
}

.guide-tip {
  position: absolute;
  width: 14px;
  height: 14px;
  transform: translateX(-50%) rotate(45deg);
}

.above .guide-tip {
  bottom: -6px;
  background: #f3dfb4;
}

.below .guide-tip {
  top: -6px;
  background: #fff5dc;
}

.inside .guide-tip {
  display: none;
}
</style>
