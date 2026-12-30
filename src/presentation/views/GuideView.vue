<script setup lang="ts">
/**
 * 新手引导的**回看页**。
 *
 * ⚠ **不再是进度真相源**（铁律 #11：只有服务端能写存档）：
 *   进度一律读服务端存档里的 `save.tutorial.openingStep`；
 *   本页**没有**「下一步 / 开始游戏」这类会改状态的按钮 ——
 *   教学只能由真实的业务动作推进。
 *
 * ⚠ 文案一律取 `core/config/tutorial.ts`（**唯一一份**，细化稿 §8.3）。
 */
import { computed, ref } from 'vue'
import OpeningFilm from '../components/OpeningFilm.vue'
import { OPENING_DURATION_SECONDS, OPENING_TITLE } from '../utils/opening-preview.ts'
import { useRouter } from 'vue-router'
import { useGameStore } from '../stores/game'
import { TUTORIAL_OPENING_STEPS } from '../../core/config/tutorial.ts'
import { openingStepOf } from '../../core/systems/tutorial.ts'

const store = useGameStore()
const router = useRouter()
const replay = ref(false)

/** 当前开场步骤（4 = 开场已完成） */
const step = computed(() => openingStepOf(store.save))

/**
 * 每一步是否已经走完。
 *
 * ⚠ **口径**：`openingStep` 是「**当前**该做的那一步」（1 = 还在第 1 步）。
 *   所以第 i 步（i 从 0 起）走完的条件是 `openingStep >= i + 2`
 *   —— 站在第 1 步时，第 1 步**还没**完成。
 */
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
      <p class="tiny muted" style="margin: 0; line-height: 1.8">
        开场三步：招募 → 编队 → 打通营地外沿。每一步都由实际的操作推进，这里只是回看。
      </p>
      <p v-if="currentStep" class="tiny" style="margin: 8px 0 0; line-height: 1.8">
        当前进度：<b>{{ currentStep.title }}</b>
      </p>
      <p v-else class="tiny ok-text" style="margin: 8px 0 0; line-height: 1.8">
        开场已完成，常规功能全部开放。
      </p>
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
      <p class="tiny muted" style="margin: 0; line-height: 1.8">{{ s.instruction }}</p>
    </section>
  </div>
</template>

<style scoped>
.film-link { margin-bottom: 10px; color: var(--c-gold-2); }
.guide-step {
  opacity: 0.62;
}

.guide-step.done {
  opacity: 1;
}

.guide-step-title {
  color: var(--c-gold-2);
  font-size: 15px;
}

.guide-narrative {
  margin: 8px 0 6px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--c-text);
}
</style>
