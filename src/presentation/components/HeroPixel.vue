<script setup lang="ts">
import { computed } from 'vue'
import { gateSprite, gateVictoryFrame, gateVictoryPath } from '../../core/config/art.ts'
const props = defineProps<{ heroId: string; pose?: 0 | 1 | 2 }>()
const sprite = computed(() => gateSprite({ side: 'ally', defId: props.heroId })?.splash)
const frame = computed(() => gateVictoryFrame(props.pose ?? 2))
</script>
<template>
  <svg
    v-if="sprite"
    class="hero-pixel"
    aria-hidden="true"
    preserveAspectRatio="xMidYMax meet"
    :viewBox="[frame.x, frame.y, frame.w, frame.h].join(' ')"
  >
    <image :href="gateVictoryPath(sprite)" />
  </svg>
</template>
<style scoped>
.hero-pixel {
  display: block;
  overflow: hidden;
  image-rendering: pixelated;
  filter: drop-shadow(0 3px 3px #02061088);
}
</style>
