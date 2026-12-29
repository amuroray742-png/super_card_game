<script setup lang="ts">
/**
 * 战斗回放共用播放器。闸口样板使用立体地形和像素角色，其余场次沿用头像演出。
 *
 * 只负责「把 core 产出的事件流画出来」，不做任何规则计算——
 * 战斗结果完全由 core/systems/battle.ts 决定，渲染层不参与判定。
 *
 * ⚠ 画面是**时间的纯函数**：所有状态都由 `battle-timeline.ts` 按时刻 t 推导，
 *   不做增量累积。因此倍速只是时间缩放、跳回合直接设 t、重播清零，
 *   不会出现「快进后血条对不上」。
 *
 * ⚠ 站位 / 出场回合 / 职业 / 五行 / 是否 BOSS 全部来自 core 的名册，
 *   表现层不得自行推导（AGENTS.md 铁律 #8 / #16）。
 */
import { ref, watch, computed, onMounted, onBeforeUnmount, nextTick, shallowRef, toRaw } from 'vue'
import type { BattleResult, BattleUnitRosterEntry, CloseupMode } from '../../core/model/types.ts'
import { BATTLE } from '../../core/config/economy.ts'
import { advanceGateTime, canShowGate } from '../utils/gate-director'
import { GateAudio, outcomeAt } from '../utils/gate-audio'
import { battleMuted, holdMusic, playMusic, releaseMusic, stopMusic, toggleBattleMuted, unlockBattleSound } from '../utils/battle-sound'
import { bgmTrack } from '../../core/config/audio.ts'
import GameIcon from './GameIcon.vue'
import { prepareGate, limitedMemory } from '../utils/gate-scene'
import { lockBodyScroll, unlockBodyScroll } from '../utils/scroll-lock'
import { portraitPath, enemyArtPath, AVATAR_CROP, duelField } from '../../core/config/art.ts'
import { duelThemes } from '../utils/gate-duel'
import {
  buildTimeline,
  gateTimeline,
  projectState,
  collectEffects,
  tweenedHp,
  type BattleTimeline,
  type BattleEffect,
  type BattleState,
} from '../utils/battle-timeline.ts'
import {
  BATTLE_LAYOUT,
  chargePipXs,
  floatBaseY,
  unitPosition,
} from '../utils/battle-layout.ts'
import BattleLogPanel from './BattleLogPanel.vue'
import { ultimateClip } from '../utils/ultimate-clip.ts'
import { keepScreenAwake } from '../../platform/screen-awake.ts'

const props = defineProps<{
  battle: BattleResult | null
  /** 播放倍速（1 / 2 / 4 / 8） */
  speed?: number
  /** 当前章节（决定战场氛围色，1 起） */
  chapter?: number
  /** 「跳过演出」：开启时直接出结算 */
  skipAnim?: boolean
  stageId?: number | string
  squadNumber?: number
  /** 挑战页已有全屏覆盖层，保留在层内，预览窗口和试映才需要移到 body。 */
  inChallenge?: boolean
  closeup?: CloseupMode
  /** 专项试映定位到本场首次终结技或合击前。正常预览和挑战从开场播放。 */
  startAt?: 'ultimate' | 'trio'
  /** 名册里的单人试映只播放这一段。 */
  previewActor?: string
  sfx?: boolean
  music?: boolean
}>()

