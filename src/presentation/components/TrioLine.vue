<script setup lang="ts">
/** 一组群英合击的效果和名单，写明当前队伍还差几位。 */
import type { TrioProgress } from '../utils/team-view.ts'

defineProps<{ progress: TrioProgress }>()
</script>

<template>
  <div class="trio" :data-testid="`trio-${progress.trio.id}`">
    <div class="row-between">
      <b>{{ progress.trio.name }}</b>
      <span class="tag" :class="{ 'tag-sr': !progress.missing }" data-testid="trio-status">
        {{ progress.missing ? `还差 ${progress.missing} 位` : '已凑齐' }}
      </span>
    </div>
    <p class="tiny">{{ progress.trio.desc }}</p>
    <div class="tiny members">
      <span v-for="m in progress.members" :key="m.id" :class="m.state" :data-member="m.id">{{ m.name }}</span>
    </div>
  </div>
</template>

<style scoped>
.trio {
  padding: 8px 0;
  border-bottom: 1px solid var(--c-line);
}
.trio p {
  margin: 4px 0;
  line-height: 1.6;
  color: var(--c-text-dim);
}
.members {
  display: flex;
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
