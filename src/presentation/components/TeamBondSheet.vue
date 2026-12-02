<script setup lang="ts">
/**
 * 阵位页的**羁绊抽屉**（阵位页交互优化 v16）。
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
import { PARTNERS } from '../../core/config/partners.ts'
import { getHero } from '../../core/config/heroes/index.ts'
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useGameStore } from '../stores/game'
import { bondProgressList, sortBondProgress } from '../utils/team-view.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'

const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()

/** 羁绊进度（已激活排前面，其余按「还差得少的」排前面） */
const list = computed(() => sortBondProgress(bondProgressList(store.bondStates)))

/** 已激活数 */
function memberStatus(id: string) {
  if (store.save.team.slots.includes(id)) return '已上阵'
  return store.save.heroes[id] ? '已持有，待上阵' : '未持有'
}
const members = new Map(PARTNERS.map(pair => [pair.id, pair.members]))
const activeCount = computed(() => list.value.filter((b) => b.active).length)

onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="team-bond-sheet">
      <div class="panel-title">
        <span>羁绊 · 已激活 {{ activeCount }} / {{ list.length }}</span>
        <button class="btn btn-sm btn-ghost" data-testid="team-bond-close" @click="emit('close')">
          关闭
        </button>
      </div>

      <div class="sheet-body">
        <p class="tiny muted">指定两人同时上阵且存活时可联动，每对每回合至多一次。</p>
        <div v-if="list.length === 0" class="empty">暂无羁绊</div>

        <div v-for="b in list" :key="b.id" class="bond-line" :class="{ dim: !b.active }">
          <div class="row-between">
            <b>{{ b.name }}</b>
            <span class="tag" :class="b.active ? 'tag-sr' : ''" :data-testid="`team-bond-progress-${b.id}`">
              {{ b.active ? '已激活' : `${b.count} / ${b.need}` }}
            </span>
          </div>
          <div class="tiny muted" style="margin-top: 3px">{{ b.desc }}</div>
          <div class="tiny muted"><span v-for="id in members.get(b.id)" :key="id">{{ getHero(id).name }} · {{ memberStatus(id) }}　</span></div>
          <div v-for="(e, i) in b.effects" :key="i" class="tiny effect">· {{ e }}</div>
          <div v-if="!b.active" class="tiny bond-missing">还差 {{ b.missing }} 位上阵</div>
        </div>
      </div>

      <!-- 底栏：主操作固定在这里（不会被内容顶出可视区） -->
      <div class="sheet-foot">
        <button class="btn btn-sm btn-primary" style="flex: 1" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bond-line {
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
}

.bond-line:last-child {
  border-bottom: none;
}

.bond-line.dim b {
  color: var(--c-text-dim);
}

.effect {
  color: var(--c-text-mute);
  margin-top: 2px;
}

.bond-missing {
  margin-top: 4px;
  color: var(--c-gold-2);
}
</style>