const emit = defineEmits<{
  /** 演出播完（或被跳过） */
  (e: 'finished'): void
  (e: 'restarted'): void
  (e: 'close'): void
  /** 玩家改了倍速（由页面写回存档 settings.speed） */
  (e: 'speed-change', value: number): void
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const ctx = ref<CanvasRenderingContext2D | null>(null)
const playing = ref(false)
const timeMs = ref(0)
const timeline = shallowRef<BattleTimeline | null>(null)
const terrain = ref<HTMLCanvasElement | null>(null)
const audio = new GateAudio()
const failed = ref(false)
const loading = ref(false)
const logOpen = ref(false)
const quality = ref('loading')
const gate = computed(() => !failed.value && canShowGate(props.stageId, props.battle?.roster ?? []))
const immersive = computed(() => gate.value && !!timeline.value && timeMs.value < timeline.value.duration)
let scene: Awaited<ReturnType<typeof prepareGate>> | undefined
let mounted = false

const clip = computed(() => props.previewActor && timeline.value ? ultimateClip(timeline.value, props.previewActor) : null)
function startTime() {
  if (clip.value) return clip.value.start
  const first = props.startAt && timeline.value?.events.find(({ entry: e }) => props.startAt === 'trio' ? e.trio : e.charge?.spent)
  return first ? Math.max(0, first.at - 360) : 0
}

async function prepare(tl: BattleTimeline) {
  await nextTick()
  if (!mounted || tl !== timeline.value || !terrain.value || !gate.value) return
  try {
    const ready = await prepareGate(tl, terrain.value, draw, props.closeup ?? 'first', props.stageId)
    if (!mounted || tl !== timeline.value) return ready.dispose()
    scene = ready
  } catch {
    // 资源加载失败时整场回落，仍能正常看战斗和结算。
    if (!mounted || tl !== timeline.value) return
    failed.value = true
    // 头像回放没有庆祝尾声，保留原先的结算时刻。
    if (tl.duel || tl.victoryAt !== undefined) {
      timeline.value = { ...tl, duration: tl.duel?.outro ?? tl.victoryAt!, victoryAt: undefined, duel: undefined }
    }
  }
  loading.value = false
  lastTs = 0
  await nextTick()
  handleResize()
}
/** 最近一次绘制时的战场状态（供 DOM 侧断言用，避免测试里重算一遍） */
const lastState = shallowRef<BattleState | null>(null)

/** 倍速档位（与 BATTLE.SPEED_OPTIONS 一致） */
const SPEEDS = BATTLE.SPEED_OPTIONS

const speed = computed(() => props.speed ?? 1)

// ─────────────────────────── 布局与配色 ───────────────────────────

/**
 * 头像半径 / 名牌 / 血条 / 行距等几何常量**全部来自 `battle-layout.ts`**（唯一口径）。
 *
 * ⚠ 那里同时提供了「不重叠」的可计算不变量，由 `tests/unit/battle-layout.test.ts` 守护：
 *   下一排的最上缘（BOSS 双环外缘）必须 ≥ 上一排的最下沿（名牌下沿）。
 *   历史教训：行距只按头像直径估算 → 上排血条被下排头像整个盖住。
 */
const UNIT_R = BATTLE_LAYOUT.unitRadius
/** 名牌基线相对头像的纵向偏移（**头像下方**） */
const NAME_DY = BATTLE_LAYOUT.nameDy
/** 血条相对头像的纵向偏移（紧贴头像下沿） */
const BAR_DY = BATTLE_LAYOUT.barDy
/** 血条宽度 */
const BAR_W = 48
/** 画布高度（CSS 用 `v-bind` 绑定，杜绝「常量改了 CSS 没改」的两套口径） */
const canvasHeight = BATTLE_LAYOUT.canvasHeight

/** 定位色标（沿用全局主题板，不另造花哨配色） */
const ROLE_COLOR: Record<string, string> = {
  猛将: '#c0392b',
  统帅: '#c8a951',
  谋士: '#4e8fa8',
  医者: '#52be80',
  器者: '#9fc6f0',
}

/** 五行色（对应 global.css 的 --e-*） */
const ELEMENT_COLOR: Record<string, string> = {
  金: '#d4b96a',
  木: '#6f9e5e',
  土: '#b08d57',
  水: '#5b9bc0',
  火: '#d9603b',
}

/** 各章战场氛围渐变（低饱和暗色，只做氛围，不画具体场景） */
const CHAPTER_BG: [string, string][] = [
  ['#1b1a16', '#121110'],
  ['#241d16', '#14100c'],
  ['#14212a', '#0d1418'],
  ['#1c1b2e', '#101020'],
  ['#16241a', '#0d1410'],
  ['#2a1710', '#160c09'],
  ['#18232b', '#0d1216'],
  ['#1e1a2b', '#12101a'],
  ['#101826', '#080d14'],
  ['#221a2e', '#120e1a'],
]

// ─────────────────────────── 立绘缓存 ───────────────────────────

/** 立绘图片缓存（模块级：换战斗不必重新下载） */
const imageCache = new Map<string, HTMLImageElement>()

function loadImage(src: string): HTMLImageElement | null {
  const cached = imageCache.get(src)
  if (cached) return cached.complete && cached.naturalWidth > 0 ? cached : null
  const img = new Image()
  img.onload = () => draw()
  img.src = src
  imageCache.set(src, img)
  return null
}

/** 单位立绘路径：英灵走卡面，敌人走占位头像（约定都在 core/config/art.ts） */
function artOf(unit: BattleUnitRosterEntry): string {
  return unit.side === 'ally' || unit.mirror ? portraitPath(unit.defId) : enemyArtPath(unit.defId)
}

// ─────────────────────────── 画布尺寸 ───────────────────────────

/**
 * 同步画布尺寸与设备像素比。
 *
 * ⚠ 顺序不能反：给 `el.width` / `el.height` 赋值会**重置 2D 上下文的变换矩阵**，
 * 所以 `setTransform` 必须在尺寸赋值**之后**、且 `ctx` 已拿到时执行。
 * 历史教训：原先 `onMounted` 里先调 `resize()`（此时 `ctx.value` 还是 null，
 * 变换没设上）才赋值 ctx → 高分屏上整个战斗场景被画进 2x 缓冲的左上角，
 * 整场战斗缩成一半大小挤在角落。
 */
function resize() {
  const el = canvas.value
  if (!el) return
  const c = ctx.value ?? el.getContext('2d')
  if (!c) return
  ctx.value = c
  const dpr = Math.min(gate.value && limitedMemory() ? 1.5 : 2, window.devicePixelRatio || 1)
  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const width = Math.max(1, Math.floor(rect.width * dpr))
  const height = Math.max(1, Math.floor(rect.height * dpr))
  if (el.width !== width) el.width = width
  if (el.height !== height) el.height = height
  // 尺寸赋值会重置变换，必须重新设置
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
}

// ─────────────────────────── 站位 ───────────────────────────

/**
 * 单位站位：每侧 3 行纵列 × 2 列纵深，**前排朝敌、后排在后**。
 *
 * ⚠ 必须用**真实编队槽位号**（core 名册给的 `slot`）：队伍会跳过空槽位，
 * 用「队伍里第几个」会把后排的人画到前排去（AGENTS.md 铁律 #16）。
 *
 * ⚠ 纵向几何（行距、名牌、血条位置）统一由 `battle-layout.ts` 给出，
 *   「相邻两排不重叠」由 `tests/unit/battle-layout.test.ts` 守护（铁律 #21）。
 */
function positionOf(unit: BattleUnitRosterEntry): { x: number; y: number } {
  const w = canvas.value?.clientWidth ?? 360
  const h = canvas.value?.clientHeight ?? canvasHeight
  return unitPosition(unit, w, h)
}

// ─────────────────────────── 绘制 ───────────────────────────

function draw() {
  const c = ctx.value
  const el = canvas.value
  const tl = timeline.value
  if (!c || !el || !tl) return
  const w = el.clientWidth
  const h = el.clientHeight
  const t = timeMs.value

  c.clearRect(0, 0, w, h)
  const state = projectState(tl, t)
  // 同一事件内血条和动作仍逐帧插值，DOM 上的名册、战报和蓄力无需重复刷新。
  if (lastState.value?.eventIndex !== state.eventIndex) lastState.value = state
  if (gate.value) {
    if (scene && w && h) {
      const frame = scene.draw(c,w,h,t,state,collectEffects(tl,t),props.closeup ?? 'first',speed.value,!!props.battle?.win)
      quality.value = frame.renderer
      if (el.dataset.camera !== frame.camera) el.dataset.camera = frame.camera
      if (frame.phase) {
        el.dataset.duel = frame.phase.kind
        el.dataset.duelProgress = frame.phase.p.toFixed(3)
      } else if (el.dataset.duel) {
        delete el.dataset.duel
        delete el.dataset.duelProgress
      }
      if (frame.camp) el.dataset.camp = frame.camp
      else delete el.dataset.camp
      if (frame.slow) el.dataset.slow = 'true'
      else delete el.dataset.slow
      if (frame.victory !== undefined) el.dataset.victory = frame.victory.toFixed(3)
      else delete el.dataset.victory
      if (frame.intro) el.dataset.intro = frame.intro
      else delete el.dataset.intro
      if (frame.impact) el.dataset.impact = frame.impact.kind
      else delete el.dataset.impact
      if (frame.weapon) el.dataset.weapon = frame.weapon
      else delete el.dataset.weapon
      if (frame.element) el.dataset.element = frame.element
      else delete el.dataset.element
      if (frame.conditions) el.dataset.conditions = frame.conditions
      else delete el.dataset.conditions
      if (frame.combo) el.dataset.combo = String(frame.combo)
      else delete el.dataset.combo
      if (frame.bond) el.dataset.bond = frame.bond
      else delete el.dataset.bond
      if (frame.blast) el.dataset.blast = frame.blast
      else delete el.dataset.blast
      if (frame.trio) el.dataset.trio = frame.trio
      else delete el.dataset.trio
      if (frame.duo) el.dataset.duo = 'true'
      else delete el.dataset.duo
      if (frame.boss) {
        el.dataset.bossPhase = frame.boss.phase
        el.dataset.bossProgress = String(frame.boss.p)
        el.dataset.enraged = String(frame.boss.enraged)
      } else {
        delete el.dataset.bossPhase
        delete el.dataset.bossProgress
        delete el.dataset.enraged
      }
    }
    return
  }

  // 背景：章节氛围渐变 + 地面分割 + 中央界线
  const bg = CHAPTER_BG[Math.min(CHAPTER_BG.length, Math.max(1, props.chapter ?? 1)) - 1]
  const grad = c.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, bg[0])
  grad.addColorStop(1, bg[1])
  c.fillStyle = grad
  c.fillRect(0, 0, w, h)

  c.strokeStyle = 'rgba(200,169,81,0.18)'
  c.lineWidth = 1
  c.beginPath()
  c.moveTo(w / 2, 0)
  c.lineTo(w / 2, h)
  c.stroke()

  const effects = collectEffects(tl, t)
  const impact = tl.events[state.eventIndex - 1]?.entry.impact

  // 单位
  for (const unit of tl.roster) {
    const us = state.units[unit.id]
    if (!us || !us.visible) continue
    const { x, y } = positionOf(unit)
    if (impact?.actual.includes(unit.id)) {
      c.fillStyle = 'rgba(225,166,58,0.32)'
      c.fillRect(x - UNIT_R - 4, y - UNIT_R - 4, UNIT_R * 2 + 8, UNIT_R * 2 + 8)
    }
    const alive = us.alive
    const isBoss = !!unit.mechanic
    const radius = UNIT_R

    // 本单位身上的瞬时效果
    const flash = effects.find((e) => e.kind === 'flash' && e.targetId === unit.id)
    const hit = effects.find((e) => e.kind === 'hit' && e.targetId === unit.id)
    const death = effects.find((e) => e.kind === 'death' && e.targetId === unit.id)
    const summon = effects.find((e) => e.kind === 'summon' && e.targetId === unit.id)

    // 死亡淡出 / 入场缩放
    let alpha = 1
    let scale = 1
    if (death) {
      alpha = 1 - death.progress * 0.65
      scale = 1 - death.progress * 0.12
    }
    if (summon) scale = 0.55 + summon.progress * 0.45
    if (flash) scale *= 1 + Math.sin(flash.progress * Math.PI) * 0.14

    // 站位光圈（扁平一点，别被血条切掉一半）
    c.beginPath()
    c.ellipse(x, y + 24, 24, 6, 0, 0, Math.PI * 2)
    c.fillStyle = unit.side === 'ally' ? 'rgba(200,169,81,0.16)' : 'rgba(192,57,43,0.16)'
    c.fill()

    const r = radius * scale

    // 头像（圆形裁剪 + 立绘）
    c.save()
    c.globalAlpha = alpha
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.clip()
    const img = loadImage(artOf(unit))
    if (img) {
      const crop = unit.side === 'ally' || unit.mirror ? AVATAR_CROP.hero : AVATAR_CROP.enemy
      const nw = img.naturalWidth
      const nh = img.naturalHeight
      const side = nw * crop.sizeRatio
      c.drawImage(img, (nw - side) / 2, nh * crop.topRatio, side, side, x - r, y - r, r * 2, r * 2)
    } else {
      // 未就绪：元素色圆盘占位
      c.fillStyle = ELEMENT_COLOR[unit.element] ?? '#3a362d'
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
    // 阵亡：压灰
    if (!alive) {
      c.fillStyle = 'rgba(20,18,16,0.72)'
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
    c.restore()

    // 定位色环
    c.beginPath()
    c.arc(x, y, r + BATTLE_LAYOUT.ringOut, 0, Math.PI * 2)
    c.strokeStyle = alive ? (ROLE_COLOR[unit.role] ?? '#8a8272') : '#3a362d'
    c.lineWidth = 2
    c.stroke()

    // BOSS 额外描边（金色双环）
    if (isBoss && alive) {
      c.beginPath()
      c.arc(x, y, r + BATTLE_LAYOUT.bossOut, 0, Math.PI * 2)
      c.strokeStyle = 'rgba(200,169,81,0.75)'
      c.lineWidth = 1.5
      c.stroke()
    }

    // 技能闪光：白色脉冲环
    if (flash) {
      c.beginPath()
      c.arc(x, y, r + 4 + flash.progress * 12, 0, Math.PI * 2)
      c.strokeStyle = `rgba(255,255,255,${(1 - flash.progress) * 0.8})`
      c.lineWidth = 2
      c.stroke()
    }

    // 受击红闪
    if (hit) {
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fillStyle = `rgba(192,57,43,${(1 - hit.progress) * 0.45})`
      c.fill()
    }

    // 五行色点
    c.beginPath()
    c.arc(x - r + 4, y + r - 4, 3.5, 0, Math.PI * 2)
    c.fillStyle = ELEMENT_COLOR[unit.element] ?? '#8a8272'
    c.fill()

    // 名牌
    c.fillStyle = alive ? 'rgba(236,229,214,0.9)' : 'rgba(120,112,99,0.6)'
    c.font = isBoss
      ? `bold ${BATTLE_LAYOUT.nameFont}px sans-serif`
      : `${BATTLE_LAYOUT.nameFont}px sans-serif`
    c.textAlign = 'center'
    c.fillText(unit.name, x, y + NAME_DY)

    // 血条（补间平滑）
    const hp = Math.max(0, tweenedHp(us, t))
    const ratio = us.maxHp > 0 ? Math.max(0, Math.min(1, hp / us.maxHp)) : 0
    const bx = x - BAR_W / 2
    const by = y + BAR_DY
    c.fillStyle = '#151310'
    c.fillRect(bx, by, BAR_W, 5)
    c.fillStyle = ratio > 0.5 ? '#52be80' : ratio > 0.25 ? '#c8a951' : '#c0392b'
    c.fillRect(bx, by, BAR_W * ratio, 5)
    // BOSS 血条分段（每 20% 一刻度；10 段挤在 48px 上会糊成条纹）
    if (isBoss) {
      c.strokeStyle = 'rgba(20,18,16,0.85)'
      c.lineWidth = 1
      for (let i = 1; i < 5; i++) {
        const sx = bx + (BAR_W * i) / 5
        c.beginPath()
        c.moveTo(sx, by)
        c.lineTo(sx, by + 5)
        c.stroke()
      }
      c.strokeStyle = 'rgba(200,169,81,0.8)'
      c.lineWidth = 1
      c.strokeRect(bx - 0.5, by - 0.5, BAR_W + 1, 6)
    }

    // 蓄力点行（「蓄力 2/3」的可视化）：血条下方、名牌上方
    //
    // ⚠ 点数取 **core 给的** `chargeMax`（`projectState` 从战报推导）——
    //   表现层不自己数格数、不写死 3（铁律 #16）。
    // ⚠ `chargeMax === 0` ⇒ 该单位还没出手、core 尚未告知上限 ⇒ 不画
    //   （也不许表现层自己填一个，那会变成第二份口径）。
    // ⚠ **头顶只留给飘字**（铁律 #21）——蓄力点只画在头像下方。
    if (alive && us.chargeMax > 0) {
      const pipY = y + BATTLE_LAYOUT.chargePipDy
      const pipXs = chargePipXs(us.chargeMax, x)
      const full = us.charge >= us.chargeMax
      // 蓄满 ⇒ 外圈一圈淡金辉光（「下一回合就要放了」一眼可见）
      if (full) {
        c.beginPath()
        c.arc(x, y, r + 4, 0, Math.PI * 2)
        c.strokeStyle = 'rgba(232,200,122,0.35)'
        c.lineWidth = 1.5
        c.stroke()
      }
      for (let i = 0; i < pipXs.length; i++) {
        c.beginPath()
        c.arc(pipXs[i], pipY, BATTLE_LAYOUT.chargePipR, 0, Math.PI * 2)
        c.fillStyle = i < us.charge ? '#e8c87a' : 'rgba(120,112,99,0.55)'
        c.fill()
      }
    }
  }

  // 飘字
  drawFloats(c, effects)

  // 最新一条事件文字（贴在画布底部，不与第三排的名牌打架）
  const idx = state.eventIndex
  const log = tl.events[Math.max(0, idx - 1)]?.entry
  if (log) {
    c.fillStyle = 'rgba(0,0,0,0.45)'
    c.fillRect(0, h - BATTLE_LAYOUT.eventBarHeight, w, BATTLE_LAYOUT.eventBarHeight)
    c.fillStyle = '#ece5d6'
    c.font = '12px sans-serif'
    c.textAlign = 'center'
    c.fillText(log.text, w / 2, h - BATTLE_LAYOUT.eventBarHeight + 18)
  }
}

/** 飘字：伤害 / 暴击 / 治疗 / 护盾 / 吸收 */
function drawFloats(c: CanvasRenderingContext2D, effects: BattleEffect[]) {
  let slot = 0
  for (const e of effects) {
    if (!e.kind.startsWith('float-')) continue
    const unit = timeline.value?.roster.find((u) => u.id === e.targetId)
    if (!unit) continue
    const { x, y } = positionOf(unit)
    const p = e.progress
    const alpha = 1 - p * p
    const offset = (slot % 4) * 9
    slot++

    let color = '#ece5d6'
    let text = String(Math.round(e.value))
    let size = 14
    if (e.kind === 'float-crit') {
      color = '#e8c87a'
      size = 19
      text = `暴击 ${Math.round(e.value)}`
    } else if (e.kind === 'float-blast') {
      color = '#ff9c8c'
      size = 21
      text = `引爆 ${Math.round(e.value)}`
    } else if (e.kind === 'float-blast-absorb') {
      color = '#9fd8f0'
      size = 21
      text = `引爆 · 吸收 ${Math.round(e.value)}`
    } else if (e.kind === 'float-trio') {
      color = '#ffe9a6'
      size = 21
      text = `合击 ${Math.round(e.value)}`
    } else if (e.kind === 'float-damage') {
      color = '#f0e6d2'
    } else if (e.kind === 'float-heal') {
      color = '#52be80'
      text = `+${Math.round(e.value)}`
    } else if (e.kind === 'float-shield') {
      color = '#5b9bc0'
      text = `盾 ${Math.round(e.value)}`
    } else if (e.kind === 'float-absorb') {
      color = '#8a8272'
      text = `吸收 ${Math.round(e.value)}`
    }

    c.save()
    c.globalAlpha = alpha
    c.fillStyle = color
    c.font = `bold ${size}px sans-serif`
    c.textAlign = 'center'
    c.strokeStyle = 'rgba(0,0,0,0.75)'
    c.lineWidth = 3
    // 上浮但**不出画布顶**（钳制逻辑在 battle-layout.ts，单测有守护）
    const fy = floatBaseY(y, p)
    c.strokeText(text, x + offset, fy)
    c.fillText(text, x + offset, fy)
    c.restore()
  }
}

// ─────────────────────────── 播放控制 ───────────────────────────

let raf = 0
let lastTs = 0

function schedulePlayback() {
  cancelAnimationFrame(raf)
  if (mounted && playing.value && !loading.value && timeline.value) raf = requestAnimationFrame(step)
}

function step(ts: number) {
  if (!playing.value || !timeline.value || loading.value) return
  if (!lastTs) lastTs = ts
  const dt = ts - lastTs
  lastTs = ts
  const total = clip.value?.end ?? timeline.value.duration
  const from = timeMs.value
  timeMs.value = scene
    ? advanceGateTime(scene.plan, from, dt, props.closeup ?? 'first', speed.value)
    : Math.min(total, from + dt * speed.value)
  if (clip.value) timeMs.value = Math.min(timeMs.value, total)
  if (scene && canMute.value && !battleMuted.value) {
    audio.play(scene.plan, from, timeMs.value, speed.value, !!props.battle?.win, props.sfx)
  }
  if (timeMs.value >= total) {
    playing.value = false
    emit('finished')
  }
  draw()
  if (mounted && playing.value) raf = requestAnimationFrame(step)
}

/**
 * 通知父组件「演出结束」。
 *
 * 首次 `loadBattle()` 发生在 setup 期间（父组件正在渲染），
 * 此时**同步 emit 会让父组件在渲染中被改状态**——推迟到下一个 tick 再报。
 */
function emitFinished() {
  const current = timeline.value
  nextTick(() => {
    if (current === timeline.value && !playing.value) emit('finished')
  })
}

/** 重建时间轴并回到开头 */
function loadBattle() {
  lastState.value = null
  scene?.dispose()
  scene = undefined
  audio.stop()
  logOpen.value = false
  failed.value = false
  loading.value = false
  quality.value = 'loading'
  const b = props.battle
  if (!b) {
    timeline.value = null
    timeMs.value = 0
    return
  }
  // 战报在回放期间只读。避免每一帧对日志和名册进行深层响应式代理访问。
  timeline.value = gate.value ? gateTimeline(toRaw(b), duelField(props.stageId)) : buildTimeline(toRaw(b.log), toRaw(b.roster))
  lastState.value = null
  timeMs.value = startTime()
  playing.value = false
  lastTs = 0
  // 「跳过演出」：直接出结算
  if (props.skipAnim) {
    timeMs.value = timeline.value.duration
    draw()
    emitFinished()
    return
  }
  // 新战斗**自动开演**——观战与战斗预览都靠这一句起播，
  // 否则页面还得手动调 replay()，而关卡详情页根本没人调（预览会卡在第 0 帧不动）。
  playing.value = true
  if (gate.value) {
    loading.value = true
    void prepare(timeline.value)
  }
  draw()
}

function replay() {
  if (!timeline.value) return
  audio.stop()
  if (gate.value) unlockBattleSound(props)
  // 自动跳过时不下载图集，玩家主动重播再按需加载。
  if (gate.value && !scene && !loading.value) {
    loading.value = true
    void prepare(timeline.value)
  }
  timeMs.value = startTime()
  playing.value = true
  logOpen.value = false
  emit('restarted')
  lastTs = 0
  nextTick(handleResize)
}

function pause() {
  audio.stop()
  playing.value = false
  draw()
}

function togglePlay() {
  if (playing.value) return pause()
  if (!timeline.value || timeMs.value >= timeline.value.duration) return replay()
  if (gate.value) unlockBattleSound(props)
  lastTs = 0
  playing.value = true
}

function skipToEnd() {
  if (!timeline.value) return
  audio.stop()
  timeMs.value = clip.value?.end ?? timeline.value.duration
  playing.value = false
  draw()
  emitFinished()
}

/** 点击进度条：吸附到对应回合的起点，暂停时也可定位。 */
function onTrackClick(ev: MouseEvent) {
  const tl = timeline.value
  const el = ev.currentTarget as HTMLElement
  if (!tl || !el || tl.duration <= 0) return
  if (props.skipAnim && timeMs.value >= tl.duration) return
  audio.stop()
  emit('restarted')
  lastTs = 0
  const rect = el.getBoundingClientRect()
  const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width))
  const target = ratio * tl.duration
  let best = tl.rounds[0]
  for (const r of tl.rounds) {
    if (Math.abs(r.at - target) < Math.abs(best.at - target)) best = r
  }
  timeMs.value = best?.at ?? 0
  nextTick(handleResize)
}

