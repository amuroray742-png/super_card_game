<script setup lang="ts">
/** 一个流派的规则与名单。传 hero 时只写这名队员的分工和能配合的人，否则写当前队伍的进度。 */
import { computed } from 'vue'
import { ARCHETYPES } from '../../core/config/archetypes.ts'
import type { ArchetypeId } from '../../core/model/types.ts'
import type { TeamArchetype } from '../../core/systems/archetype.ts'
import { useGameStore } from '../stores/game'
import { archetypeMembers, archetypeNeed, type ArchetypeRole } from '../utils/team-view.ts'

const props = defineProps<{ id: ArchetypeId; hero?: ArchetypeRole; team?: TeamArchetype }>()
const store = useGameStore()
const def = computed(() => ARCHETYPES[props.id])
const groups = computed(() => {
  const maker = { role: 'maker' as const, title: '制造者', text: def.value.make }
  const user = { role: 'user' as const, title: '利用者', text: def.value.use }
  // 英灵页只列对面的人，自己这一侧帮不上忙
  const shown = props.hero === 'maker' ? [user] : props.hero === 'user' ? [maker] : [maker, user]
  return shown.map((g) => ({ ...g, members: archetypeMembers(store.save, props.id, g.role) }))
})
const status = computed(() =>
  props.hero ? (props.hero === 'maker' ? '制造者' : '利用者') : props.team && archetypeNeed(props.team),
)
const own = computed(() => (props.hero === 'maker' ? def.value.make : def.value.use))
</script>

<template>
  <div class="archetype" :data-testid="`archetype-${id}`">
    <div class="row-between">
      <b>{{ def.name }}流</b>
      <span class="tag" :class="{ 'tag-sr': hero || team?.formed }" data-testid="archetype-status">{{ status }}</span>
    </div>
    <p v-if="hero" class="tiny">{{ own }}</p>
    <div v-for="g in groups" :key="g.role" class="tiny group">
      <template v-if="hero">能配合的{{ g.title }}：</template>
      <template v-else><b>{{ g.title }}</b> {{ g.text }}</template>
      <div class="members">
        <span v-for="m in g.members" :key="m.id" :class="m.state" :data-member="m.id">{{ m.name }}</span>
      </div>
    </div>
    <p class="tiny muted legend"><span class="team">金色</span>已上阵，<span class="owned">白色</span>已持有，灰色未持有</p>
  </div>
</template>

<style scoped>
.archetype {
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
}
.archetype p {
  margin: 4px 0;
  color: var(--c-text-dim);
}
.group {
  margin-top: 6px;
  line-height: 1.6;
}
.members {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  color: var(--c-text-mute);
}
.team {
  color: var(--c-gold-2);
  font-weight: 700;
}
.owned {
  color: var(--c-text);
}
</style>
