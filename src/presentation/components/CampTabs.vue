<script setup lang="ts">
/** 「营地」页顶部的聚落 / 队员切换 */
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'

defineProps<{ active: 'camp' | 'temple' }>()
const router = useRouter()
const store = useGameStore()
</script>

<template>
  <div class="camp-switch" role="group" aria-label="营地页面">
    <button :class="{ on: active === 'camp' }" :aria-pressed="active === 'camp'" data-testid="camp-switch-camp" @click="router.replace('/camp')">
      聚落<i v-if="active !== 'camp' && store.campAlert" class="alert-dot" aria-label="有事可做" />
    </button>
    <button :class="{ on: active === 'temple' }" :aria-pressed="active === 'temple'" data-testid="camp-switch-temple" @click="router.replace('/temple')">
      队员
    </button>
  </div>
</template>

<style scoped>
.camp-switch {
  display: inline-flex;
  padding: 2px;
  border: 1px solid #94754c;
  border-radius: 6px;
  background: #101b24df;
}
.camp-switch button {
  position: relative;
  height: 32px;
  min-height: 32px;
  padding: 0 11px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: #d9c9a6;
  font: 700 15px var(--display-font);
  white-space: nowrap;
}
.camp-switch button.on {
  background: var(--paper);
  color: #33200b;
}
</style>
