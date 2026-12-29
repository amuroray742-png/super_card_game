<script setup lang="ts">
/**
 * 文字战报面板（观战 / 关卡预览）。
 *
 * 把 core 产出的战斗事件流渲染成**可滚动的文字战报**，
 * 方便玩家整体回顾一场战斗（此前只有画布底部一行「当前事件」，读不到全局）。
 *
 * ⚠ 战报文字**一律取 core 的 `entry.text`**，表现层不自己拼装文案
 *   （战斗事实由 core 独家产出，AGENTS.md 铁律 #16）。
 * ⚠ 列表范围是**时间的纯函数**：`visibleCount` 由 `projectState(t).eventIndex` 给出，
 *   与画面同源——倍速 / 跳转 / 重播都不会让列表和画面对不上（铁律 #20）。
 */
import { TARGET_NAMES } from '../../core/config/pve-skills.ts'
import { computed, nextTick, ref, watch } from 'vue'
import type { BattleBeneficiary, BattleLogEntry, BattleUnitRosterEntry } from '../../core/model/types.ts'
import { chargeProgressText } from '../../core/utils/charge.ts'

const props = defineProps<{
  /** core 产出的完整战报 */
  log: BattleLogEntry[]
  /** 已经发生的条目数（= projectState(t).eventIndex） */
  visibleCount: number
  /**
   * 参战名册（core 产出）。
   *
   * ⚠ 受益者明细里给的是**单位 id**（敌方带 `#序号`），
   *   名字必须从名册里查——表现层不得自行拼 id 或取名字（铁律 #8 / #16）。
   */
  roster?: BattleUnitRosterEntry[]
}>()

/** 已折叠（收起后只留标题条） */
const collapsed = ref(false)
/** 是否贴着底部：玩家手动往上翻时停掉自动跟底，免得被强行拽回去 */
const atBottom = ref(true)
/** 列表 DOM */
const listEl = ref<HTMLElement | null>(null)

/** 已发生的条目 */
const visibleEntries = computed(() => props.log.slice(0, props.visibleCount))

/**
 * 单位 id → 名字（**只从 core 的名册查**）。
 *
 * ⚠ 敌方 id 带 `#序号`，自行剥后缀会取不到人（铁律 #16）。
 */
const nameById = computed(() => {
  const map = new Map<string, string>()
  for (const u of props.roster ?? []) map.set(u.id, u.name)
  return map
})

/**
 * **展开的施法条目下标**。
 *
 * ⚠ 展开状态只是「看哪一条的明细」，**不参与战斗事实**，
 *   也不影响列表条数（可见条数仍由 `projectState(t).eventIndex` 给出）。
 */
const expanded = ref<Set<number>>(new Set())

