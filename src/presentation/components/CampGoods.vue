<script setup lang="ts">
/** 一组营地物资：图标加数量。给了 have 就标出不够的 */
import { computed } from 'vue'
import { CAMP_GOOD_IDS, type CampGoods } from '../../core/config/camp.ts'
import { resourceIconPath } from '../../core/config/art.ts'
import { RESOURCE_DEFS } from '../../core/config/resources.ts'
import { formatNumber } from '../utils/format'

const props = defineProps<{ goods: CampGoods; have?: CampGoods }>()
const rows = computed(() => CAMP_GOOD_IDS.filter((id) => props.goods[id] !== undefined).map((id) => ({
  id,
  name: RESOURCE_DEFS[id].name,
  n: props.goods[id]!,
  short: props.have !== undefined && (props.have[id] ?? 0) < props.goods[id]!,
})))
</script>

<template>
  <span class="camp-goods">
    <span v-for="row in rows" :key="row.id" :class="{ short: row.short }" :title="row.name" :data-good="row.id">
      <img :src="resourceIconPath(row.id)" :alt="row.name" width="18" height="18" />{{ formatNumber(row.n) }}
    </span>
  </span>
</template>

<style scoped>
.camp-goods {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 3px 9px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.camp-goods > span {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.camp-goods img {
  border-radius: 4px;
}
.short {
  color: #f0a08f;
}
</style>
