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
import {
  defaultTacticFor,
  isCustomTactic,
  resolveTacticPrefs,
  tacticOptionsFor,
  type TacticOption,
} from '../../core/config/tactics.ts'
import { buildTeam, teamPowerOfSlots } from '../../core/systems/derive.ts'
import { TEAM_SIZE } from '../../core/systems/team.ts'
import type { TacticPrefs } from '../../core/model/types.ts'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock.ts'
import { formatNumber } from '../utils/format'
import { useGuideModule } from '../utils/useGuideModule'
import { useGuideRestriction } from '../utils/useGuideRestriction'

const emit = defineEmits<{ (e: 'close'): void }>()

const store = useGameStore()

// ⚠ 「战术偏好」教学**在这个抽屉里**（不在阵位页主屏）：
//   抽屉开 ⇒ 承载这条教学；抽屉关 ⇒ 自动不承载（`useGuideModule` 随卸载清理）。
useGuideModule('tactic_prefs')

/**
 * ⚠ **编队预设教学未完成时，应用的入口被挡住**（细化稿 §6.4 第 3 条）：
 *   **保存本身不受限** —— 保存正是要教的动作；
 *   应用 / 删除（会动到已有阵容）先不给（置灰 + 一句解释）。
 * ⚠ 服务端动作 `team.applyPreset` / `team.removePreset` 也一并被 core 拒收。
 */
const presetApplyLock = useGuideRestriction('team.preset.apply')
const presetDeleteLock = useGuideRestriction('team.preset.delete')

/**
 * ⚠ **已自定义的战术偏好在教学完成前不许再改**（细化稿 §6.4 第 4 条）：
 *   「战术偏好」这条教的是**改一次**（改完即完成），
 *   改完还继续在同一名队员上反复调，会让玩家以为这个开关有别的讲究。
 *
 * ⚠ **只挡「已经自定义过」的那几行**：没改过的行照常能点（那是教学动作本身）。
 */
const tacticEditLock = useGuideRestriction('tactic.customEdit')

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

// ─────────────────────────── 战术偏好（战斗重设计 §6） ───────────────────────────

/**
 * 当前编队里**用得上偏好开关**的英灵。
 *
 * ⚠ 「用得上」由 core 的 `tacticOptionsFor` 判定（有没有群攻 / 控制技），
 *   表现层不自己看技能表（铁律 #3）。
 */
const tacticRows = computed(() =>
  buildTeam(store.save)
    .map((hero) => {
      const options = tacticOptionsFor(hero.def)
      if (!options.some((o) => o.available)) return null
      const saved = store.save.team.tactics?.[hero.def.id]
      const effective = resolveTacticPrefs(hero.def, saved)
      return {
        heroId: hero.def.id,
        name: hero.def.name,
        options,
        effective,
        defaults: defaultTacticFor(hero.def),
        custom: isCustomTactic(hero.def, saved),
      }
    })
    .filter((row): row is NonNullable<typeof row> => row !== null),
)

/**
 * 一行战术偏好（**当前编队里用得上偏好开关**的队员）。
 *
 * ⚠ 单独起个类型：模板与拦截逻辑都要用它（`tacticBlocked(row)`）。
 */
interface TacticRow {
  heroId: string
  name: string
  options: TacticOption[]
  effective: TacticPrefs
  defaults: TacticPrefs
  custom: boolean
}

/**
 * 改一项偏好 ⇒ 走服务端动作 `team.setTactics`（铁律 #11：改存档一律走服务端）。
 *
 * ⚠ 这里提交的是**当前队伍的完整偏好表**（服务端按「在编」过滤），
 *   预设里的那份由 `team.savePreset` 时抓取快照。
 */
async function setTactic(
  heroId: string,
  key: 'aoe' | 'interrupt',
  value: string,
): Promise<void> {
  const current: Record<string, TacticPrefs> = { ...(store.save.team.tactics ?? {}) }
  const def = HERO_INDEX.get(heroId)
  if (!def) return
  const base = resolveTacticPrefs(def, current[heroId])
  const next: TacticPrefs = { ...base }
  if (key === 'aoe') next.aoe = value === 'atLeastTwo' ? 'atLeastTwo' : 'ready'
  else next.interrupt = value === 'on'
  current[heroId] = next
  const res = await store.setTactics(current)
  if (!res) store.notify('战术偏好保存失败', 'warn')
}

/**
 * **这一行的偏好开关此刻是否被教学挡住**。
 *
 * ⚠ **只挡「已经自定义过」的行**：没改过的行**必须**能点 ——
 *   「战术偏好」这条教学的完成动作**就是**改一项偏好，
 *   把开关全挡住 ⇒ 这条教学永远完不成（死路，铁律 #22）。
 *
 * ⚠ **置灰显示与拦截必须用同一个条件**：历史上这里显示层写着
 *   `restricted && row.custom`，拦截层却是**无条件** `guard()`
 *   ⇒ 教学把自己的完成动作挡住了（改不动偏好）。
 */
