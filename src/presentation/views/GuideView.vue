<script setup lang="ts">
/** 引导回看：开场三步、开场影片和各处引导的故事。只查阅，不推进进度。 */
import { computed, ref } from 'vue'
import OpeningFilm from '../components/OpeningFilm.vue'
import { OPENING_DURATION_SECONDS, OPENING_TITLE } from '../utils/opening-preview.ts'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { TUTORIAL_MODULES, TUTORIAL_OPENING_STEPS } from '../../core/config/tutorial.ts'
import { moduleProgressOf, openingStepOf } from '../../core/systems/tutorial.ts'

const store = useGameStore()
const router = useRouter()
const replay = ref(false)

/** 当前开场步骤（4 = 开场已完成） */
const step = computed(() => openingStepOf(store.save))

/** openingStep 是当前该做的那一步，所以第 i 步（从 0 起）做完时它至少是 i + 2 */
function doneOf(index: number): boolean {
  return step.value >= index + 2
}

/** 当前该做的一步（开场已完成 ⇒ null） */
const currentStep = computed(() => {
  if (step.value >= 4) return null
  return TUTORIAL_OPENING_STEPS.find((s) => s.step === step.value) ?? null
})

function goto(routeName: string) {
  void router.push({ name: routeName })
}

function replayFilm() {
  // 新号通过回看页直链进入时，手动播放也消费这次建档的播放请求。
  store.openingFilmPending = false
  replay.value = true
}
</script>

<template>
  <div class="page">
    <div class="page-title">新手引导</div>
    <button class="btn btn-block btn-ghost film-link" data-testid="opening-replay" @click="replayFilm">
      ▶　回看开场《{{ OPENING_TITLE }}》 · {{ OPENING_DURATION_SECONDS }} 秒
    </button>
    <OpeningFilm v-if="replay" replay @finish="replay = false" />

    <section class="panel">
      <p class="guide-now">{{ currentStep ? `下一步：${currentStep.title}` : '开场已完成' }}</p>
      <button
        v-if="currentStep"
        class="btn btn-primary btn-block"
        style="margin-top: 10px"
        data-testid="guide-current-go"
        @click="goto(currentStep.route)"
      >
        {{ currentStep.actionLabel }}
      </button>
    </section>

    <section
      v-for="(s, i) in TUTORIAL_OPENING_STEPS"
      :key="s.step"
      class="panel guide-step"
      :class="{ done: doneOf(i) }"
      :data-testid="`guide-step-${s.step}`"
    >
      <div class="row-between">
        <b class="guide-step-title">{{ s.title }}</b>
        <span class="tiny muted">{{ doneOf(i) ? '已完成' : '未完成' }}</span>
      </div>
      <p class="guide-narrative">{{ s.narrative }}</p>
    </section>

    <section class="panel" data-testid="guide-notes">
      <div class="panel-title">营地手记</div>
      <div v-for="m in TUTORIAL_MODULES" :key="m.id" class="guide-note" :class="{ done: moduleProgressOf(store.save, m.id).done }">
        <b>{{ m.title }}</b>
        <p>{{ m.narrative }}</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.film-link { margin-bottom: 10px; color: var(--c-gold-2); }
.guide-now { margin: 0; font-size: 14px; }
.guide-step, .guide-note { opacity: 0.62; }
.guide-step.done, .guide-note.done { opacity: 1; }
.guide-step-title, .guide-note b { color: var(--c-gold-2); font-size: 15px; }
.guide-narrative, .guide-note p { margin: 6px 0 0; font-size: 14px; line-height: 1.7; }
.guide-note + .guide-note { margin-top: 14px; }
</style>