function toggleExpand(index: number): void {
  const next = new Set(expanded.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  expanded.value = next
}

/**
 * 受益者明细的一行文案。
 *
 * ⚠ 口径是 core 给的「标称量 → 实际量」：`baseAmount` 未乘相生、
 *   `amount` 已乘相生（并可能被满血截断）——两者的差额就是相生与截断的结果。
 */
function beneficiaryText(b: BattleBeneficiary): string {
  const name = nameById.value.get(b.id) ?? b.id
  const amount =
    b.unit === 'percent'
      ? `${Math.round(b.baseAmount * 100)}% → ${Math.round(b.amount * 100)}%`
      : `${Math.round(b.baseAmount)} → ${Math.round(b.amount)}`
  const factor = b.generateFactor && b.generateFactor > 1 ? ` · 相生 ×${b.generateFactor}` : ''
  return `${name}　${amount}${factor}`
}

/** 作用范围的中文名（预告条目用）。 */


/** 自动跟底时忽略 scroll 事件（程序化滚动也会派发 scroll） */
let autoScrolling = false

function scrollToLatest(): void {
  autoScrolling = true
  void nextTick(() => {
    const el = listEl.value
    if (el) el.scrollTop = el.scrollHeight
    atBottom.value = true
    // scroll 事件是异步派发的，下一帧再解除标记
    requestAnimationFrame(() => {
      autoScrolling = false
    })
  })
}

function onScroll(): void {
  if (autoScrolling) return
  const el = listEl.value
  if (!el) return
  // 距底部 24px 以内视为「贴着底部」
  atBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight <= 24
}

// 新条目到达 → 跟到底部
watch(
  () => props.visibleCount,
  () => {
    if (atBottom.value) scrollToLatest()
  },
)

// 战报换了（新一场战斗）→ 回到顶部并重新跟底
watch(
  () => props.log,
  () => {
    atBottom.value = true
    scrollToLatest()
  },
)
</script>

<template>
  <div class="log-panel" data-testid="battle-log">
    <div class="log-head">
      <button class="log-title" @click="collapsed = !collapsed">
        <span class="caret">{{ collapsed ? '▸' : '▾' }}</span>
        战报
        <span class="tiny muted">{{ visibleCount }} / {{ log.length }}</span>
      </button>
      <button
        v-if="!collapsed && !atBottom"
        class="btn btn-sm btn-ghost"
        data-testid="log-latest"
        @click="scrollToLatest"
      >
        ↓ 最新
      </button>
    </div>

    <!-- v-show 而非 v-if：折叠时保留 DOM，滚动位置不丢 -->
    <div v-show="!collapsed" ref="listEl" class="log-list" data-testid="battle-log-list" @scroll="onScroll">
      <template v-for="(e, i) in visibleEntries" :key="i">
        <!-- 回合分隔 -->
        <div v-if="e.kind === 'round'" class="log-round">第 {{ e.round }} 回合</div>
        <div v-else class="log-line" :data-action="e.actionId" :class="[`k-${e.kind}`, { linked: e.bond || e.chain, blast: e.detonate, trio: e.trio, eased: e.bossCue === 'eased' }]">
          <!--
            施法条目可展开：展开后看到「这次施法给了谁、给了多少」。
            ⚠ 明细来自 core 的 `beneficiaries`，表现层不自己算（铁律 #16）。
          -->
          <button
            v-if="e.beneficiaries && e.beneficiaries.length > 0"
            class="log-text log-expandable"
            :data-testid="`log-skill-${i}`"
            @click="toggleExpand(i)"
          >
            <span class="caret">{{ expanded.has(i) ? '▾' : '▸' }}</span>
            <span class="log-text-body">{{ e.text }}</span>
          </button>
          <span v-else class="log-text">{{ e.text }}</span>

          <!--
            蓄力进度角标（「蓄力 2/3」）。
            ⚠ 数值与文案都取 core（`entry.charge` + `chargeProgressText`）——
              表现层不自己算蓄力、不自己拼字符串（铁律 #4 / #16）。
            ⚠ 释放终结技的那一条**不显示**：此时蓄力已清零（cur = 0），
              显示「蓄力 0/3」会让玩家误以为「终结技放不出来」。
              用 core 给的 `spent` 标记判断，**不**用 `cur === 0` 反推。
          -->
          <span
            v-if="e.kind === 'skill' && e.charge && !e.charge.spent"
            class="log-charge"
            data-testid="log-charge"
          >{{ chargeProgressText(e.charge.cur, e.charge.max) }}</span>

          <!-- 预告：作用范围 + 执行时点（玩家据此判断要不要打断） -->
          <span v-if="e.telegraph" class="tiny muted log-extra">
            范围 {{ TARGET_NAMES[e.telegraph.scope] }} · 第 {{ e.telegraph.executeAtRound }} 回合发动
          </span>

          <!-- 受益者明细：标称量 → 实际量（相生 / 满血截断的差额就在这行里） -->
          <span
            v-if="expanded.has(i) && e.beneficiaries"
            class="log-benefits"
            :data-testid="`log-benefits-${i}`"
          >
            <span v-for="b in e.beneficiaries" :key="b.id" class="log-benefit">
              {{ beneficiaryText(b) }}
            </span>
          </span>
        </div>
      </template>
      <div v-if="visibleCount === 0" class="log-empty tiny muted">战斗尚未开始…</div>
    </div>
  </div>
</template>

<style scoped>
.log-line.linked { border-left: 2px solid var(--c-gold-2); padding-left: 6px; color: var(--c-gold-2); }
.log-line.blast { border-left: 2px solid #ff6f91; padding-left: 6px; color: #ffb7c6; }
.log-line.trio { border-left: 2px solid #ffe9a6; padding-left: 6px; color: #fff1c4; font-weight: 700; }
.log-line.eased { border-left: 2px solid #62eaff; padding-left: 6px; color: #b9f3ff; }
.log-panel {
  border-top: 1px solid var(--c-line);
  background: var(--c-bg-2);
}

.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
}

.log-title {
  display: flex;
  align-items: center;
  gap: 6px;
  background: none;
  border: none;
  padding: 0;
  font-size: 12px;
  color: var(--c-gold-2);
  letter-spacing: 0.08em;
  cursor: pointer;
}

.caret {
  font-size: 10px;
  color: var(--c-text-dim);
}

/* 滚动区：固定高度 + 内部滚动，不把页面撑长 */
.log-list {
  max-height: 168px;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 0 10px 8px;
  font-size: 12px;
  line-height: 1.7;
}

/* 回合分隔 */
.log-round {
  margin: 6px 0 3px;
  text-align: center;
  font-size: 11px;
  color: var(--c-text-mute);
  letter-spacing: 0.14em;
  border-top: 1px solid var(--c-line);
  padding-top: 5px;
}

/* 普通条目：左侧色条 */
.log-line {
  padding: 1px 0 1px 8px;
  border-left: 2px solid var(--c-line-2);
  color: var(--c-text-dim);
  overflow-wrap: anywhere;
}

.k-damage {
  border-left-color: var(--c-red);
  color: #e6b6ac;
}

.k-dot {
  border-left-color: #8a4436;
  color: #c99a8f;
}

.k-heal {
  border-left-color: var(--c-green);
  color: #b6dcc6;
}

.k-shield {
  border-left-color: var(--c-blue);
  color: #b2d0dd;
}

.k-buff {
  border-left-color: #4d7a5c;
}

.k-debuff {
  border-left-color: #46607a;
}

.k-control {
  border-left-color: #6b5a8a;
}

.k-skill {
  border-left-color: var(--c-gold);
  color: var(--c-gold-2);
}

.k-summon {
  border-left-color: var(--c-gold);
  color: var(--c-gold-2);
}

.k-death {
  border-left-color: var(--c-red);
  color: var(--c-red);
  font-weight: 700;
}

.k-end {
  border-left-color: var(--c-gold);
  color: var(--c-gold-2);
  font-weight: 700;
}

/* 新增的战斗事件种类（战斗重设计 §6） */
.k-telegraph {
  border-left-color: #b8863b;
  color: #e3c68d;
}

.k-interrupt {
  border-left-color: #8f6bb0;
  color: #cbb2e0;
}

.k-tactic {
  border-left-color: #5d6b7a;
  color: #a8b6c4;
}

.k-followup {
  border-left-color: var(--c-gold);
  color: var(--c-gold-2);
}

.k-guard {
  border-left-color: #3d7a8c;
  color: #a9d0da;
}

/* 正文 */
.log-text {
  display: block;
}

/*
 * 蓄力角标（「蓄力 2/3」）。
 *
 * ⚠ 文案取 core 的 `chargeProgressText`（单一数据源）——
 *   表现层不自己拼「蓄力 x/y」。
 */
.log-charge {
  display: inline-block;
  margin-left: 6px;
  padding: 0 5px;
  border: 1px solid rgba(200, 169, 81, 0.45);
  border-radius: 3px;
  font-size: 10px;
  line-height: 1.6;
  color: #e3c68d;
  vertical-align: 1px;
}

/* 可展开的施法行 */
.log-expandable {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  width: 100%;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.log-text-body {
  flex: 1 1 auto;
  min-width: 0;
}

/* 预告补充行 */
.log-extra {
  display: block;
  padding-left: 12px;
}

/* 受益者明细 */
.log-benefits {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 3px 0 2px 12px;
  border-left: 1px dashed var(--c-line-2);
  margin-top: 2px;
}

.log-benefit {
  font-size: 11px;
  color: var(--c-text-mute);
  overflow-wrap: anywhere;
}

.log-empty {
  padding: 6px 0 4px;
}
</style>