function setSpeed(v: number) {
  emit('speed-change', v)
}

function showOutro() {
  const duel = timeline.value?.duel
  if (!duel || loading.value) return
  audio.stop()
  logOpen.value = false
  timeMs.value = duel.outro
  lastTs = 0
  playing.value = true
  draw()
}

const canMute = computed(() => !!props.sfx || !!props.music)
function toggleMuted() {
  toggleBattleMuted()
  unlockBattleSound(props)
}
/** 分出胜负前播放。单人招式试映只有音效，自动跳过的战斗不会进入播放状态。 */
const track = computed(() =>
  props.music && !battleMuted.value && playing.value && timeline.value && !props.previewActor && timeMs.value < outcomeAt(timeline.value)
    ? bgmTrack(props.stageId)
    : undefined,
)

const progressRatio = computed(() => {
  const tl = timeline.value
  if (!tl || tl.duration <= 0) return 0
  return Math.max(0, Math.min(1, timeMs.value / tl.duration))
})

const currentRound = computed(() => {
  const tl = timeline.value
  if (!tl) return 0
  let round = 0
  for (const r of tl.rounds) {
    if (r.at <= timeMs.value) round = r.round
  }
  return round
})

const totalRounds = computed(() => timeline.value?.rounds.length ?? 0)

