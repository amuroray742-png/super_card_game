<script setup lang="ts">
/**
 * 一条羁绊：激活状态、条件、效果、还差几人，指定搭档另写双方持有与上阵情况。
 *
 * 羁绊抽屉（主线与竞技）和英灵详情页共用这一份，避免同一条羁绊在两处写得不一样。
 * 内容一律取自 `team-view.ts` 的羁绊进度。
 */
import { PARTNERS } from '../../core/config/partners.ts'
import { getHero } from '../../core/config/heroes/index.ts'
import { useGameStore } from '../stores/game'
import type { BondProgress } from '../utils/team-view.ts'

defineProps<{ bond: BondProgress }>()

const store = useGameStore()
const members = new Map(PARTNERS.map((pair) => [pair.id, pair.members]))

function memberStatus(id: string) {
  if (store.save.team.slots.includes(id)) return '已上阵'
  return store.save.heroes[id] ? '已持有，待上阵' : '未持有'
}
</script>

<template>
  <div class="bond-line" :class="{ dim: !bond.active }" data-testid="bond-line">
    <div class="row-between">
      <b>{{ bond.name }}</b>
      <span class="tag" :class="bond.active ? 'tag-sr' : ''" :data-testid="`team-bond-progress-${bond.id}`">
        {{ bond.active ? '已激活' : `${bond.count} / ${bond.need}` }}
      </span>
    </div>
    <div class="tiny muted" style="margin-top: 3px">{{ bond.desc }}</div>
    <div v-if="members.has(bond.id)" class="tiny muted"><span v-for="id in members.get(bond.id)" :key="id">{{ getHero(id).name }} · {{ memberStatus(id) }}　</span></div>
    <div v-for="(e, i) in bond.effects" :key="i" class="tiny effect">· {{ e }}</div>
    <div v-if="!bond.active" class="tiny bond-missing">{{ bond.missingText }}</div>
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
