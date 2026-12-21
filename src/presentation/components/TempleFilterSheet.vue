<script setup lang="ts">
/**
 * 圣殿页的**筛选 / 排序抽屉**（v15）。
 *
 * ## 为什么收进抽屉
 *
 * 旧版把 17 个筛选 chip（定位 6 / 五行 6 / 稀有度 5）分 3 行铺在页面上，
 * 直接把英灵网格挤到首屏之外 ⇒ 页面叫「圣殿」，首屏却看不到英灵。
 * 现在页面上只留一行（搜索框 + 筛选按钮），筛选维度全部收进这个抽屉，
 * 首屏留给英灵网格（AGENTS.md 铁律 #69：列表型页面的主操作必须在首屏）。
 *
 * ## 交互约定
 *
 * - **搜索词即时生效**（页面上的搜索框与这里共用同一个词），
 *   玩家打字时网格实时收敛；
 * - 其余维度是**草稿**：改完点「查看 N 位英灵」才写回 URL（`router.replace`），
 *   底栏的 N 是**草稿下的结果数**，玩家看得见「改了会剩多少」；
 * - 「清除全部」把草稿恢复成默认（不写回，点确认才生效）。
 *
 * ⚠ 口径全在 `presentation/utils/temple-filter.ts`（纯函数，可单测）——
 *   组件只负责摆 chip 与回传条件，**不自己写过滤逻辑**。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  DEFAULT_TEMPLE_FILTERS,
  TEMPLE_ELEMENTS,
  TEMPLE_RARITIES,
  TEMPLE_ROLES,
  filterTempleRows,
  type TempleFilters,
  type TempleRow,
  type TempleSort,
  type TempleStatus,
} from '../utils/temple-filter.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import type { Element, Rarity, Role } from '../../core/model/types.ts'

const props = defineProps<{
  /** 全部英灵行（用于算结果数） */
  rows: TempleRow[]
  /** 当前已生效的条件（进抽屉时的快照） */
  filters: TempleFilters
  /** 实时搜索词（与页面上的搜索框共用） */
  keyword: string
}>()

const emit = defineEmits<{
  (e: 'update', filters: TempleFilters): void
  (e: 'update-keyword', keyword: string): void
  (e: 'close'): void
}>()

/** 草稿（改完点确认才写回） */
const draft = ref<TempleFilters>({ ...props.filters })

const SORTS: { key: TempleSort; label: string }[] = [
  { key: 'rarity', label: '稀有度' },
  { key: 'level', label: '等级' },
  { key: 'power', label: '战力' },
  { key: 'star', label: '星级' },
  { key: 'team', label: '上阵优先' },
]

const STATUSES: { key: TempleStatus; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'onTeam', label: '上阵中' },
  { key: 'offTeam', label: '未上阵' },
]

/** 草稿下的结果数（底栏按钮上写清楚「改了会剩多少」） */
const draftCount = computed(
  () => filterTempleRows(props.rows, { ...draft.value, keyword: props.keyword }).length,
)

/** 草稿是否等于默认（决定「清除全部」要不要禁用） */
const draftIsDefault = computed(() => {
  const d = draft.value
  return (
    d.role === DEFAULT_TEMPLE_FILTERS.role &&
    d.element === DEFAULT_TEMPLE_FILTERS.element &&
    d.rarity === DEFAULT_TEMPLE_FILTERS.rarity &&
    d.status === DEFAULT_TEMPLE_FILTERS.status &&
    d.sort === DEFAULT_TEMPLE_FILTERS.sort
  )
})

function setRole(role: Role | '全部') {
  draft.value = { ...draft.value, role }
}
function setElement(element: Element | '全部') {
  draft.value = { ...draft.value, element }
}
function setRarity(rarity: Rarity | '全部') {
  draft.value = { ...draft.value, rarity }
}
function setStatus(status: TempleStatus) {
  draft.value = { ...draft.value, status }
}
function setSort(sort: TempleSort) {
  draft.value = { ...draft.value, sort }
}

function clearAll() {
  draft.value = { ...DEFAULT_TEMPLE_FILTERS, keyword: props.keyword }
}

function apply() {
  emit('update', { ...draft.value, keyword: props.keyword })
  emit('close')
}

