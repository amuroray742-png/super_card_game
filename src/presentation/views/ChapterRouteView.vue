<script setup lang="ts">
/**
 * **路线图**（L2 二级页）：本章路线节点与「断水 / 已通水」状态。
 *
 * ## 它是什么
 *
 * 第一章「荒原之息」的路线上有若干节点，每个节点有「断水 / 已通水」两种状态：
 * 打开营地外沿的那条渠，第一股水流进村渠；章末夺回闸口，村子由断水变为已通水
 * （`artifacts/plan.md` §第一章）。
 *
 * ## 口径（全部来自 core，表现层不自己推导）
 *
 * - 节点与状态 → `deriveChapterNodes(clearedStage, chapterId)`（**唯一一份**，
 *   纯函数、不写存档）；表现层**不自己算**「哪些关卡首胜了」。
 * - 节点名 → core 的 `stageWords`（经 `chapterStageWords` 只读访问器），
 *   章末节点名与提示句 → `core/config/chapter-map.ts`。
 * - 状态名（「断水 / 已通水」）→ `CHAPTER_NODE_FLOW_LABELS`（唯一一份）。
 *
 * ⚠ **本章之外没有路线图**：节点表目前只登记了首章（每章一张表的结构留口），
 *   第 2 章起没有表 ⇒ 页面显示「这一章的路线还没有画出来」，
 *   **不套用**首章那套水路语义。
 */
import { computed, ref } from 'vue'
import { useGameStore } from '../stores/game'
import {
  CHAPTER_NODE_FLOW_LABELS,
  CHAPTER_NODE_FLOW_NOTES,
  CHAPTER_NODE_TABLES,
  type ChapterNodeFlow,
} from '../../core/config/chapter-map.ts'
import { CHAPTERS, getStage } from '../../core/config/stages.ts'
import { deriveChapterNodes } from '../../core/systems/chapter-nodes.ts'

const store = useGameStore()

/** 画了路线图的章节（现在只有首章；将来加章 = 只加配置） */
const drawnChapters = computed(() =>
  Object.keys(CHAPTER_NODE_TABLES)
    .map(Number)
    .sort((a, b) => a - b),
)

/** 玩家当前所在的章（主线已通关到哪一关 ⇒ 哪一章） */
const currentChapterId = computed(() => {
  const cleared = store.clearedStage
  const chapterOfCleared = cleared > 0 ? getStage(cleared).chapter : 1
  if (drawnChapters.value.includes(chapterOfCleared)) return chapterOfCleared
  // 当前章没有路线图 ⇒ 退回**最近画过路线的一章**（不给玩家看空页）
  const candidates = drawnChapters.value.filter((c) => c <= chapterOfCleared)
  return candidates.length > 0 ? candidates[candidates.length - 1] : chapterOfCleared
})

/** 玩家手动切过的章节（`null` = 跟随当前章） */
const pickedChapter = ref<number | null>(null)

/** 当前展示的章节 */
const chapterId = computed(() => pickedChapter.value ?? currentChapterId.value)

/** 本章节点与状态（core 推导） */
const nodes = computed(() => deriveChapterNodes(store.clearedStage, chapterId.value))

/** 已通水的节点数 */
const flowingCount = computed(() => nodes.value.filter((n) => n.state === 'flowing').length)

/** 本章信息（章名 / 章首短文，走 core 配置表） */
const chapter = computed(() => CHAPTERS.find((c) => c.id === chapterId.value))

/** 状态名（唯一一份） */
function flowLabel(state: ChapterNodeFlow): string {
  return CHAPTER_NODE_FLOW_LABELS[state]
}

/** 状态说明句（唯一一份；面板顶部的图例用） */
function flowNote(state: ChapterNodeFlow): string {
  return CHAPTER_NODE_FLOW_NOTES[state]
}
</script>

