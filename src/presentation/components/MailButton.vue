<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMailStore } from '../stores/mail.ts'
import { useAccountStore } from '../stores/account.ts'
import { useGameStore } from '../stores/game.ts'
const mail = useMailStore(),
  account = useAccountStore(),
  game = useGameStore(),
  route = useRoute(),
  router = useRouter()
let timer: ReturnType<typeof setInterval>
function sync() {
  if (document.visibilityState === 'visible') void mail.refresh(route.name === 'mail')
}
function open() {
  if (route.name === 'mail') sync()
  else void router.push('/mail')
}
watch(
  () => [route.name === 'mail', account.offline, game.offline],
  ([full, offline, disconnected], [wasFull, wasOffline, wasDisconnected]) => {
    if (!offline && !disconnected && (full !== wasFull || wasOffline || wasDisconnected)) sync()
  },
)
onMounted(() => {
  sync()
  timer = setInterval(() => {
    if (!mail.loading) sync()
  }, 30000)
  document.addEventListener('visibilitychange', sync)
  window.addEventListener('online', sync)
  window.addEventListener('pageshow', sync)
})
onUnmounted(() => {
  clearInterval(timer)
  mail.reset()
  document.removeEventListener('visibilitychange', sync)
  window.removeEventListener('online', sync)
  window.removeEventListener('pageshow', sync)
})
</script>
<template>
  <button
    class="mail-button"
    aria-label="邮件中心"
    :title="mail.pending ? '有 ' + mail.pending + ' 封邮件可领取' : '邮件中心'"
    @click="open"
  >
    <svg
      viewBox="0 0 24 24"
      width="23"
      height="23"
      fill="none"
      stroke="currentColor"
      stroke-linejoin="round"
      stroke-width="1.45"
      aria-hidden="true"
    >
      <path d="M2.5 5h19v14h-19zM3 5.5l9 8 9-8M3 18.5l7-7m11 7-7-7" />
    </svg>
    <span v-if="mail.pending" class="dot" data-testid="mail-dot" />
  </button>
</template>
<style scoped>
.mail-button {
  position: relative;
  display: grid;
  place-items: center;
  width: 36px;
  flex: 0 0 36px;
  height: 40px;
  color: #f2daa3;
  background: transparent;
  border: 0;
  padding: 0;
}
.mail-button:active {
  transform: scale(0.94);
}
.dot {
  position: absolute;
  top: 6px;
  right: 3px;
  width: 9px;
  height: 9px;
  background: #ea5236;
  border: 1px solid #ffcb92;
  border-radius: 50%;
  box-shadow: 0 0 6px #ed664f99;
}
</style>
