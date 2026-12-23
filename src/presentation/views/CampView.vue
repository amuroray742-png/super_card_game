<script setup lang="ts">
/**
 * 聚落：收取、交付、加工、派驻、升级都从这一屏出发，整页不滚动。
 * 建筑叠在全景的三块空地上，坐标按全景图（960×800）的百分比写。
 */
import { computed, ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import {
  CAMP_BUILDINGS, CAMP_OPENING, CAMP_ORDER_INDEX, CAMP_STORIES, type CampStoryDef,
} from '../../core/config/camp.ts'
import { CAMP } from '../../core/config/economy.ts'
import { CAMP_SCENE_ART, campBuildingArt, campDecorArt, campResidentArt } from '../../core/config/art.ts'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import type { CampBuildingId } from '../../core/model/types.ts'
import { campLook, campReady, campUnlocked, currentStory, deliverableOrders, hasGoods } from '../../core/systems/camp.ts'
import { useGameStore } from '../stores/game'
import { useGuideModule } from '../utils/useGuideModule'
import { rewardText } from '../utils/reward-text.ts'
import CampBuildingSheet from '../components/CampBuildingSheet.vue'
import CampGoods from '../components/CampGoods.vue'
import CampOrdersSheet from '../components/CampOrdersSheet.vue'
import CampTabs from '../components/CampTabs.vue'

const SPOTS: Record<CampBuildingId, { x: number; y: number; w: number }> = {
  farm: { x: 34, y: 34, w: 35 },
  woodlot: { x: 79, y: 49, w: 34 },
  kitchen: { x: 47, y: 74, w: 33 },
}
const DECOR_SPOTS: Record<string, { x: number; y: number; w: number }> = {
  waterwheel: { x: 61, y: 32, w: 15 },
}

const store = useGameStore()
const router = useRouter()
useGuideModule('camp')

const camp = computed(() => store.camp)
const opened = computed(() => camp.value.openedAt > 0)
watchEffect(() => {
  if (store.loaded && !campUnlocked(store.save)) void router.replace('/temple')
})

const buildings = computed(() => CAMP_BUILDINGS.map((def) => {
  const state = camp.value.buildings[def.id]
  const ready = campReady(def, state)
  const idle = def.kind === 'workshop' && state.queue.length === 0
  return {
    def, level: state.level, ready, spot: SPOTS[def.id],
    art: campBuildingArt(def.id, campLook(state.level)),
    status: def.kind === 'raw' && state.filledMs >= CAMP.STORE_HOURS * 3_600_000 ? '已攒满' : idle ? '空闲' : '',
    crew: state.posts.flatMap((id) => HERO_INDEX.get(id ?? '') ?? []),
  }
}))
const decors = computed(() => CAMP_STORIES.filter((s) => camp.value.stories.includes(s.id)).map((s) => ({
  ...s.decor, art: campDecorArt(s.decor.id), spot: DECOR_SPOTS[s.decor.id],
})))
const place = (s: { x: number; y: number; w: number }) => ({ left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%` })

const canCollect = computed(() => buildings.value.some((b) => Object.keys(b.ready).length > 0))
const deliverable = computed(() => deliverableOrders(camp.value))
const orders = computed(() => camp.value.orders.map((o) => {
  const def = CAMP_ORDER_INDEX.get(o.templateId)!
  return { id: o.id, def, enough: hasGoods(camp.value.goods, def.need) }
}))
const story = computed(() => currentStory(store.save))
const weekPct = computed(() => camp.value.weekDelivered / CAMP.WEEKLY_CRYSTAL_ORDERS * 100)

const sheet = ref<CampBuildingId | 'orders' | null>(null)
const doneStory = ref<CampStoryDef | null>(null)

function collect() {
  void store.campAction({ type: 'camp.collect' })
}
async function deliver(orderIds: number[]) {
  const rewards = await store.campAction({ type: 'camp.deliver', orderIds })
  if (rewards) store.notify(`交付 ${orderIds.length} 份，获得 ${rewardText(rewards)}`, 'ok')
}
async function finishStory(s: CampStoryDef) {
  if (!(await store.campAction({ type: 'camp.story', storyId: s.id }))) return
  sheet.value = null
  doneStory.value = s
}
</script>

<template>
  <div class="page town">
    <header class="town-head">
      <CampTabs active="camp" />
      <div class="week" data-testid="camp-week" :title="`每周前 ${CAMP.WEEKLY_CRYSTAL_ORDERS} 份委托给裂隙结晶，周一零点重置`">
        <span>本周结晶 <b>{{ camp.weekDelivered * CAMP.ORDER_CRYSTALS }}</b>/{{ CAMP.WEEKLY_CRYSTAL_ORDERS * CAMP.ORDER_CRYSTALS }}</span>
        <div class="bar"><i :style="{ width: `${weekPct}%` }" /></div>
      </div>
    </header>

    <div class="scene" data-testid="camp-scene">
      <img :src="CAMP_SCENE_ART" class="scene-bg" alt="渠水流过的聚落" width="960" height="800" />
      <img v-for="d in decors" :key="d.id" :src="d.art" :alt="d.name" class="decor" :style="place(d.spot)" :data-testid="`camp-decor-${d.id}`" />
      <button
        v-for="b in buildings" :key="b.def.id" class="building" :style="place(b.spot)"
        :data-testid="`camp-building-${b.def.id}`" @click="sheet = b.def.id"
      >
        <Transition name="rise" mode="out-in"><img :key="b.art" :src="b.art" alt="" class="building-art" /></Transition>
        <span class="plate">{{ b.def.name }} <small>{{ b.level }}级</small><em v-if="b.status" class="status">{{ b.status }}</em></span>
        <span v-if="Object.keys(b.ready).length" class="ready"><CampGoods :goods="b.ready" /></span>
        <span v-if="b.crew.length" class="crew"><img v-for="h in b.crew" :key="h.id" :src="h.portrait" :alt="h.name" /></span>
      </button>
    </div>

    <div class="stock" data-testid="camp-stock"><CampGoods :goods="camp.goods" /></div>

    <button class="orders" data-testid="camp-orders-open" data-guide-anchor="camp-orders-open" @click="sheet = 'orders'">
      <span class="orders-title">委托 {{ orders.length }}/{{ CAMP.ORDER_BACKLOG }}<small>查看全部 ›</small></span>
      <span class="orders-list">
        <span v-if="story" class="orders-row story"><span class="orders-name"><b>{{ story.resident.name }}：{{ story.title }}</b><small>{{ story.ask }}</small></span><CampGoods :goods="story.need" :have="camp.goods" /></span>
        <span v-for="o in orders" :key="o.id" class="orders-row"><span class="orders-name">{{ o.def.title }}<small>{{ o.def.text }}</small></span><CampGoods :goods="o.def.need" :have="camp.goods" /></span>
        <span v-if="!story && orders.length === 0" class="orders-row muted">都交完了，明天零点会有新的</span>
      </span>
    </button>

    <footer class="town-acts">
      <button class="btn" data-testid="camp-collect" :disabled="store.campBusy || !canCollect" @click="collect">全部收取</button>
      <button class="btn btn-primary" data-testid="camp-deliver" :disabled="store.campBusy || deliverable.length === 0" @click="deliver(deliverable)">
        {{ deliverable.length > 0 ? `交付 ${deliverable.length} 份` : '暂无可交委托' }}
      </button>
    </footer>

    <CampOrdersSheet v-if="sheet === 'orders'" @close="sheet = null" @deliver="deliver" @story="finishStory" />
    <CampBuildingSheet v-else-if="sheet" :building-id="sheet" @close="sheet = null" />

    <div v-if="store.loaded && !opened && campUnlocked(store.save)" class="mask">
      <div class="dialog tale" data-testid="camp-opening">
        <img :src="campResidentArt(CAMP_STORIES[0].decor.id)" alt="" width="112" height="112" />
        <h2>{{ CAMP_OPENING.title }}</h2>
        <p v-for="line in CAMP_OPENING.lines" :key="line">{{ line }}</p>
        <button class="btn btn-primary btn-block" data-testid="camp-open" :disabled="store.campBusy" @click="store.campAction({ type: 'camp.open' })">进入聚落</button>
        <button class="btn btn-ghost btn-block" @click="router.replace('/temple')">先看队员</button>
      </div>
    </div>
    <div v-if="doneStory" class="mask" @click.self="doneStory = null">
      <div class="dialog tale" data-testid="camp-story-done">
        <img :src="campDecorArt(doneStory.decor.id)" alt="" width="132" height="132" />
        <h2>{{ doneStory.title }}</h2>
        <p>{{ doneStory.done }}</p>
        <p class="gain">获得 <CampGoods :goods="doneStory.reward" /></p>
        <button class="btn btn-primary btn-block" data-testid="camp-story-ok" @click="doneStory = null">知道了</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.town {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 0;
  overflow: hidden;
  background: #0d161d;
}
.town-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 10px;
}
.week {
  flex: 0 1 168px;
  font-size: 12px;
  color: #d9d2c0;
  text-align: right;
}
.week b {
  color: #ffdc9c;
}
.week .bar {
  margin-top: 4px;
}
.scene {
  position: relative;
  flex: none;
  width: 100%;
  aspect-ratio: 960 / 800;
  overflow: hidden;
}
.scene-bg {
  display: block;
  width: 100%;
  height: 100%;
}
.decor,
.building {
  position: absolute;
  transform: translate(-50%, -50%);
}
.decor {
  pointer-events: none;
}
.building {
  display: flex;
  align-items: flex-end;
  aspect-ratio: 5 / 4;
  padding: 0;
  border: 0;
  background: none;
  color: #fff1ce;
}
.building-art {
  display: block;
  width: 100%;
  filter: drop-shadow(0 6px 5px #0a0d0f88);
}
.building:active .building-art {
  transform: scale(0.97);
}
.plate {
  position: absolute;
  left: 50%;
  bottom: -9px;
  transform: translateX(-50%);
  padding: 1px 8px;
  border: 1px solid #94754c;
  border-radius: 4px;
  background: #101b24eb;
  font: 700 13px/18px var(--display-font);
  white-space: nowrap;
}
.plate small {
  font-weight: 400;
  color: #e4c98f;
}
.status {
  margin: 0 -4px 0 5px;
  padding: 1px 5px;
  border-radius: 3px;
  background: #973d24;
  font: 11px/14px sans-serif;
}
.ready {
  position: absolute;
  left: 50%;
  top: -4px;
  transform: translateX(-50%);
  padding: 1px 6px;
  border-radius: 9px;
  background: #101b24d9;
  font-size: 11px;
  white-space: nowrap;
}
.ready :deep(.camp-goods) {
  flex-wrap: nowrap;
  font-size: 12px;
}
.crew {
  position: absolute;
  right: -2px;
  bottom: 12px;
  display: flex;
}
.crew img {
  width: 21px;
  height: 21px;
  margin-left: -6px;
  border-radius: 50%;
  border: 1px solid #e2bd7c;
  object-fit: cover;
  object-position: 50% 8%;
}
.stock {
  padding: 5px 12px;
  background: #15212a;
  border-block: 1px solid #3a4850;
}
.stock :deep(.camp-goods) {
  display: flex;
  justify-content: space-between;
  flex-wrap: nowrap;
}
.orders {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 5px 12px 0;
  border: 0;
  background: none;
  color: inherit;
  text-align: left;
}
.orders-title {
  display: flex;
  justify-content: space-between;
  color: #f2d49c;
  font: 700 14px/20px var(--display-font);
}
.orders-title small {
  color: var(--c-text-dim);
}
/* 放不下的行会折到看不见的下一列，不会露出半行 */
.orders-list {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-flow: column wrap;
  overflow: hidden;
}
.orders-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  height: 27px;
  border-bottom: 1px solid #2a363d;
  font-size: 13px;
  white-space: nowrap;
}
.orders-name {
  min-width: 0;
}
.orders-name small {
  display: none;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--c-text-dim);
}
.orders-row :deep(.camp-goods) {
  flex: none;
}
/* 高屏放得下说明 */
@media (min-height: 760px) {
  .orders-row {
    height: 46px;
  }
  .orders-name small {
    display: block;
  }
}
.orders-row.story b {
  color: #ffdc9c;
}
.town-acts {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 9px;
  padding: 6px 12px 8px;
}
.town-acts .btn {
  min-height: 42px;
}
.tale {
  text-align: center;
}
.tale img {
  border-radius: 8px;
  object-fit: contain;
}
.tale h2 {
  margin: 8px 0;
  font: 700 21px var(--display-font);
  color: #ffdc9c;
}
.tale p {
  margin: 0 0 7px;
  font-size: 14px;
  line-height: 1.65;
}
.tale .btn {
  margin-top: 8px;
}
.rise-enter-active {
  transition: transform 0.45s cubic-bezier(0.2, 1.5, 0.4, 1), opacity 0.2s;
}
.rise-enter-from {
  transform: translateY(12px) scale(0.86);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .rise-enter-active {
    transition: none;
  }
}
</style>