<template>
  <div class="page">
    <div class="page-title">路线图</div>

    <!-- 章节切换（只列画了路线图的章节；目前只有首章 ⇒ 只有一个时不显示） -->
    <div v-if="drawnChapters.length > 1" class="chip-row" style="margin-bottom: 10px">
      <button
        v-for="c in drawnChapters"
        :key="c"
        class="chip"
        :class="{ on: c === chapterId }"
        :data-testid="`chapter-route-chip-${c}`"
        @click="pickedChapter = c"
      >
        第 {{ c }} 章
      </button>
    </div>

    <section class="panel">
      <div class="panel-title">
        <span>第 {{ chapterId }} 章 · {{ chapter?.name ?? '—' }}</span>
        <span class="tiny muted" data-testid="chapter-route-progress">
          已通水 {{ flowingCount }} / {{ nodes.length }}
        </span>
      </div>

      <p class="tiny muted" style="margin: 0 0 4px">{{ chapter?.intro }}</p>

      <!-- 状态图例（唯一一份）+ 规则句：两种状态各一句，不在 11 行里重复 -->
      <p class="tiny muted legend">
        {{ flowLabel('dry') }}＝{{ flowNote('dry') }} · {{ flowLabel('flowing') }}＝{{ flowNote('flowing') }}<br />
        每个节点首胜才通水。
      </p>

      <!-- 本期只登记了首章的节点表 ⇒ 其他章不套用「断水 / 已通水」语义 -->
      <div v-if="nodes.length === 0" class="tiny muted" data-testid="chapter-route-empty">
        这一章的路线还没有画出来
      </div>

      <!-- 节点条：徽标 + 状态色（不出美术，用 CSS 画） -->
      <div
        v-for="node in nodes"
        :key="node.id"
        class="node-row"
        :data-testid="`chapter-route-node-${node.id}`"
        :data-state="node.state"
      >
        <span class="node-badge" :class="node.state"></span>
        <span class="node-name">{{ node.name }}</span>
        <span class="tiny muted">第 {{ node.stageIndex }} 关</span>
        <span class="node-state" :class="node.state">{{ flowLabel(node.state) }}</span>
        <!-- ⚠ 只有章末节点有专属说明句（路线节点的状态说明在图例里） -->
        <span v-if="node.note" class="tiny muted node-note">{{ node.note }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
/**
 * 状态图例（两种状态各一句）+ 规则句（**两行**）。
 *
 * ⚠ 面板顶部这两行是「断水 / 已通水」的唯一解释处 ⇒ 11 行节点里不再重复。
 */
.legend {
  margin: 0 0 2px;
}

/**
 * 节点行：**一行**放完（徽标 + 名称 + 关卡 + 状态）。
 *
 * ⚠ **为什么压成一行**：11 个节点要一屏放得下（360×640 的内容区只有 534px）
 *   ⇒ 逐行两行的话会溢出 288px（量测实测过）。
 *   章末节点那句专属说明另起一行（只有 1 个节点 ⇒ 只多 16px）。
 */
.node-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  padding: 3px 0;
  border-bottom: 1px solid var(--c-line);
}

.node-row:last-child {
  border-bottom: none;
}

/** 状态徽标（不出美术，CSS 画） */
.node-badge {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid var(--c-line-2);
  background: var(--c-bg-2);
  flex: none;
}

.node-badge.flowing {
  border-color: var(--c-green);
  background: var(--c-green);
  box-shadow: 0 0 6px rgba(82, 190, 128, 0.45);
}

.node-name {
  font-size: 12px;
  color: var(--c-text);
  font-weight: 600;
}

/** 状态名（断水 / 已通水） */
.node-state {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--c-line-2);
  color: var(--c-text-dim);
  white-space: nowrap;
  margin-left: auto;
}

.node-state.flowing {
  color: var(--c-green);
  border-color: #3d6b4f;
}

/** 章末节点的专属说明句（另起一行） */
.node-note {
  flex-basis: 100%;
}
</style>
