<script setup lang="ts">
/**
 * 阵位页的**出手顺序抽屉**（战斗重设计 §6「编队与预设」入口）。
 *
 * ## 为什么收进抽屉
 *
 * 阵位页是**决策型**页面（铁律 #68：整页不许有纵向滚动）⇒ 新增内容一律进抽屉，
 * 不在页面上再堆一块。
 *
 * ## 口径
 *
 * ⚠ 顺序取 core 的 `previewTeamOrder`（与 `runBattle` **共用** `computeTurnOrder`）
 *   ⇒ 预览与实战是同一套排序规则（铁律 #4）。
 * ⚠ 相生链取 core 的 `previewSupportLinks`（与战斗里**同一个** `supportFactor`）
 *   ⇒ 界面写的「15% → 18%」就是战斗里真正生效的数（铁律 #4）。
 * ⚠ 表现层**不自己算**速度、不自己拼相生文案。
 */
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useGameStore } from '../stores/game'
import { previewSupportLinks, previewTeamOrder } from '../../core/systems/formation-preview.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'

const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()

/** 预计首回合顺序 */
const order = computed(() => previewTeamOrder(store.save))

/** 相生支援链（只列真正相生的） */
const links = computed(() => previewSupportLinks(store.save))

/** 百分比口径的效果量显示（加攻是百分比，治疗是点数） */
function amountText(base: number, amount: number, unit: 'point' | 'percent'): string {
  if (unit === 'percent') {
    return `${Math.round(base * 100)}% → ${Math.round(amount * 100)}%`
  }
  return `${base} → ${amount}`
}

onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="team-order-sheet">
      <div class="panel-title">
        <span>出手顺序 · 预计首回合</span>
        <button class="btn btn-sm btn-ghost" data-testid="team-order-close" @click="emit('close')">
          关闭
        </button>
      </div>

      <div class="sheet-body">
        <!-- 顺序 -->
        <div class="tiny muted" style="margin-bottom: 6px">
          按有效速度降序；速度接近时换一件速度遗物就能改变顺序。
        </div>
        <div v-if="order.length === 0" class="empty">尚未编队</div>
        <div
          v-for="(entry, i) in order"
          :key="entry.id"
          class="order-line"
          :data-testid="`team-order-item-${entry.id}`"
        >
          <span class="order-index">{{ i + 1 }}</span>
          <b class="order-name">{{ entry.name }}</b>
          <span class="tag">{{ entry.row === 'front' ? '前排' : '后排' }}</span>
          <span class="tiny muted order-spd">速度 {{ entry.spd }}</span>
        </div>

        <!-- 相生支援链 -->
        <div class="tiny muted" style="margin: 14px 0 6px">
          相生支援 · 施术者与受益者五行相生时，支援效果量 ×1.2。
        </div>
        <div v-if="links.length === 0" class="empty tiny">当前编队没有相生支援链</div>
        <div
          v-for="(link, i) in links"
          :key="`${link.sourceId}-${link.targetId}-${link.skillName}-${i}`"
          class="link-line"
          :data-testid="`team-support-link-${link.sourceId}-${link.targetId}`"
        >
          <div class="row-between">
            <b>
              {{ link.sourceName }}
              <span class="muted">（{{ link.sourceElement }}）</span>
              →
              {{ link.targetName }}
              <span class="muted">（{{ link.targetElement }}）</span>
            </b>
            <span class="tag tag-sr">×{{ link.factor }}</span>
          </div>
          <div class="tiny muted" style="margin-top: 3px">
            {{ link.skillName }} · {{ amountText(link.baseAmount, link.amount, link.unit) }}
          </div>
        </div>
      </div>

      <div class="sheet-foot">
        <button class="btn btn-sm btn-primary" style="flex: 1" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.order-line {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 0;
  border-bottom: 1px solid var(--c-line);
}

.order-line:last-child {
  border-bottom: none;
}

.order-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 10px;
  background: var(--c-bg-3);
  color: var(--c-text-dim);
  font-size: 11px;
  flex: 0 0 auto;
}

.order-name {
  flex: 1 1 auto;
  min-width: 0;
}

.order-spd {
  flex: 0 0 auto;
}

.link-line {
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
}

.link-line:last-child {
  border-bottom: none;
}
</style>