/**
 * 已经发生的战报条目数。
 *
 * ⚠ 取自 `projectState(t).eventIndex`——与画面**同源**，
 *   文字战报列表不会和画面对不上（倍速 / 跳转 / 重播都一样）。
 */
const visibleLogCount = computed(() => lastState.value?.eventIndex ?? 0)

/**
 * **各单位的蓄力进度**（只作 DOM 侧断言用——端到端用例据此判断蓄力有没有推进）。
 *
 * ⚠ 格式 `id:cur/max`，以 `;` 分隔；只含**在场且 core 已告知上限**的单位
 *   （`chargeMax > 0`）——上限未知时不出现在列表里，
 *   免得把「还不知道」写成「0 格」。
 */
const chargeSummary = computed(() => {
  const st = lastState.value
  if (!st) return ''
  return Object.values(st.units)
    .filter((u) => u.visible && u.chargeMax > 0)
    .map((u) => `${u.id}:${u.charge}/${u.chargeMax}`)
    .join(';')
})

/**
 * 当前在场的单位数（援军未入场不计入）。
 *
 * 只作 DOM 侧断言用——端到端用例据此判断「画面上真的有人」，
 * 表现层不因此做任何额外判定。
 */
const visibleUnits = computed(() => {
  const st = lastState.value
  if (!st) return 0
  return Object.values(st.units).filter((u) => u.visible).length
})

