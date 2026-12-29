<script setup lang="ts">
/**
 * 阵位页的**羁绊抽屉**（阵位页交互优化 v16），竞技场页传 `arena` 改列竞技羁绊。
 *
 * ## 为什么收进抽屉
 *
 * 旧版把 **12 条羁绊全部平铺**在页面上，每条还展开 2~3 行效果说明
 * ⇒ 约 660px，阵位页整页被拉到三屏以上，而**编队这个主操作**被挤在第一屏。
 *
 * ## 为什么必须在抽屉里写清「还差几个」
 *
 * ⚠ 铁律 #27：**会改变战斗结果的养成规则，必须在玩家眼前**。
 *   旧版只写了个数字（`2`），玩家不知道要几个才能激活 ⇒
 *   这条养成线等于隐形。这里把 `count / need` 与「还差 N」都写出来。
 *
 * ⚠ 口径全部来自 core：`bondStates`（`computeBondState` 的产物）、
 *   `bond.condition.count`（激活阈值）、`bond.desc` / `bond.effects[].desc`（配置表原文）。
 *   表现层**不自己拼**条件文案（铁律 #8）。
 */
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useGameStore } from '../stores/game'
import { arenaBondProgressList, bondProgressList, sortBondProgress, trioProgressList } from '../utils/team-view.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import ArchetypeLine from './ArchetypeLine.vue'
import TrioLine from './TrioLine.vue'
import { CHAIN_RULE } from '../../core/config/archetypes.ts'
import { TRIO_RULE } from '../../core/config/trios.ts'
import BondLine from './BondLine.vue'

const props = defineProps<{ arena?: boolean }>()
const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()

/** 羁绊进度（已激活排前面，其余按「还差得少的」排前面） */
const list = computed(() =>
  sortBondProgress(
    props.arena ? arenaBondProgressList(store.arenaBondStates) : bondProgressList(store.bondStates),
  ),
)

/** 已激活数 */
const activeCount = computed(() => list.value.filter((b) => b.active).length)

onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="team-bond-sheet">
      <div class="panel-title">
        <span>{{ arena ? '竞技羁绊' : '羁绊' }} · 已激活 {{ activeCount }} / {{ list.length }}</span>
        <button class="btn btn-sm btn-ghost" data-testid="team-bond-close" @click="emit('close')">
          关闭
        </button>
      </div>

      <div class="sheet-body">
        <p v-if="arena" class="tiny muted">只在竞技场生效。数值是对局里的实际加成。</p>
        <template v-else>
          <p class="tiny muted">{{ CHAIN_RULE }}</p>
          <ArchetypeLine v-for="a in store.archetypes" :id="a.id" :key="a.id" :team="a" />
          <div class="panel-title trio-title"><span>群英合击</span></div>
          <p class="tiny muted">{{ TRIO_RULE }}</p>
          <TrioLine v-for="t in trioProgressList(store.save)" :key="t.trio.id" :progress="t" />
          <div class="panel-title trio-title"><span>搭档</span></div>
        </template>
        <p v-if="!arena" class="tiny muted">指定两人同时上阵且存活时可联动，每对每回合至多一次。</p>
        <div v-if="list.length === 0" class="empty">暂无羁绊</div>

        <BondLine v-for="b in list" :key="b.id" :bond="b" />
      </div>

      <!-- 底栏：主操作固定在这里（不会被内容顶出可视区） -->
      <div class="sheet-foot">
        <button class="btn btn-sm btn-primary" style="flex: 1" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>
