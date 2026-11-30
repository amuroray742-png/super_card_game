<script setup lang="ts">
/**
 * 遗物「一键清理」抽屉（背包页 · 遗物分类 · v17）。
 *
 * ## 三段式：条件 → 预览 → 二次确认
 *
 * 旧版那个「一键清理 1 级」是**一点即执行**（条件写死、没有预览、没有确认），
 * 误触即损失。v17 把它拆成三步：
 *
 *   ① 选条件（稀有度上限 / 套装多选 / 等级上限档位）—— **草稿**语义；
 *   ② 点「预览清理结果」→ 服务端算出会清哪些（件数 / 银两 / 构成 / 样本清单）；
 *   ③ 点「清理 N 件」→ **二次确认框** → 才真的执行。
 *
 * ⚠ **稀有度是「≤ 阈值」**（`≤R` 命中 R + N），与「等级上限」同构 ——
 *   玩家要表达「R 和 N」不必手动勾两档，「清垃圾」是一句话说得清的条件。
 *
 * ⚠ **改任一条件 ⇒ 预览立即作废**（「清理 N 件」回到禁用）——
 *   结构上杜绝「预览的是 A 条件、执行的是 B 条件」。
 *
 * ## 口径只有一份
 *
 * - **预览**走服务端的 `GET /api/relics/cleanup-preview`，
 *   服务端与动作 `relic.decomposeByFilter` **共用 core 的 `selectCleanupCandidates`**
 *   ⇒ 预览 = 执行（铁律 #2 / #4）。
 * - **稀有度档位**取 core 的 `RARITY_ORDER`（倒序 = 展示序）；
 *   **套装名**取 `RELIC_SETS`；**图标**取 `relicIconPath(defId)`——
 *   表现层不自己拼美术路径、不就地写中文名（铁律 #8）。
 * - **等级上限档位**取 core 的 `CLEANUP_LEVEL_OPTIONS`（数值只有这一份）。
 *
 * ## 保护规则
 *
 * **锁定件与已装备件永不清理**（core 的结构保证，不是这里的默认）。
 * 预览里单列「跳过 N 件」，玩家才知道数字为什么和仓库总数对不上。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useGameStore } from '../stores/game'
import { RELIC_SETS } from '../../core/systems/relic.ts'
import { RELIC } from '../../core/config/economy.ts'
import { relicIconPath } from '../../core/config/art.ts'
import {
  CLEANUP_LEVEL_OPTIONS,
  CLEANUP_RARITY_OPTIONS,
  type RelicCleanupFilter,
  type RelicCleanupPreview,
} from '../../core/systems/relic-cleanup.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { formatNumber } from '../utils/format'
import { type Rarity } from '../../core/model/types.ts'

const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()

/**
 * 稀有度上限档位（**`≤` 语义**，与「等级上限」完全同构）。
 *
 * ⚠ 档位取 core 的 `CLEANUP_RARITY_OPTIONS`（唯一一份）；
 *   `≤SSR` 等价于「不限」⇒ 界面上写成「不限」、内部用 `null` 表示
 *   （core 的口径：`null` = 不限）。
 */
const RARITY_OPTIONS: { key: string; value: Rarity | null; label: string }[] =
  CLEANUP_RARITY_OPTIONS.map((r) => ({
    key: r === 'SSR' ? 'all' : r,
    value: r === 'SSR' ? null : r,
    label: r === 'SSR' ? '不限' : `≤${r}`,
  }))

/**
 * 等级上限档位。
 *
 * ⚠ 数值取 core 的 `CLEANUP_LEVEL_OPTIONS`（`RELIC.MAX_LEVEL` = 不限）；
 *   这里的 `≤` 文案只是展示。
 */
const LEVELS = CLEANUP_LEVEL_OPTIONS.map((value) => ({
  value,
  label: value >= RELIC.MAX_LEVEL ? '不限' : `≤${value}`,
}))

/** 套装列表（名称取 core 的 `RELIC_SETS`） */
const SETS = [...RELIC_SETS.values()]

/** 筛选条件（**草稿**：改动会让预览作废） */
const maxRarity = ref<Rarity | null>(null)
const setIds = ref<string[]>([])
const maxLevel = ref<number>(RELIC.MIN_LEVEL)

/** 当前筛选条件（送服务端 / 送动作的那一份） */
const filter = computed<RelicCleanupFilter>(() => ({
  maxRarity: maxRarity.value,
  setIds: setIds.value,
  maxLevel: maxLevel.value,
}))

/** 预览结果（`null` = 还没预览 / 预览已作废） */
const preview = ref<RelicCleanupPreview | null>(null)
/** 预览请求中 */
const previewing = ref(false)
/** 二次确认框是否打开 */
const confirmOpen = ref(false)
/** 清理执行中 */
const cleaning = ref(false)

// ─────────────────────────── 筛选操作 ───────────────────────────

/**
 * 改条件 ⇒ **预览作废**。
 *
 * ⚠ 这是本抽屉最重要的一条：不这么做，玩家可能看着 A 条件的预览、
 *   却用 B 条件执行（界面上「清理 N 件」的数字还是 A 的）。
 */