defineExpose({ replay, skipToEnd, immersive })

watch(
  () => props.battle,
  () => loadBattle(),
  { immediate: true },
)

watch(
  () => props.skipAnim,
  (v) => {
    if (v) skipToEnd()
  },
)

onMounted(() => {
  mounted = true
  // ⚠ 顺序：先拿 ctx，再 resize（resize 会按 DPR 设置变换矩阵），最后重绘
  ctx.value = canvas.value?.getContext('2d') ?? null
  resize()
  draw()
  schedulePlayback()
  window.addEventListener('resize', handleResize)
  document.addEventListener('visibilitychange', handleVisibility)
})

watch([playing, loading, timeline], schedulePlayback)
// 只在播放时保持亮屏，暂停、播完或离开后恢复系统自动锁屏
watch(playing, (active, _, onCleanup) => {
  if (active) onCleanup(keepScreenAwake())
}, { immediate: true })
watch(() => props.sfx && !battleMuted.value, enabled => { if (!enabled) audio.stop() })
// 开始播放后占住音乐，直到离开战斗画面。自动跳过的战斗不打断页面音乐
watch(playing, active => { if (active) holdMusic(audio) }, { immediate: true })
watch(track, name => { if (name) void playMusic(name, audio); else stopMusic(audio) }, { immediate: true })
watch([speed, () => props.closeup], draw)
watch(immersive, async (active, _, onCleanup) => {
  if (active) {
    lockBodyScroll()
    onCleanup(unlockBodyScroll)
  }
  await nextTick()
  if (!mounted) return
  handleResize()
  if (gate.value && !active) canvas.value?.closest('.battle-box')?.scrollIntoView({ block:'start' })
}, { immediate: true })

