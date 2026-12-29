<script setup lang="ts">
/** 影片不发游戏动作。首登结束后交给招募引导，回看结束后留在原页。 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { OPENING_VIDEO } from '../../core/config/art.ts'
import { useGameStore } from '../stores/game'
import { openingSound } from '../utils/battle-sound.ts'
import { OPENING_TITLE, previewShotAt } from '../utils/opening-preview.ts'

const props = defineProps<{ replay?: boolean }>()
const emit = defineEmits<{ finish: []; reveal: [] }>()
const store = useGameStore()
const dialog = ref<HTMLDialogElement>()
const player = ref<HTMLVideoElement>()
const ready = ref(false)
const paused = ref(false)
const silentStart = ref(false)
const revealing = ref(false)
const shot = ref(previewShotAt(0))
let sound: ReturnType<typeof openingSound> | undefined
let timeout: number | undefined
let closed = false

function finish() {
  if (closed) return
  closed = true
  clearTimeout(timeout)
  player.value?.pause()
  emit('finish')
}

// 慢网或解码失败不能困住首登玩家。主动暂停、切到后台时不计等待时间。
function waiting() {
  sound?.stop()
  clearTimeout(timeout)
  if (!closed && !paused.value && !document.hidden) timeout = window.setTimeout(finish, 6000)
}

function playing() {
  if (closed) return
  clearTimeout(timeout)
  ready.value = true
  sound?.start()
}

function update() {
  const video = player.value
  if (!video || closed) return
  shot.value = previewShotAt(video.currentTime)
  if (!revealing.value && video.duration - video.currentTime <= 0.8) {
    revealing.value = true
    if (!props.replay) emit('reveal')
  }
}

async function sync(): Promise<void> {
  const video = player.value
  if (!video || closed) return
  if (paused.value || document.hidden) {
    clearTimeout(timeout)
    video.pause()
    sound?.stop()
    return
  }
  if (!video.paused) return
  waiting()
  try {
    await video.play()
  } catch (error) {
    if (closed || paused.value || document.hidden) return
    // 新号直接恢复会话时，部分浏览器禁止有声自动播放。
    if (error instanceof DOMException && error.name === 'NotAllowedError' && !video.muted) {
      silentStart.value = true
      video.muted = true
      return sync()
    }
    if (!(error instanceof DOMException && error.name === 'AbortError')) finish()
  }
}

function enableSound() {
  if (!player.value) return
  player.value.muted = false
  silentStart.value = false
}

function toggle() {
  paused.value = !paused.value
  void sync()
}

onMounted(() => {
  try {
    dialog.value!.showModal()
    const video = player.value!
    const { music, sfx } = store.save.settings
    // 全开播放样片原混音。只开一项时沿用游戏分轨，避免同时播放两套音频。
    const mixed = music && sfx
    video.muted = !mixed
    sound = openingSound({ music: !mixed && music, sfx: !mixed && sfx }, () => video.currentTime)
    document.addEventListener('visibilitychange', sync)
    video.src = OPENING_VIDEO
    void sync()
  } catch { finish() }
})

onBeforeUnmount(() => {
  closed = true
  clearTimeout(timeout)
  document.removeEventListener('visibilitychange', sync)
  sound?.dispose()
  const video = player.value
  if (video) {
    video.pause()
    video.removeAttribute('src')
    video.load()
  }
  dialog.value?.close?.()
})
</script>

<template>
  <dialog ref="dialog" class="opening-film" :class="{ revealing: revealing && !paused }" data-testid="opening-film"
    :data-shot="ready ? shot : undefined" :aria-label="'开场影片《' + OPENING_TITLE + '》'" @cancel.prevent="finish">
    <video ref="player" playsinline disablepictureinpicture preload="auto"
      @playing="playing" @waiting="waiting" @timeupdate="update" @ended="finish" @error="finish" />
    <span v-if="!ready" class="loading">{{ OPENING_TITLE }}</span>
    <button v-if="ready" class="pause" :aria-label="paused ? '继续播放' : '暂停播放'" @click.stop="toggle">
      <span aria-hidden="true">{{ paused ? '▶' : 'Ⅱ' }}</span>
    </button>
    <button v-if="silentStart" class="sound" @click.stop="enableSound">开启声音</button>
    <button class="skip" data-testid="opening-skip" @click.stop="finish">跳过 <span aria-hidden="true">›</span></button>
  </dialog>
</template>

<style scoped>
.opening-film {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  padding: 0;
  border: 0;
  margin: 0;
  overflow: hidden;
  background: #070b10;
  color: #ffefd6;
  touch-action: none;
}
.opening-film[open] { display: grid; place-items: center; }
.opening-film::backdrop { background: transparent; }
video {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
/* 交接时可以看到招募引导，仍由模态层隔离点击，直到自然播完。 */
.opening-film.revealing { opacity: 0; transition: opacity .55s ease-in; }
.sound { padding-inline: 14px; }
.loading { position: relative; font: 22px KaiTi, serif; letter-spacing: .25em; }
button {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
  border: 1px solid #ffefcb66;
  background: #080c13a6;
  color: #fff4dd;
  height: 40px;
  min-width: 40px;
  border-radius: 24px;
  font-size: 14px;
}
.skip { right: max(14px, 50% - 28.125vh + 14px); padding-inline: 16px; }
.skip span { margin-left: 4px; }
.pause { left: max(14px, 50% - 28.125vh + 14px); }
</style>
