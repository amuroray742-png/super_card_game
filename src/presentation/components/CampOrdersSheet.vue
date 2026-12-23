<script setup lang="ts">
/** 委托抽屉：剧情委托、日常委托、交付与更换 */
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { CAMP_ORDER_INDEX, type CampStoryDef } from '../../core/config/camp.ts'
import { CAMP } from '../../core/config/economy.ts'
import { campResidentArt } from '../../core/config/art.ts'
import { currentStory, deliverableOrders, extraOrderReward, hasGoods } from '../../core/systems/camp.ts'
import { useGameStore } from '../stores/game'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { rewardText } from '../utils/reward-text.ts'
import CampGoods from './CampGoods.vue'

const emit = defineEmits<{ (e: 'close'): void; (e: 'deliver', ids: number[]): void; (e: 'story', story: CampStoryDef): void }>()
const store = useGameStore()
const camp = computed(() => store.camp)
const orders = computed(() => camp.value.orders.map((o) => {
  const def = CAMP_ORDER_INDEX.get(o.templateId)!
  return { id: o.id, def, enough: hasGoods(camp.value.goods, def.need) }
}))
const deliverable = computed(() => deliverableOrders(camp.value))
const firstEnough = computed(() => orders.value.find((o) => o.enough)?.id)
const story = computed(() => currentStory(store.save))
const swapsLeft = computed(() => CAMP.SWAPS_PER_DAY - camp.value.swapsUsed)
const crystalLeft = computed(() => CAMP.WEEKLY_CRYSTAL_ORDERS - camp.value.weekDelivered)
const rewardHint = computed(() => crystalLeft.value > 0
  ? `每份 ${CAMP.ORDER_CRYSTALS} 裂隙结晶，本周还有 ${crystalLeft.value} 份，周一零点重置`
  : `本周结晶已领满，下一份给 ${rewardText(extraOrderReward(store.save, camp.value.extraToday < CAMP.EXTRA_BOOK_ORDERS_PER_DAY))}`)

function swap(orderId: number) {
  void store.campAction({ type: 'camp.swapOrder', orderId })
}

onMounted(lockBodyScroll)
onBeforeUnmount(unlockBodyScroll)
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="camp-orders-sheet">
      <div class="panel-title">
        <span>委托 {{ orders.length }}/{{ CAMP.ORDER_BACKLOG }}</span>
        <button class="btn btn-sm btn-ghost" data-testid="camp-orders-close" @click="emit('close')">关闭</button>
      </div>
      <div class="tiny muted">{{ rewardHint }}</div>
      <div class="tiny muted">每天新增 {{ CAMP.ORDERS_PER_DAY }} 份，不会过期。今天还能更换 {{ swapsLeft }} 份</div>
      <div class="sheet-body">
        <article v-if="story" class="order story" data-testid="camp-story">
          <img :src="campResidentArt(story.decor.id)" alt="" width="52" height="52" />
          <div class="order-main">
            <b>{{ story.title }}</b> <span class="tiny muted">{{ story.resident.role }} {{ story.resident.name }}</span>
            <p>{{ story.ask }}</p>
            <CampGoods :goods="story.need" :have="camp.goods" />
            <div class="tiny muted story-reward">完成后聚落增加{{ story.decor.name }}，并获得 <CampGoods :goods="story.reward" /></div>
          </div>
          <button
            class="btn btn-sm btn-primary" data-testid="camp-story-do"
            :disabled="store.campBusy || !hasGoods(camp.goods, story.need)" @click="emit('story', story)"
          >交给他们</button>
        </article>
        <p v-if="orders.length === 0" class="empty">委托都交完了，明天零点会有新的</p>
        <article v-for="o in orders" :key="o.id" class="order" :data-testid="`camp-order-${o.id}`">
          <div class="order-main">
            <b>{{ o.def.title }}</b>
            <p>{{ o.def.text }}</p>
            <CampGoods :goods="o.def.need" :have="camp.goods" />
          </div>
          <div class="order-acts">
            <button
              class="btn btn-sm btn-primary" data-testid="camp-deliver-one"
              :data-guide-anchor="o.id === firstEnough ? 'camp-deliver-one' : undefined"
              :disabled="store.campBusy || !o.enough" @click="emit('deliver', [o.id])"
            >交付</button>
            <button class="btn btn-sm btn-ghost" data-testid="camp-swap" :disabled="store.campBusy || swapsLeft <= 0" @click="swap(o.id)">更换</button>
          </div>
        </article>
      </div>
      <div class="sheet-foot">
        <button
          class="btn btn-primary btn-block" data-testid="camp-deliver-sheet"
          :disabled="store.campBusy || deliverable.length === 0" @click="emit('deliver', deliverable)"
        >{{ deliverable.length > 0 ? `交付 ${deliverable.length} 份` : '物资还不够' }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.order {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 9px 0;
  border-bottom: 1px solid var(--c-line);
}
.order-main {
  flex: 1;
  min-width: 0;
}
.order p {
  margin: 2px 0 5px;
  font-size: 12px;
  color: var(--c-text-dim);
}
.order-acts {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.story > img {
  align-self: flex-start;
  border-radius: 6px;
  border: 1px solid #94754c;
  object-fit: cover;
}
.story-reward {
  margin-top: 4px;
}
</style>
