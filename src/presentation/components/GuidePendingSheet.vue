<script setup lang="ts">
/** 未完成的引导清单，从设置页打开。引导只在对应页面出现，长期不去的页面从这里找回来。 */
import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useGuideStore, type ActiveGuide } from '../stores/guide'
import { guideEntryTarget } from '../utils/guide-entry'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'

const store = useGameStore()
const guide = useGuideStore()
const router = useRouter()
const emit = defineEmits<{ (e: 'close'): void }>()

function goto(target: ActiveGuide): void {
  guide.focus(target.id)
  emit('close')
  void router.push(guideEntryTarget(target, store.ownedHeroes[0]?.id))
}

onMounted(lockBodyScroll)
onBeforeUnmount(unlockBodyScroll)
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="guide-pending-sheet">
      <div class="panel-title">未完成的引导</div>
      <div class="sheet-body">
        <button
          v-for="m in guide.modules"
          :key="m.id"
          class="pending-row"
          :data-testid="`guide-pending-item-${m.id}`"
          @click="goto(m)"
        >
          <span>
            <b>{{ m.title }}</b>
            <span class="muted">{{ m.instruction }}</span>
          </span>
          <i>›</i>
        </button>
        <p v-if="guide.modules.length === 0" class="muted">引导都做完了</p>
      </div>
      <div class="sheet-foot">
        <button class="btn btn-sm btn-ghost" data-testid="guide-pending-close" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pending-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 52px;
  text-align: left;
  border-bottom: 1px solid var(--c-line);
}

.pending-row b,
.pending-row .muted {
  display: block;
  font-size: 14px;
  line-height: 1.5;
}

.pending-row i {
  font-style: normal;
  font-size: 18px;
  color: var(--c-text-dim);
}
</style>
