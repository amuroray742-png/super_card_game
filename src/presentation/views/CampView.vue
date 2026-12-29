<script setup lang="ts">
/**
 * 聚落：收取、交付、加工、派驻、升级都从这一屏出发，整页不滚动。
 * 主城画面与建成动画在 `CampScene`。
 */
import { computed, ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import { CAMP_BUILDINGS, CAMP_OPENING, CAMP_ORDER_INDEX, CAMP_STORIES, type CampStoryDef } from '../../core/config/camp.ts'
import { CAMP } from '../../core/config/economy.ts'
import { campDecorArt, campResidentArt } from '../../core/config/art.ts'
import type { CampBuildingId } from '../../core/model/types.ts'
import { campReady, campUnlocked, currentStory, deliverableOrders } from '../../core/systems/camp.ts'
import { useGameStore } from '../stores/game'
import { useGuideModule } from '../utils/useGuideModule'
import { rewardText } from '../utils/reward-text.ts'
import CampBuildingSheet from '../components/CampBuildingSheet.vue'
import CampGoods from '../components/CampGoods.vue'
import CampOrdersSheet from '../components/CampOrdersSheet.vue'
import CampScene from '../components/CampScene.vue'

const store = useGameStore()
const router = useRouter()
useGuideModule('camp')

const camp = computed(() => store.camp)
const opened = computed(() => camp.value.openedAt > 0)
watchEffect(() => {
  if (store.loaded && !campUnlocked(store.save)) void router.replace('/temple')
})

const canCollect = computed(() => CAMP_BUILDINGS.some((def) => Object.keys(campReady(def, camp.value.buildings[def.id])).length > 0))
const deliverable = computed(() => deliverableOrders(camp.value))
const story = computed(() => currentStory(store.save))
/** 委托条上只露一份：剧情优先，其次是能交的 */
const preview = computed(() => {
  if (story.value) return `${story.value.resident.name}：${story.value.title}`
  const order = camp.value.orders.find((o) => deliverable.value.includes(o.id)) ?? camp.value.orders[0]
  return order ? CAMP_ORDER_INDEX.get(order.templateId)!.title : '都交完了，明天零点会有新的'
})
const weekPct = computed(() => camp.value.weekDelivered / CAMP.WEEKLY_CRYSTAL_ORDERS * 100)

const sheet = ref<CampBuildingId | 'orders' | null>(null)
const doneStory = ref<CampStoryDef | null>(null)
const scene = ref<InstanceType<typeof CampScene> | null>(null)

/** 换了外观就收起抽屉看建成动画，没换就留在抽屉里接着升 */
function upgraded(id: CampBuildingId) {
  if (scene.value?.celebrate(id)) sheet.value = null
}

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
    <div class="view">
      <CampScene ref="scene" :camp="camp" class="view-scene" @open="sheet = $event" />
      <header class="town-head">
        <h1>聚落</h1>
        <div class="week" data-testid="camp-week" :title="`每周前 ${CAMP.WEEKLY_CRYSTAL_ORDERS} 份委托给裂隙结晶，周一零点重置`">
          <span>本周结晶 <b>{{ camp.weekDelivered * CAMP.ORDER_CRYSTALS }}</b>/{{ CAMP.WEEKLY_CRYSTAL_ORDERS * CAMP.ORDER_CRYSTALS }}</span>
          <div class="bar"><i :style="{ width: `${weekPct}%` }" /></div>
        </div>
      </header>
    </div>

    <div class="stock" data-testid="camp-stock"><CampGoods :goods="camp.goods" /></div>

    <button class="orders" data-testid="camp-orders-open" data-guide-anchor="camp-orders-open" @click="sheet = 'orders'">
      <b>委托 {{ camp.orders.length }}/{{ CAMP.ORDER_BACKLOG }}</b><span class="orders-preview">{{ preview }}</span><small>查看全部 ›</small>
    </button>

    <footer class="town-acts">
      <button class="btn" data-testid="camp-collect" :disabled="store.campBusy || !canCollect" @click="collect">全部收取</button>
      <button class="btn btn-primary" data-testid="camp-deliver" :disabled="store.campBusy || deliverable.length === 0" @click="deliver(deliverable)">
        {{ deliverable.length > 0 ? `交付 ${deliverable.length} 份` : '暂无可交委托' }}
      </button>
    </footer>

    <CampOrdersSheet v-if="sheet === 'orders'" @close="sheet = null" @deliver="deliver" @story="finishStory" />
    <CampBuildingSheet v-else-if="sheet" :building-id="sheet" @close="sheet = null" @upgraded="upgraded" />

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
.view {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
}
.view-scene {
  position: absolute;
  inset: 0;
}
.town-head {
  position: absolute;
  inset: 0 0 auto;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 8px 10px;
  pointer-events: none;
}
.town-head > * {
  pointer-events: auto;
}
.town-head h1 {
  margin: 0;
  color: #fff1ce;
  font: 700 21px/34px var(--display-font);
  letter-spacing: 0.08em;
  text-shadow: 0 1px 5px #000;
}
.week {
  flex: 0 1 118px;
  padding: 3px 8px 5px;
  border-radius: 6px;
  background: #101b24cc;
  font-size: 12px;
  color: #d9d2c0;
  text-align: right;
}
.week b {
  color: #ffdc9c;
}
.week .bar {
  margin-top: 3px;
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
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 0 12px;
  border: 0;
  background: none;
  color: inherit;
  font-size: 13px;
  text-align: left;
  white-space: nowrap;
}
.orders b {
  color: #f2d49c;
  font: 700 14px/20px var(--display-font);
}
.orders-preview {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.orders small {
  color: var(--c-text-dim);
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
</style>
