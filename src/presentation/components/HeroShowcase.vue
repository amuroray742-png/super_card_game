<script setup lang="ts">
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game.ts'
import { previewHeroUltimate } from '../../core/systems/gate-preview.ts'
import { unlockBattleSound } from '../utils/gate-audio.ts'
import { formatNumber } from '../utils/format.ts'
import { getRealm } from '../../core/systems/stats.ts'
import { STAR } from '../../core/config/economy.ts'
import type { HeroDef, HeroState } from '../../core/model/types.ts'
import GameIcon from './GameIcon.vue'
import HeroPixel from './HeroPixel.vue'
const BattleCanvas = defineAsyncComponent(() => import('./BattleCanvas.vue'))
const props = defineProps<{ hero: HeroDef; state: HeroState | null; power: number }>()
const store = useGameStore(),
  router = useRouter()
const zoom = ref<HTMLDialogElement>()
const sample = shallowRef<ReturnType<typeof previewHeroUltimate>>(null)
const ultimate = computed(() => props.hero.skills.find((s) => s.kind === 'ultimate'))
const order = computed(() => {
  const ids = router.options.history.state.rosterOrder
  const list = Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === 'string' && !!store.save.heroes[id])
    : []
  return list.includes(props.hero.id) ? list : store.ownedHeroes.map((h) => h.id)
})
const canSwitch = computed(
  () => !!props.state && order.value.length > 1 && order.value.includes(props.hero.id),
)
function move(delta: number) {
  if (!canSwitch.value || store.busy || sample.value) return
  const ids = order.value,
    next = ids[(ids.indexOf(props.hero.id) + delta + ids.length) % ids.length]
  void router.replace({ name: 'hero', params: { id: next }, state: { rosterOrder: ids.slice() } })
}
let from: { x: number; y: number } | undefined
function touch(e: TouchEvent) {
  from = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : undefined
}
function swipe(e: TouchEvent) {
  if (!from) return
  const dx = e.changedTouches[0].clientX - from.x,
    dy = e.changedTouches[0].clientY - from.y
  from = undefined
  if (Math.abs(dx) > 55 && Math.abs(dx) > 2 * Math.abs(dy)) move(dx < 0 ? 1 : -1)
}
function play() {
  unlockBattleSound(store.save.settings.sfx)
  sample.value = previewHeroUltimate(props.hero.id, store.nextBattleSeed())
  if (!sample.value) store.notify('本次演练未触发终结技，请重新试映', 'warn')
}
</script>
<template>
  <section
    class="head"
    :data-rarity="hero.rarity"
    :style="{ '--art': 'url(' + hero.portrait + ')' }"
    :class="{ still: store.save.settings.skipAnim }"
    @touchstart.passive="touch"
    @touchend.passive="swipe"
    @touchcancel="from = undefined"
  >
    <button class="card" aria-label="查看完整立绘" @click="zoom?.showModal()">
      <img
        class="portrait"
        :class="'portrait-' + hero.rarity.toLowerCase()"
        :src="hero.portrait"
        :alt="hero.name + '立绘'"
        width="180"
        height="240"
      />
      <GameIcon name="expand" :size="22" />
    </button>
    <div class="hero-id">
      <div class="role">
        <b>{{ hero.rarity }}</b> {{ hero.role }} ·
        <span :class="'el-' + hero.element">{{ hero.element }}</span>
      </div>
      <h1 class="page-title" :class="{ long: hero.name.length > 4 }">{{ hero.name }}</h1>
      <div class="origin">{{ hero.era }} · {{ hero.region }}</div>
      <template v-if="state">
        <div class="stars" :aria-label="state.star + ' 星'">
          {{ '★'.repeat(state.star) }}<span>{{ '★'.repeat(STAR.MAX - state.star) }}</span>
        </div>
        <div class="level">Lv.{{ state.level }}　{{ getRealm(state.level).name }}</div>
        <div class="power">
          战力 <b>{{ formatNumber(power) }}</b>
        </div>
      </template>
      <div v-else class="level">尚未招募</div>
    </div>
    <HeroPixel :hero-id="hero.id" />
    <button v-if="ultimate" class="sample" data-testid="hero-preview" @click="play">
      <GameIcon name="play" :size="14" />大招预览
    </button>
    <div v-if="canSwitch" class="switch">
      <button aria-label="上一位队员" @click="move(-1)"><GameIcon name="back" :size="16" /></button
      ><button aria-label="下一位队员" @click="move(1)"><GameIcon name="next" :size="16" /></button>
    </div>
  </section>
  <dialog ref="zoom" class="art-view" aria-label="完整立绘" @click="zoom?.close()">
    <img :src="hero.portrait" :alt="hero.name + '完整立绘'" /><button aria-label="收起立绘">
      <GameIcon name="close" />
    </button>
  </dialog>
  <BattleCanvas
    v-if="sample"
    :battle="sample.battle"
    :stage-id="sample.stageId"
    :preview-actor="sample.actorId"
    :speed="1"
    closeup="all"
    :sfx="store.save.settings.sfx"
    @close="sample = null"
    @finished="sample = null"
  />
