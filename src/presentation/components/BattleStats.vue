<script setup lang="ts">
/** 我方每名队员的伤害、承伤和治疗。数字都取 core 的 `reviewBattle` */
import { computed } from 'vue'
import type { BattleReview } from '../../core/systems/battle-review.ts'
import { portraitPath } from '../../core/config/art.ts'
import { formatNumber } from '../utils/format'

const props = defineProps<{ review: BattleReview }>()
const COLUMNS = [
  ['damage', '伤害'],
  ['taken', '承伤'],
  ['healed', '治疗'],
] as const
const max = computed(() =>
  Object.fromEntries(COLUMNS.map(([key]) => [key, Math.max(1, ...props.review.units.map((u) => u[key]))])),
)
</script>

<template>
  <table class="stats" data-testid="battle-stats">
    <thead>
      <tr>
        <th scope="col">伤害统计</th>
        <th v-for="[key, label] in COLUMNS" :key="key" scope="col">{{ label }}</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="u in review.units" :key="u.id" :data-unit="u.id" :class="{ fallen: !u.alive }">
        <th scope="row">
          <div class="who">
            <img :src="portraitPath(u.defId)" width="26" height="26" alt="" />
            <span>{{ u.name }}</span>
            <small v-if="!u.alive">倒下</small>
          </div>
        </th>
        <td v-for="[key] in COLUMNS" :key="key" :class="key">
          {{ u[key] ? formatNumber(u[key]) : '—' }}
          <i :style="{ width: (u[key] / max[key]) * 100 + '%' }"></i>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.stats {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 12px;
}
thead th {
  padding: 0 4px 2px;
  color: var(--c-text-mute);
  font-weight: 400;
  text-align: right;
}
th:first-child {
  width: 40%;
  padding-left: 0;
  text-align: left;
}
tbody tr {
  border-top: 1px solid #ffffff12;
}
tbody th {
  padding: 2px 0;
  font-weight: 600;
}
.who {
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.who span {
  overflow: hidden;
  text-overflow: ellipsis;
}
img {
  flex: none;
  border-radius: 4px;
  object-fit: cover;
  object-position: 50% 12%;
}
small {
  flex: none;
  color: #ff9d8a;
  font-size: 11px;
}
td {
  position: relative;
  padding: 0 4px 3px;
  text-align: right;
}
td i {
  position: absolute;
  right: 4px;
  bottom: 3px;
  height: 2px;
  max-width: calc(100% - 8px);
  border-radius: 1px;
  background: var(--c-gold);
}
.taken i {
  background: #e08168;
}
.healed i {
  background: var(--c-green);
}
.fallen img {
  filter: grayscale(1) brightness(0.7);
}
</style>