/** 打开期间锁住内容区滚动 */
onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="temple-filter-sheet">
      <div class="panel-title">
        <span>筛选与排序</span>
        <button class="btn btn-sm btn-ghost" data-testid="temple-filter-close" @click="emit('close')">
          关闭
        </button>
      </div>

      <div class="sheet-body">
        <!-- 搜索（与页面上的搜索框共用同一个词，即时生效） -->
        <div class="filter-seg">
          <div class="tiny muted">搜索</div>
          <input
            :value="keyword"
            class="temple-search"
            placeholder="中文名或拼音，如 xiangyu"
            data-testid="temple-filter-search"
            @input="emit('update-keyword', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <!-- 定位 -->
        <div class="filter-seg">
          <div class="tiny muted">定位</div>
          <div class="filter-chips">
            <button
              class="chip-sm"
              :class="{ on: draft.role === '全部' }"
              data-testid="temple-filter-role-all"
              @click="setRole('全部')"
            >
              全部
            </button>
            <button
              v-for="r in TEMPLE_ROLES"
              :key="r"
              class="chip-sm"
              :class="{ on: draft.role === r }"
              :data-testid="`temple-filter-role-${r}`"
              @click="setRole(r)"
            >
              {{ r }}
            </button>
          </div>
        </div>

        <!-- 五行 -->
        <div class="filter-seg">
          <div class="tiny muted">五行</div>
          <div class="filter-chips">
            <button
              class="chip-sm"
              :class="{ on: draft.element === '全部' }"
              data-testid="temple-filter-element-all"
              @click="setElement('全部')"
            >
              全部
            </button>
            <button
              v-for="e in TEMPLE_ELEMENTS"
              :key="e"
              class="chip-sm"
              :class="{ on: draft.element === e }"
              :data-testid="`temple-filter-element-${e}`"
              @click="setElement(e)"
            >
              <span :class="`el-${e}`">{{ e }}</span>
            </button>
          </div>
        </div>

        <!-- 稀有度 -->
        <div class="filter-seg">
          <div class="tiny muted">稀有度</div>
          <div class="filter-chips">
            <button
              class="chip-sm"
              :class="{ on: draft.rarity === '全部' }"
              data-testid="temple-filter-rarity-all"
              @click="setRarity('全部')"
            >
              全部
            </button>
            <button
              v-for="r in TEMPLE_RARITIES"
              :key="r"
              class="chip-sm"
              :class="{ on: draft.rarity === r }"
              :data-testid="`temple-filter-rarity-${r}`"
              @click="setRarity(r)"
            >
              {{ r }}
            </button>
          </div>
        </div>

        <!-- 上阵状态 -->
        <div class="filter-seg">
          <div class="tiny muted">状态</div>
          <div class="filter-chips">
            <button
              v-for="s in STATUSES"
              :key="s.key"
              class="chip-sm"
              :class="{ on: draft.status === s.key }"
              :data-testid="`temple-filter-status-${s.key}`"
              @click="setStatus(s.key)"
            >
              {{ s.label }}
            </button>
          </div>
        </div>

        <!-- 排序 -->
        <div class="filter-seg">
          <div class="tiny muted">排序</div>
          <div class="filter-chips">
            <button
              v-for="s in SORTS"
              :key="s.key"
              class="chip-sm"
              :class="{ on: draft.sort === s.key }"
              :data-testid="`temple-filter-sort-${s.key}`"
              @click="setSort(s.key)"
            >
              {{ s.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- 底栏：主操作固定（不会被内容顶出可视区） -->
      <div class="sheet-foot">
        <button
          class="btn btn-sm btn-ghost"
          data-testid="temple-filter-clear"
          :disabled="draftIsDefault"
          @click="clearAll"
        >
          清除全部
        </button>
        <button class="btn btn-sm btn-primary" style="flex: 1" data-testid="temple-filter-apply" @click="apply">
          查看 {{ draftCount }} 位队员
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.filter-seg {
  padding: 8px 0;
  border-top: 1px solid var(--c-line);
}

.filter-seg:first-child {
  border-top: none;
}

.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
}
@media (max-height: 700px) {
  .filter-seg { padding: 5px 0; }
  .filter-chips { margin-top: 3px; }
}
</style>
