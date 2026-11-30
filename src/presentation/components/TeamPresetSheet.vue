<script setup lang="ts">
/**
 * 阵位页的**预设编队抽屉**（阵位页交互优化 v16）。
 *
 * ## 为什么收进抽屉
 *
 * 旧版的预设编队是页面上的一块面板（输入框 + 一条条只有「N/6 槽」的行），
 * 占了半屏，却什么信息都没给 —— 看不到**是谁**、**战力多少**。
 *
 * ## 口径
 *
 * ⚠ 预设的战力取 core 的 `teamPowerOfSlots(save, preset.slots)`
 *   （羁绊按**该预设自己的阵容**算，不是当前编队的羁绊）。
 * ⚠ 成员摘要取 core 的 `HeroDef.name`（表现层不自己拼名字）。
 * ⚠ 应用 / 保存 / 删除一律走服务端动作（`team.applyPreset` / `team.savePreset` /
 *   `team.removePreset`）—— 客户端**不直接改** `store.save.team.presets`（铁律 #11 / #29）。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useGameStore } from '../stores/game'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import { teamPowerOfSlots } from '../../core/systems/derive.ts'
import { TEAM_SIZE } from '../../core/systems/team.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { formatNumber } from '../utils/format'

const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()

/** 新预设的名称 */
const presetName = ref('')

/** 预设列表（附战力与成员摘要） */
const presets = computed(() =>
  store.save.team.presets.map((p) => {
    const filled = p.slots.filter(Boolean).length
    const names = p.slots.map((id) => (id ? (HERO_INDEX.get(id)?.name ?? '未知') : '空'))
    return {
      id: p.id,
      name: p.name,
      filled,
      power: teamPowerOfSlots(store.save, p.slots),
      summary: names.join(' · '),
    }
  }),
)

/** 保存当前编队为预设 */
async function savePreset(): Promise<void> {
  const name = presetName.value.trim()
  if (!name) {
    store.notify('请先填写预设名称', 'warn')
    return
  }
  const res = await store.savePreset(name)
  if (res) {
    presetName.value = ''
    store.notify('编队已保存', 'ok')
  }
}

/** 应用预设 */
async function applyPreset(id: string): Promise<void> {
  const res = await store.applyPreset(id)
  if (res) {
    store.notify('已应用预设', 'ok')
    emit('close')
  }
}

/** 删除预设 */
async function removePreset(id: string): Promise<void> {
  const res = await store.removePreset(id)
  if (res) store.notify('预设已删除', 'ok')
}

onMounted(() => lockBodyScroll())
onBeforeUnmount(() => unlockBodyScroll())
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet-col" data-testid="team-preset-sheet">
      <div class="panel-title">
        <span>预设编队 · {{ presets.length }} 套</span>
        <button class="btn btn-sm btn-ghost" data-testid="team-preset-close" @click="emit('close')">
          关闭
        </button>
      </div>

      <div class="sheet-body">
        <div v-if="presets.length === 0" class="empty">尚未保存预设编队</div>

        <div v-for="p in presets" :key="p.id" class="preset-item" :data-testid="`team-preset-${p.id}`">
          <div class="row-between">
            <b>{{ p.name }}</b>
            <span class="tiny muted">{{ p.filled }} / {{ TEAM_SIZE }} 槽</span>
          </div>
          <div class="tiny muted" style="margin-top: 3px">
            战力 {{ formatNumber(p.power) }}
          </div>
          <div class="tiny muted preset-summary">{{ p.summary }}</div>
          <div class="row" style="gap: 6px; margin-top: 8px">
            <button
              class="btn btn-sm btn-primary"
              :data-testid="`team-preset-apply-${p.id}`"
              @click="applyPreset(p.id)"
            >
              应用
            </button>
            <button
              class="btn btn-sm btn-danger"
              :data-testid="`team-preset-delete-${p.id}`"
              @click="removePreset(p.id)"
            >
              删除
            </button>
          </div>
        </div>
      </div>

      <!-- 底栏：主操作固定在这里（不会被内容顶出可视区） -->
      <div class="sheet-foot">
        <input
          v-model="presetName"
          class="preset-input"
          placeholder="预设名称"
          data-testid="team-preset-name"
        />
        <button class="btn btn-sm btn-primary" data-testid="team-preset-save" @click="savePreset">
          保存当前编队
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.preset-item {
  padding: 10px 0;
  border-bottom: 1px solid var(--c-line);
}

.preset-item:last-child {
  border-bottom: none;
}

.preset-summary {
  margin-top: 3px;
  word-break: break-all;
}

.preset-input {
  flex: 1 1 auto;
  min-width: 0;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--c-line);
  background: var(--c-bg-2);
  outline: none;
  font-size: 13px;
}

.preset-input:focus {
  border-color: var(--c-line-2);
}
</style>
