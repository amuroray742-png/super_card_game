<script setup lang="ts">
import { computed } from 'vue'
import { firstRelicRoute } from '../utils/guide-entry'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useGuideStore } from '../stores/guide'
import { expeditionTip, trainingChoice, type ExpeditionTip } from '../../core/systems/expedition-guide.ts'
import { FIRST_RELIC_STAGE } from '../../core/systems/dungeons.ts'
import { RELIC_DROP } from '../../core/config/economy.ts'
import { DUNGEON_LABELS } from '../../core/config/game-terms.ts'
import { ITEM_DEFS } from '../../core/config/items.ts'

const props = defineProps<{ defeat?: boolean; training?: boolean }>()
const store = useGameStore()
const guide = useGuideStore()
const router = useRouter()
const tip = computed(() => props.training
  ? (trainingChoice(store.save) ? 'train' : null)
  : expeditionTip(store.save, props.defeat))
const key = computed(() => [store.save.createdAt, tip.value, !!props.defeat, !!props.training].join('/'))
const messages = computed(() => {
  const choice = trainingChoice(store.save)
  const book = choice ? ITEM_DEFS[choice.bookId].name : ''
  const count = RELIC_DROP.COUNT[FIRST_RELIC_STAGE.difficulty].min
  return {
    train: [`用${book}提升队员等级`, '前往训练', choice ? `/hero/${choice.heroId}?train=${choice.bookId}` : ''],
    relic: [`通关遗窟可获得 ${count} 件遗物`, '前往挑战', firstRelicRoute],
    remind: ['给队员装备遗物，提升战力', '获取遗物', firstRelicRoute],
    equip: ['遗物已入库，给出战队员装备', '前往装备', '/forge?tab=relics'],
    enhance: ['收集强化石，强化已装备的遗物', `去${DUNGEON_LABELS.enhance}`, '/dungeon?kind=enhance&suggest=1'],
    skill: ['收集五行材料，提升队员技能', `去${DUNGEON_LABELS.skill}`, '/dungeon?kind=skill&suggest=1'],
    sets: ['搭配同套遗物，激活套装效果', '查看套装', '/forge/sets'],
  } satisfies Record<ExpeditionTip, [string, string, string | typeof firstRelicRoute]>
})
const message = computed(() => tip.value && key.value !== guide.deferredTip ? messages.value[tip.value] : null)
</script>

<template>
  <aside v-if="message" class="tip" data-testid="expedition-tip" :data-tip="tip">
    <span>{{ message[0] }}</span>
    <button data-testid="tip-go" @click="router.push(message[2])">{{ message[1] }} ›</button>
    <button class="later" data-testid="tip-later" aria-label="稍后再说" @click="guide.deferredTip = key">
      {{ tip === 'relic' ? '稍后再说' : '×' }}
    </button>
  </aside>
</template>

<style scoped>
.tip {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  padding-left: 10px;
  border: 1px solid #a48552;
  border-radius: 8px;
  background: linear-gradient(120deg, #382f24, #22292e);
  font-size: 13px;
}
.tip span { flex: 1; line-height: 1.35; }
.tip button { padding: 0 6px; min-height: 38px; color: var(--c-gold-2); font-weight: bold; }
.tip .later { min-width: 32px; color: var(--c-text-dim); font-weight: normal; }
</style>
