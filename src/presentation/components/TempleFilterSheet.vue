<script setup lang="ts">
/**
 * 卡牌页的筛选与排序抽屉。
 *
 * 改动先存草稿，底栏实时显示会剩多少位，点确认才生效。
 * 过滤和排序规则都在 `utils/temple-filter.ts`。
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
  /** 页面搜索框里的词，用来算结果数 */
  keyword: string
}>()

const emit = defineEmits<{
  (e: 'update', filters: TempleFilters): void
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