function invalidate() {
  preview.value = null
  confirmOpen.value = false
}

function toggleSet(setId: string) {
  const next = setIds.value.includes(setId)
    ? setIds.value.filter((s) => s !== setId)
    : [...setIds.value, setId]
  setIds.value = next
  invalidate()
}

/** 稀有度上限（`≤` 语义；`null` = 不限） */
function setMaxRarity(value: Rarity | null) {
  maxRarity.value = value
  invalidate()
}

/** 「全部套装」= 空数组 = 不限（core 的筛选口径：空 = 不限） */
function selectAllSets() {
  setIds.value = []
  invalidate()
}

function setMaxLevel(value: number) {
  maxLevel.value = value
  invalidate()
}

// ─────────────────────────── 预览 ───────────────────────────

async function runPreview() {
  previewing.value = true
  try {
    const res = await store.previewRelicCleanup(filter.value)
    if (res) preview.value = res
  } finally {
    previewing.value = false
  }
}

// ─────────────────────────── 清理 ───────────────────────────

async function runCleanup() {
  if (cleaning.value || !preview.value) return
  cleaning.value = true
  try {
    const res = await store.decomposeByFilter({
      // ⚠ `rarity` 是**稀有度上限**（`≤` 语义）；`null` = 不限（不传）
      rarity: maxRarity.value ?? undefined,
      setIds: setIds.value,
      maxLevel: maxLevel.value,
    })
    if (!res) return
    confirmOpen.value = false
    store.notify(`已清理 ${res.decomposed} 件，返还银两 ${formatNumber(res.silver)}`, 'ok')
    emit('close')
  } finally {
    cleaning.value = false
  }
}

// ─────────────────────────── 展示辅助 ───────────────────────────

/** 稀有度构成（只显示有货的） */
const rarityBreakdown = computed(() =>
  (['SSR', 'SR', 'R', 'N'] as Rarity[])
    .map((r) => ({ rarity: r, count: preview.value?.byRarity[r] ?? 0 }))
    .filter((x) => x.count > 0),
)

/** 套装构成（按件数降序，最多 4 条） */
const setBreakdown = computed(() => {
  const entries = Object.entries(preview.value?.bySet ?? {})
    .map(([setId, count]) => ({ setId, count, name: RELIC_SETS.get(setId)?.name ?? setId }))
    .sort((a, b) => b.count - a.count)
  return { top: entries.slice(0, 4), restCount: entries.length - 4 }
})

/** 样本清单里的套装名 */
function setNameOf(setId: string): string {
  return RELIC_SETS.get(setId)?.name ?? '—'
}

