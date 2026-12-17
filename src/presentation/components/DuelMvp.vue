<script setup lang="ts">
import { computed } from 'vue'
import type { BattleResult } from '../../core/model/types.ts'
import { portraitPath } from '../../core/config/art.ts'
import { formatNumber } from '../utils/format'
const props = defineProps<{ battle: BattleResult }>()
const star = computed(() =>
  props.battle.roster.find((u) => u.side === 'ally' && u.id === props.battle.allyMvpId),
)
</script>

<template>
  <div v-if="star" class="laureate" data-testid="duel-mvp" :data-unit="star.id">
    <img :src="portraitPath(star.defId)" width="74" alt="" />
    <div>
      <div class="title"><em>MVP</em> {{ star.name }}</div>
      <div class="tiny">我方伤害第一 · {{ formatNumber(battle.damageById[star.id]) }}</div>
      <div class="tiny muted">治疗 {{ formatNumber(battle.healById[star.id] ?? 0) }}</div>
    </div>
  </div>
</template>

<style scoped>
.laureate {
  display: flex;
  gap: 12px;
  align-items: center;
  margin: 9px 0;
  background: linear-gradient(110deg, #674630, #2d2320 60%, #21191c);
  border-block: 1px solid #856446;
  color: #ffeac3;
  line-height: 1.6;
}
.laureate img {
  display: block;
  height: auto;
  mask-image: linear-gradient(90deg, #000 70%, transparent);
}
.title {
  font-weight: bold;
  font-size: 16px;
}
.title em {
  font:
    italic bold 19px Georgia,
    serif;
  color: #ffcb6e;
  margin-right: 5px;
}
</style>
