<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BattleResult } from '../../core/model/types.ts'
import type { DuelField } from '../../core/config/art.ts'
import { useGameStore } from '../stores/game'
import BattleCanvas from './BattleCanvas.vue'

const props = defineProps<{
  field: DuelField
  rounds: { index: number; result: BattleResult }[]
}>()
const emit = defineEmits<{ (e: 'done'): void }>()
const store = useGameStore()
const current = ref(0)
const round = computed(() => props.rounds[current.value])
function next() {
  if (current.value + 1 < props.rounds.length) current.value++
  else emit('done')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="round" class="duel-screen" role="dialog" aria-modal="true" aria-label="对战回放">
      <div class="duel-player">
        <button class="btn btn-sm" @click="emit('done')">收起回放</button>
        <BattleCanvas
          :key="round.index"
          in-challenge
          :stage-id="field"
          :battle="round.result"
          :squad-number="field === 'ladder' ? round.index + 1 : undefined"
          :sfx="store.save.settings.sfx"
          :music="store.save.settings.music"
          :closeup="store.save.settings.closeup"
          :speed="store.battleSpeed"
          @speed-change="store.updateSettings({ speed: $event })"
          @finished="next"
          @close="emit('done')"
        />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.duel-screen {
  position: fixed;
  inset: 0;
  z-index: 185;
  overflow-y: auto;
  background: #100f13;
}
.duel-player {
  max-width: 540px;
  margin: auto;
  padding: 12px;
}
.duel-player:has(.gate-stage) > button {
  display: none;
}
</style>
