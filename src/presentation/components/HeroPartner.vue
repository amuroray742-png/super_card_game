<script setup lang="ts">
import { computed } from 'vue'
import { PARTNER_BY_HERO } from '../../core/config/partners.ts'
import { getHero } from '../../core/config/heroes/index.ts'
import { useGameStore } from '../stores/game'

const props = defineProps<{ heroId: string }>()
const store = useGameStore()
const pair = computed(() => PARTNER_BY_HERO.get(props.heroId))
const partner = computed(() => {
  const id = pair.value?.members.find((id) => id !== props.heroId)
  return id ? getHero(id) : null
})
</script>
<template>
  <details v-if="pair && partner" class="tiny partner-detail">
    <summary>
      {{ pair.name }} · {{ partner.name }}（{{ store.save.heroes[partner.id] ? '已持有' : '未持有' }}）
    </summary>
    <p>{{ pair.origin }} · {{ pair.effects[0].desc }} 双方存活时每回合至多一次。</p>
  </details>
</template>
<style scoped>
.partner-detail {
  margin: 6px 0;
  color: var(--c-gold-2);
}
.partner-detail summary {
  cursor: pointer;
}
.partner-detail p {
  color: var(--c-text-dim);
}
</style>