</template>
<style scoped>
.head {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  height: clamp(232px, 35dvh, 340px);
  margin: -12px -12px 0;
  background: #121f2c;
  touch-action: pan-y;
  border-bottom: 1px solid #957244;
}
.head::before,
.head::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
}
.head::before {
  background: var(--art) center 30% / cover;
  opacity: 0.56;
  filter: blur(9px);
}
.head::after {
  background:
    radial-gradient(ellipse at 45% 55%, transparent 5%, #0b152233 60%),
    linear-gradient(90deg, #091724cc, #111e2899 35%, transparent 68%),
    linear-gradient(0deg, #09131eaa, transparent 36%);
}
.card {
  display: block;
  position: absolute;
  height: min(100%, 81vw);
  aspect-ratio: 3/4;
  right: 0;
  bottom: 0;
  overflow: hidden;
}
.card img.portrait {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border: 0;
  border-radius: 0;
  mask-image: linear-gradient(90deg, transparent, #000 18%);
}
.card svg {
  position: absolute;
  top: 9px;
  right: 9px;
  padding: 6px;
  height: 34px;
  width: 34px;
  border-radius: 6px;
  border: 1px solid #f3d5919c;
  color: #ffe4af;
  background: #09131eaa;
}
.hero-id {
  position: absolute;
  left: 16px;
  top: 7%;
  color: #eee5d5;
  pointer-events: none;
  text-shadow: 0 1px 4px #000;
}
.role {
  display: flex;
  gap: 6px;
  align-items: center;
  font-size: 13px;
}
.role b {
  font: italic 700 20px Georgia;
  color: var(--quality);
}
.head .page-title {
  font: 700 clamp(26px, 7.8vw, 41px) / 1.15 var(--display-font);
  letter-spacing: 0.05em;
  color: #fff1cf;
  margin: 7px 0 5px;
}
.page-title::before {
  display: none;
}
.head .page-title.long {
  font-size: clamp(19px, 5vw, 28px);
}
.origin {
  color: #e2ded5;
  font-size: 12px;
}
.stars {
  margin: 7px 0 4px;
  font-size: 15px;
  color: #ffce71;
  letter-spacing: 0.08em;
}
.stars span {
  color: #827966;
}
.level,
.power {
  font-size: 13px;
}
.power b {
  font: 700 23px Georgia;
  color: #ffdb91;
  margin-left: 5px;
}
.power {
  margin-top: 4px;
}
.hero-pixel {
  position: absolute;
  left: 36%;
  bottom: 0;
  width: clamp(65px, 10.5dvh, 117px);
  pointer-events: none;
}
.sample,
.switch button,
.art-view button {
  border: 1px solid #e3b67594;
  background: #121c24dc;
  color: #ffdf9f;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}
.sample {
  position: absolute;
  left: 16px;
  bottom: 13px;
  height: 35px;
  padding: 0 13px;
  font-size: 13px;
}
.switch {
  display: flex;
  position: absolute;
  right: 10px;
  bottom: 13px;
  gap: 7px;
}
.switch button {
  width: 35px;
  height: 35px;
}
.art-view {
  padding: 0;
  position: fixed;
  inset: 0;
  margin: auto;
  width: 100vw;
  height: 100dvh;
  max-width: none;
  max-height: none;
  background: #060c12;
  border: 0;
}
.art-view img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
}
.art-view button {
  position: absolute;
  top: max(16px, env(safe-area-inset-top));
  right: 16px;
  width: 42px;
  height: 42px;
}
@media (prefers-reduced-motion: no-preference) {
  .head:not(.still) .role b {
    animation: shine 3.8s ease-in-out infinite alternate;
  }
  .head:not(.still) .hero-pixel {
    animation: idle 2.8s ease-in-out infinite alternate;
  }
}
@keyframes shine {
  to {
    text-shadow: 0 0 13px var(--quality);
  }
}
@keyframes idle {
  to {
    translate: 0 -3px;
  }
}
@media (max-height: 710px) {
  .hero-id {
    top: 10px;
  }
  .stars {
    margin: 4px 0;
  }
  .power {
    margin-top: 1px;
  }
  .head .page-title {
    font-size: 24px;
  }
  .head .page-title.long {
    font-size: 19px;
  }
}
</style>