/** 切到后台时停在原处，回来接着播 */
function handleVisibility() {
  lastTs = 0
}

/** 窗口尺寸变化：改画布尺寸会清空画布，必须重绘 */
function handleResize() {
  resize()
  draw()
}

onBeforeUnmount(() => {
  mounted = false
  scene?.dispose()
  audio.stop()
  releaseMusic(audio)
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', handleResize)
  document.removeEventListener('visibilitychange', handleVisibility)
})
</script>

<template>
  <Teleport to="body" :disabled="!immersive || inChallenge">
  <div v-if="immersive" class="gate-backdrop" aria-hidden="true"></div>
  <div class="battle-box" :class="{ 'gate-stage': immersive, 'gate-ended': gate && !immersive }">
    <div class="screen">
    <canvas v-if="gate" class="terrain" ref="terrain" aria-hidden="true"></canvas>
    <canvas
      ref="canvas"
      class="battle-canvas"
      :data-renderer="gate ? quality : 'portraits'"
      :data-field="gate ? stageId : undefined"
      :data-round="currentRound"
      :data-total-rounds="totalRounds"
      :data-progress="progressRatio.toFixed(4)"
      :data-duration="timeline?.duration ?? 0"
      :data-visible-units="visibleUnits"
      :data-charges="chargeSummary"
      :data-speed="speed"
    ></canvas>
    <div v-if="immersive" class="gate-head">
      <span>第 {{ currentRound }} 回合</span>
      <template v-if="timeline?.duel">
        <span class="duel-title">{{ squadNumber ? `天梯 · 第${squadNumber}队` : duelThemes[timeline.duel.field].title }}</span>
        <button v-if="timeMs < timeline.duel.outro" :disabled="loading" data-testid="duel-outro" @click="showOutro">看收尾</button>
      </template>
      <button
        v-if="canMute"
        class="mute"
        data-testid="battle-mute"
        :aria-label="battleMuted ? '打开声音' : '静音'"
        :aria-pressed="battleMuted"
        @click="toggleMuted"
      ><GameIcon :name="battleMuted ? 'mute' : 'sound'" :size="18" /></button>
      <button @click="emit('close')" :data-testid="inChallenge ? 'challenge-replay-close' : 'gate-close'">收起</button>
    </div>
    <div v-if="loading && immersive" class="gate-loading">进入战场</div>
    </div>

    <!-- 回合进度条：按回合分段，可点击跳到该回合起点 -->
    <div v-if="battle && !clip" class="track" @click="onTrackClick">
      <div class="track-fill" :style="{ width: `${progressRatio * 100}%` }"></div>
      <div
        v-for="r in timeline?.rounds ?? []"
        :key="r.round"
        class="track-tick"
        :style="{ left: `${(r.at / (timeline?.duration || 1)) * 100}%` }"
      ></div>
    </div>

    <div class="battle-ctrl">
      <button v-if="clip && !immersive" class="btn btn-sm" @click="emit('close')">收起</button>
      <button class="btn btn-sm" :disabled="!battle" data-testid="battle-play" @click="togglePlay">
        {{ playing ? '暂停' : '播放' }}
      </button>
      <button class="btn btn-sm" :disabled="!battle" data-testid="battle-replay" @click="replay">重播</button>
      <button class="btn btn-sm" :disabled="!battle" data-testid="battle-skip" @click="skipToEnd">跳过</button>
      <div v-if="!clip" class="speeds">
        <button
          v-for="v in SPEEDS"
          :key="v"
          class="chip tiny"
          :class="{ on: speed === v }"
          @click="setSpeed(v)"
        >
          ×{{ v }}
        </button>
      </div>
      <span v-if="clip" class="tiny">{{ clip.name }}</span>
      <button v-else-if="immersive" class="btn btn-sm open-log" :aria-expanded="logOpen" @click="logOpen = !logOpen">{{ logOpen ? '关闭' : '战报' }}</button>
      <span v-else-if="battle" class="tiny muted">
        第 {{ currentRound }} / {{ totalRounds }} 回合
      </span>
    </div>

    <!-- 文字战报：可滚动列表，整体回顾这场战斗 -->
    <!-- ⚠ 名册一并传入：战报里的受益者明细给的是单位 id，名字只能从 core 名册查 -->
    <BattleLogPanel
      v-if="battle && !clip && (!immersive || logOpen)"
      :log="battle.log"
      :visible-count="visibleLogCount"
      :roster="battle.roster"
    />
  </div>
  </Teleport>