function tacticBlocked(row: TacticRow): boolean {
  return tacticEditLock.restricted.value && row.custom
}

/** 点群攻时机（被挡时只给一句解释，不静默拒绝） */
function pickAoe(row: TacticRow, value: string): void {
  if (tacticBlocked(row)) {
    tacticEditLock.guard()
    return
  }
  void setTactic(row.heroId, 'aoe', value)
}

/** 点「保留 / 不留控制技」 */
function pickInterrupt(row: TacticRow): void {
  if (tacticBlocked(row)) {
    tacticEditLock.guard()
    return
  }
  void setTactic(row.heroId, 'interrupt', row.effective.interrupt ? 'off' : 'on')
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
              :class="{ 'is-restricted': presetApplyLock.restricted.value }"
              :data-testid="`team-preset-apply-${p.id}`"
              :aria-disabled="presetApplyLock.restricted.value ? 'true' : undefined"
              @click="presetApplyLock.guard() || applyPreset(p.id)"
            >
              应用
            </button>
            <button
              class="btn btn-sm btn-danger"
              :class="{ 'is-restricted': presetDeleteLock.restricted.value }"
              :data-testid="`team-preset-delete-${p.id}`"
              :aria-disabled="presetDeleteLock.restricted.value ? 'true' : undefined"
              @click="presetDeleteLock.guard() || removePreset(p.id)"
            >
              删除
            </button>
          </div>
          <p v-if="presetApplyLock.restricted.value" class="guide-lock-hint">{{ presetApplyLock.hint }}</p>
        </div>

        <!--
          战术偏好（战斗重设计 §6）。
          ⚠ 这不是「预设」的一部分，而是**当前队伍**的施法决策项；
          预设里的那份由「保存当前编队」时抓快照（形状与 slots 同构）。
        -->
        <div class="panel-title" style="margin-top: 14px" data-testid="team-tactics">
          <span>战术偏好</span>
          <span class="tiny muted">影响自动战斗的施法取舍</span>
        </div>
        <p class="tiny muted" style="margin: 0 0 6px; line-height: 1.7">
          自动战斗按下面的偏好决定「群攻什么时候放」「要不要为打断留控制技」。
          未设置的项按<b>卡牌默认策略</b>开战。
        </p>
        <div v-if="tacticRows.length === 0" class="empty tiny" data-testid="team-tactics-empty">
          当前编队没有可调整的战术偏好
        </div>
        <div
          v-for="row in tacticRows"
          :key="row.heroId"
          class="tactic-item"
          :data-testid="`team-tactic-${row.heroId}`"
        >
          <div class="row-between">
            <b>{{ row.name }}</b>
            <span v-if="row.custom" class="tag tag-sr">已自定义</span>
          </div>
          <p v-if="tacticBlocked(row)" class="guide-lock-hint">
            {{ tacticEditLock.hint }}
          </p>

          <!--
            ⚠ `v-for` + `v-if` 同元素时 v-if 优先级更高（opt 未定义）⇒ 用 template 包一层。
            「这张卡用不上这个开关」时整行不渲染（判定在 core 的 tacticOptionsFor）。
          -->
          <template v-for="opt in row.options" :key="opt.key">
            <div v-if="opt.available" class="tactic-opt">
              <span class="tiny muted opt-label">{{ opt.label }}</span>
              <!-- 群攻时机：两个取值 -->
              <span v-if="opt.key === 'aoe'" class="chip-row">
                <button
                  v-for="c in opt.choices"
                  :key="c.value"
                  class="chip tiny"
                  :class="{ on: row.effective.aoe === c.value, 'is-restricted': tacticBlocked(row) }"
                  :data-testid="`team-tactic-${row.heroId}-aoe-${c.value}`"
                  :aria-disabled="tacticBlocked(row) ? 'true' : undefined"
                  @click="pickAoe(row, c.value)"
                >
                  {{ c.label }}
                </button>
              </span>
              <!-- 打断预留：开关 -->
              <button
                v-else
                class="chip tiny"
                :class="{ on: row.effective.interrupt, 'is-restricted': tacticBlocked(row) }"
                :data-testid="`team-tactic-${row.heroId}-interrupt`"
                :aria-disabled="tacticBlocked(row) ? 'true' : undefined"
                @click="pickInterrupt(row)"
              >
                {{ row.effective.interrupt ? '保留' : '不留' }}
              </button>
            </div>
          </template>

          <!-- 默认口径写清楚，玩家才知道「不改」是什么样 -->
          <div class="tiny muted" style="margin-top: 3px">
            默认：{{ row.defaults.aoe === 'atLeastTwo' ? '至少两名敌人时放' : '就绪即放' }} ·
            {{ row.defaults.interrupt ? '保留控制技' : '不留控制技' }}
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

/* 战术偏好 */
.tactic-item {
  padding: 9px 0;
  border-bottom: 1px solid var(--c-line);
}

.tactic-item:last-child {
  border-bottom: none;
}

.tactic-opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
}

.opt-label {
  flex: 0 0 auto;
}
</style>
