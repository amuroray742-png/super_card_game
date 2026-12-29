<script setup lang="ts">
import { computed } from 'vue'
import { PARTNER_BY_HERO } from '../../core/config/partners.ts'
import { getHero } from '../../core/config/heroes/index.ts'
import { TRIO_BY_HERO, TRIO_RULE } from '../../core/config/trios.ts'
import { useGameStore } from '../stores/game'
import { trioProgress } from '../utils/team-view.ts'

const props = defineProps<{ heroId: string }>()
const store = useGameStore()
const pair = computed(() => PARTNER_BY_HERO.get(props.heroId))
const partner = computed(() => {
  const id = pair.value?.members.find((id) => id !== props.heroId)
  return id ? getHero(id) : null
})
const trio = computed(() => {
  const def = TRIO_BY_HERO.get(props.heroId)
  if (!def) return
  const mates = trioProgress(store.save, def).members.filter((m) => m.id !== props.heroId)
  return { def, mates, owned: mates.filter((m) => m.state !== 'missing').length }
})
</script>
<template>
  <details v-if="pair && partner" class="tiny partner-detail">
    <summary>
      {{ pair.name }} · {{ partner.name }}（{{ store.save.heroes[partner.id] ? '已持有' : '未持有' }}）
    </summary>
    <p>{{ pair.origin }} · {{ pair.effects[0].desc }} 双方存活时每回合至多一次。</p>
  </details>
  <details v-if="trio" class="tiny partner-detail" data-testid="hero-trio">
    <summary>
      合击「{{ trio.def.name }}」 · {{ trio.mates.map((m) => m.name).join('、') }}（已持有 {{ trio.owned }} / {{ trio.mates.length }}）
    </summary>
    <p>{{ trio.def.desc }}{{ TRIO_RULE }}</p>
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