</template>

<style scoped>
.battle-box {
  border: 1px solid var(--c-line);
  border-radius: 10px;
  overflow: hidden;
  background: #121110;
}

.battle-canvas {
  display: block;
  width: 100%;
  /*
   * 画布高度不是随手定的：三排单位纵向排布时，
   * 「顶部队列空间 + 头像直径 42 + 血条 5 + 名牌 11 + 行距间隙」必须完整放得下，
   * 否则后画的一排会把上一排的血条盖住（AGENTS.md 铁律 #21）。
   *
   * 高度取自 `battle-layout.ts` 的唯一口径（v-bind 绑定），
   * 下限由 `tests/unit/battle-layout.test.ts` 守护。
   */
  height: v-bind('canvasHeight + "px"');
}

/* 回合进度条 */
.track {
  position: relative;
  height: 6px;
  background: #1c1915;
  cursor: pointer;
}

.track-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, rgba(200, 169, 81, 0.55), rgba(200, 169, 81, 0.9));
}

.track-tick {
  position: absolute;
  top: 0;
  width: 1px;
  height: 6px;
  background: rgba(236, 229, 214, 0.28);
  transform: translateX(-0.5px);
}

.battle-ctrl {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-top: 1px solid var(--c-line);
  background: var(--c-panel);
}