/** 打开期间锁住内容区滚动 */
onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="relic-cleanup-sheet">
      <div class="panel-title">
        <span>清理遗物</span>
        <button class="btn btn-sm btn-ghost" data-testid="relic-cleanup-close" @click="emit('close')">
          关闭
        </button>
      </div>

      <div class="sheet-body">
        <!-- ① 筛选区（草稿：改动 ⇒ 预览作废） -->
        <div class="filter-seg">
          <div class="tiny muted">稀有度（不高于）</div>
          <div class="filter-chips">
            <button
              v-for="opt in RARITY_OPTIONS"
              :key="opt.key"
              class="chip-sm"
              :class="{ on: maxRarity === opt.value }"
              :data-testid="`relic-cleanup-rarity-${opt.key}`"
              @click="setMaxRarity(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div class="filter-seg">
          <div class="row-between">
            <div class="tiny muted">套装（可多选）</div>
            <button class="chip-sm" data-testid="relic-cleanup-set-all" @click="selectAllSets">
              全部套装
            </button>
          </div>
          <div class="filter-chips">
            <button
              v-for="set in SETS"
              :key="set.id"
              class="chip-sm"
              :class="{ on: setIds.includes(set.id) }"
              :data-testid="`relic-cleanup-set-${set.id}`"
              @click="toggleSet(set.id)"
            >
              {{ set.name }}
            </button>
          </div>
        </div>

        <div class="filter-seg">
          <div class="tiny muted">等级上限</div>
          <div class="filter-chips">
            <button
              v-for="l in LEVELS"
              :key="l.value"
              class="chip-sm"
              :class="{ on: maxLevel === l.value }"
              :data-testid="`relic-cleanup-level-${l.value}`"
              @click="setMaxLevel(l.value)"
            >
              {{ l.label }}
            </button>
          </div>
        </div>

        <!-- ② 预览 -->
        <button
          class="btn btn-sm btn-primary btn-block"
          style="margin-top: 8px"
          data-testid="relic-cleanup-preview"
          :disabled="previewing"
          @click="runPreview"
        >
          {{ previewing ? '计算中…' : '预览清理结果' }}
        </button>

        <div v-if="preview" class="cleanup-preview" data-testid="relic-cleanup-result">
          <div class="cleanup-summary">
            命中 <b data-testid="relic-cleanup-count">{{ preview.total }}</b> 件 ·
            返还银两 <b data-testid="relic-cleanup-silver">{{ formatNumber(preview.silver) }}</b>
          </div>
          <div v-if="rarityBreakdown.length > 0" class="tiny muted" data-testid="relic-cleanup-rarity-breakdown">
            构成：{{ rarityBreakdown.map((x) => `${x.rarity} ${x.count}`).join(' · ') }}
          </div>
          <div v-if="setBreakdown.top.length > 0" class="tiny muted">
            套装：{{ setBreakdown.top.map((x) => `${x.name} ${x.count}`).join(' · ') }}
            <span v-if="setBreakdown.restCount > 0">等 {{ setBreakdown.restCount + setBreakdown.top.length }} 个套装</span>
          </div>
          <div v-if="preview.skipped > 0" class="tiny warn-text" data-testid="relic-cleanup-skipped">
            另有 {{ preview.skipped }} 件命中条件，但已锁定或已装备，不会被清理
          </div>

          <!-- 样本清单：仓库可能有几千件，全列出来会卡（只显示前 N 件） -->
          <div v-if="preview.samples.length > 0" class="cleanup-samples">
            <div class="tiny muted">
              样本（前 {{ preview.samples.length }} 件，按清理顺序）
              <span v-if="preview.total > preview.samples.length">
                ，共 {{ preview.total }} 件
              </span>
            </div>
            <div v-for="s in preview.samples" :key="s.uid" class="cleanup-sample">
              <img
                class="cleanup-sample-icon"
                :src="relicIconPath(s.defId)"
                :alt="setNameOf(s.setId)"
                width="28"
                height="28"
                loading="lazy"
              />
              <span class="cleanup-sample-name">
                {{ RELIC_SETS.get(s.setId)?.name ?? '—' }}
              </span>
              <span class="tag" :class="`tag-${s.rarity.toLowerCase()}`">{{ s.rarity }}</span>
              <span class="tiny muted cleanup-sample-level">+{{ s.level }}</span>
            </div>
          </div>
        </div>
        <div v-else class="tiny muted cleanup-hint">
          先选条件，再点「预览清理结果」——看清会清哪些，再决定要不要清。
        </div>
      </div>

      <!-- 底栏：主操作固定在这里（不会被内容顶出可视区） -->
      <div class="sheet-foot">
        <button
          class="btn btn-sm btn-danger"
          style="flex: 1"
          data-testid="relic-cleanup-run"
          :disabled="!preview || preview.total === 0 || cleaning"
          @click="confirmOpen = true"
        >
          {{ preview ? `清理 ${preview.total} 件` : '清理' }}
        </button>
        <button class="btn btn-sm btn-primary" @click="emit('close')">取消</button>
      </div>
    </div>
  </div>

  <!-- ③ 二次确认（在抽屉之上：z-index 高于 `.sheet-mask`） -->
  <div v-if="confirmOpen" class="cleanup-confirm-mask" @click.self="confirmOpen = false">
    <div class="dialog" data-testid="relic-cleanup-confirm">
      <div class="panel-title">
        <span>确认清理</span>
      </div>
      <div class="tiny" style="margin: 8px 0">
        将清理 <b data-testid="relic-cleanup-confirm-count">{{ preview?.total ?? 0 }}</b> 件遗物，
        返还银两 <b>{{ formatNumber(preview?.silver ?? 0) }}</b>。
      </div>
      <div v-if="rarityBreakdown.length > 0" class="tiny muted">
        构成：{{ rarityBreakdown.map((x) => `${x.rarity} ${x.count}`).join(' · ') }}
      </div>
      <div class="tiny muted" style="margin-top: 6px">
        已锁定与已装备的遗物不会被清理。
      </div>
      <div class="row" style="gap: 8px; margin-top: 12px">
        <button
          class="btn btn-sm"
          style="flex: 1"
          data-testid="relic-cleanup-confirm-cancel"
          @click="confirmOpen = false"
        >
          取消
        </button>
        <button
          class="btn btn-sm btn-danger"
          style="flex: 1"
          data-testid="relic-cleanup-confirm-run"
          :disabled="cleaning"
          @click="runCleanup"
        >
          确认清理
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.filter-seg {
  padding: 6px 0;
}

.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
}

.cleanup-preview {
  margin-top: 10px;
  padding: 8px 0;
  border-top: 1px solid var(--c-line);
  border-bottom: 1px solid var(--c-line);
}

.cleanup-summary {
  font-size: 13px;
  margin-bottom: 4px;
}

.cleanup-hint {
  padding: 10px 0;
}

.cleanup-samples {
  margin-top: 8px;
}

.cleanup-sample {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
  font-size: 12px;
}

.cleanup-sample-icon {
  width: 28px;
  height: 28px;
  border-radius: 5px;
  object-fit: cover;
  flex: none;
  background: #0d0d14;
}

.cleanup-sample-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cleanup-sample-level {
  flex: 0 0 auto;
}

/* 警告色（各组件各自一份 scoped 定义；与 `.warn-text` 同口径） */
.warn-text {
  color: #e0a06a;
}
</style>
