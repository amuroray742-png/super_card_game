<script setup lang="ts">
/** 遗物的筛选与排序。先改草稿，点确定才重新读取仓库。 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { RELIC_SETS } from '../../core/systems/relic.ts'
import { TEMPLE_RARITIES } from '../utils/temple-filter.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import type { Rarity } from '../../core/model/types.ts'

export interface RelicFilters {
  rarity: Rarity | ''
  setId: string
  lowFirst: boolean
}

const props = defineProps<{ filters: RelicFilters }>()
const emit = defineEmits<{ update: [filters: RelicFilters]; close: [] }>()
const draft = ref<RelicFilters>({ ...props.filters })

function apply() {
  emit('update', draft.value)
  emit('close')
}

onMounted(lockBodyScroll)
onBeforeUnmount(unlockBodyScroll)
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" role="dialog" aria-label="遗物筛选" data-testid="relic-filter-sheet">
      <div class="sheet-body">
        <div class="filter-seg">
          <div class="tiny muted">稀有度</div>
          <div class="filter-chips">
            <button class="chip-sm" :class="{ on: !draft.rarity }" @click="draft.rarity = ''">全部</button>
            <button
              v-for="r in TEMPLE_RARITIES"
              :key="r"
              class="chip-sm"
              :class="{ on: draft.rarity === r }"
              :data-testid="`relic-filter-rarity-${r}`"
              @click="draft.rarity = r"
            >
              {{ r }}
            </button>
          </div>
        </div>
        <div class="filter-seg">
          <div class="tiny muted">套装</div>
          <div class="filter-chips">
            <button class="chip-sm" :class="{ on: !draft.setId }" @click="draft.setId = ''">全部</button>
            <button
              v-for="set in RELIC_SETS.values()"
              :key="set.id"
              class="chip-sm"
              :class="{ on: draft.setId === set.id }"
              :data-testid="`relic-filter-set-${set.id}`"
              @click="draft.setId = set.id"
            >
              {{ set.name }}
            </button>
          </div>
        </div>
        <div class="filter-seg">
          <div class="tiny muted">等级</div>
          <div class="filter-chips">
            <button class="chip-sm" :class="{ on: !draft.lowFirst }" @click="draft.lowFirst = false">高到低</button>
            <button
              class="chip-sm"
              :class="{ on: draft.lowFirst }"
              data-testid="relic-filter-low-first"
              @click="draft.lowFirst = true"
            >
              低到高
            </button>
          </div>
        </div>
      </div>
      <div class="sheet-foot">
        <button class="btn btn-ghost" @click="emit('close')">取消</button>
        <button class="btn btn-primary" style="flex: 1" data-testid="relic-filter-apply" @click="apply">确定</button>
      </div>
    </div>
  </div>
</template>