.speeds {
  display: flex;
  gap: 4px;
}

.chip.tiny {
  padding: 2px 7px;
  font-size: 11px;
}

.gate-backdrop {
  position: fixed;
  inset: 0;
  z-index: 179;
  background: #100f13;
  touch-action: none;
}
.gate-stage {
  position: fixed;
  inset: 0;
  margin: auto;
  width: min(100vw, 58vh, 560px);
  height: 100%;
  display: flex;
  flex-direction: column;
  border: 0;
  border-radius: 0;
  overscroll-behavior: contain;
  z-index: 180;
  background: #181519;
  padding-bottom: env(safe-area-inset-bottom);
  padding-top: env(safe-area-inset-top);
}
.gate-stage .screen { position: relative; flex: 1; min-height: 0; overflow: hidden; }
.gate-stage .battle-canvas, .terrain {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.gate-ended .screen { display: none; }
.gate-loading { position: absolute; top: 46%; width: 100%; text-align: center; color: #ecd4a0; letter-spacing: .18em; }
.gate-head { position: absolute; inset: 8px 8px auto; display: flex; justify-content: space-between; align-items: start; }
.gate-head .duel-title { margin-inline: auto; border: none; color: #ffdc89; background: #161528a8; }
.gate-head [data-testid="duel-outro"] { margin-right: 5px; }
.gate-head .mute { margin: 0 6px 0 auto; padding: 5px 8px; line-height: 0; }
.gate-head .duel-title ~ .mute { margin-left: 0; }
.gate-head span, .gate-head button {
  background: #1c171ddb;
  border: 1px solid #c29d66;
  color: #ffebbe;
  border-radius: 4px;
  font: bold 12px/1.5 serif;
  padding: 5px 9px;
}
.gate-stage .track { height: 10px; border-block: 2px solid #1b1414; background: #48392d; }
.gate-stage .battle-ctrl { padding: 9px 6px; gap: 4px; background: linear-gradient(#2a211e, #171316); flex-wrap: nowrap; justify-content: space-evenly; }
.gate-stage .btn, .gate-stage .chip { padding: 0 4px; min-height: 36px; font-size: 12px; border: 0; color: #f9e4b7; background: transparent; }
.gate-stage .chip.on { background: #cda353; color: #251b17; }
.gate-stage .speeds { gap: 0; background: #100d0e8c; border: 1px solid #856644; border-radius: 7px; }
.gate-stage .chip { min-width: 29px; border-radius: 6px; }
.gate-stage .speeds { order: 1; }
.gate-stage .open-log { order: 2; }
.gate-stage [data-testid="battle-skip"] { order: 3; }
.gate-stage :deep(.log-panel) { position: absolute; inset: auto 6px calc(72px + env(safe-area-inset-bottom)); background: #18151afb; border: 1px solid #a98651; border-radius: 8px; }
@media (orientation: landscape) {
  .gate-stage { width: min(100%, 420px); overflow-y: auto; }
  .gate-stage .screen { min-height: 490px; }
}
</style>
