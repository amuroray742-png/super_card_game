<script setup lang="ts">
/**
 * 开包演出（卡包待机 → 撕封 → 光柱 → 光爆 → 逐张翻牌 → SSR 全屏仪式）。
 *
 * 铁律 #20 / #23：演出是**时间的纯函数 `f(t)`**——
 * 整段演出由 `planReveal()` 排成事件表，画面由 `projectReveal(t)` 推导，
 * 本组件只维护三个量：
 * - `t`：演出时间轴（ms）。推进到**闸门点**时冻结，等玩家点击放行；
 * - `clock`：墙钟（ms）。**只驱动氛围动效**（微摆、扫光、镭射流动）；
 * - `waiting`：闸门闩锁（「等输入」的布尔量，**不是演出状态**）。
 *
 * ⚠ **禁止用 CSS `animation` 承载演出事实**——CSS animation 的优先级
 *   高于行内样式，会把行内淡出顶掉（AGENTS.md 铁律 #23 记过的坑）。
 *   氛围动效可以用 CSS `transition`，但不得影响事实值。
 *
 * 分级演出（稀有度决定档位，事实由 core 的抽卡结果给出）：
 * - N / R：安静翻开 + 微摆待机；
 * - SR：光束 + 呼吸光环 + 星屑 + 上行音阶；
 * - SSR：**全屏爆点**（foil 镭射 + 放射光束 + 粒子爆炸 + 震屏 + SSR 大字），
 *   独占时间，放完后画面**停住等玩家点击**（不自动结束）。
 *
 * ⚠ **foil 镭射卡皮是终幕专属**（对齐参考站 `.card.foil .foil-skin`）：
 *   主卡**裹着**实心虹彩卡皮登场 → 停留 → 擦除（`--wipe`）→ 卡面完全露出 → 落定。
 *   卡阵里逐张翻的牌**不加** foil（参考站那张张翻的牌只加 `reveal-N` 类）。
 *
 * 音效为 WebAudio **合成**（无语音、不含任何配音素材）。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { HERO_INDEX } from '../../core/config/heroes/index.ts'
import {
  burstParticles,
  chargeMotes,
  clamp01,
  ease,
  entryTransform,
  moteAt,
  particleAt,
  planReveal,
  projectReveal,
  REVEAL_TIMING,
  shakeOffset,
  swayAt,
  twinkleAt,
  twinkleSpecs,
  type RevealItem,
  type RevealState,
} from '../utils/gacha-reveal.ts'
import { playRevealSound } from '../utils/gacha-audio.ts'
import { duckMusic } from '../utils/battle-sound.ts'

/** 卡包外观（配色 + 徽记来自 core 的 `PACK_ART`，表现层不自取） */
export interface PackSkin {
  base: string
  edge: string
  seal: string
  sigil: string
}

const props = defineProps<{
  items: RevealItem[]
  /** 顶部标题（卡池名 / 卡包名） */
  title?: string
  /** 卡包封面配色 */
  skin?: PackSkin
  /** 包内张数（封面角标） */
  count?: number
}>()
const emit = defineEmits<{ (e: 'finished'): void }>()

const DEFAULT_SKIN: PackSkin = { base: '#4a3a18', edge: '#c8a951', seal: '#f0d89a', sigil: '灵' }
const skin = computed<PackSkin>(() => props.skin ?? DEFAULT_SKIN)

/** 事件表（一次演出内不变） */
const plan = planReveal(props.items)

/**
 * 演出时间轴（ms）：推进到**闸门点**（`plan.gates`）时**冻结**，
 * 等玩家点击放行后才继续往后翻卡。
 */
const t = ref(0)

/**
 * 墙钟（ms）：一直推进。
 *
 * 只驱动「氛围动效」（卡片微摆、扫光、镭射流动）：
 * 时间轴冻结时画面不能整个死掉。
 * **不参与任何演出事实的推导**（事实一律来自 `projectReveal(t)`）。
 */
const clock = ref(0)

/**
 * 闸门闩锁：时间轴正停在闸门上、等玩家点击。
 *
 * 这是「等输入」的闩锁，**不是演出状态**；画面仍全部由 `projectReveal(t)` 推导。
 */
const waiting = ref(false)

/** 画面状态：全部由 `t` 推导 */
const state = computed<RevealState>(() => projectReveal(t.value, plan))

const isSingle = computed(() => props.items.length === 1)

const canvasRef = ref<HTMLCanvasElement | null>(null)

// ─────────────────────────── 表现层取数 ───────────────────────────

function heroOf(index: number) {
  return HERO_INDEX.get(props.items[index]?.heroId ?? '')
}

function portraitOf(index: number): string {
  return heroOf(index)?.portrait ?? ''
}

function nameOf(index: number): string {
  const item = props.items[index]
  if (!item) return ''
  return heroOf(index)?.name ?? item.heroId
}

function rarityOf(index: number): string {
  return props.items[index]?.rarity ?? 'N'
}

function isNewOf(index: number): boolean {
  return props.items[index]?.isNew ?? false
}

const burstIndex = computed(() => state.value.burst?.event.index ?? -1)

// ─────────────────────────── 样式推导 ───────────────────────────

/** 根节点：承载震屏位移 + 卡包配色变量 */
const rootStyle = computed(() => {
  const s = shakeOffset(t.value, plan)
  return {
    transform: `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0)`,
    '--pack-base': skin.value.base,
    '--pack-edge': skin.value.edge,
    '--pack-seal': skin.value.seal,
  }
})

/** 卡牌翻转：角度由推导出的进度算出（0..180°） */
function cardStyle(index: number) {
  const c = state.value.cards[index]
  return { transform: `rotateY(${((c?.flip ?? 0) * 180).toFixed(2)}deg)` }
}

/**
 * 入场变换：由 `projectReveal(t)` 推导（**事实**）。
 *
 * ⚠ 与 `.sway` 分开：入场是事实（由 `t` 决定），微摆是氛围（由墙钟决定）。
 */
function entryStyle(index: number) {
  const c = state.value.cards[index]
  const tf = c?.transform
  if (!tf) return { transform: 'none', opacity: '0' }
  return {
    opacity: (c?.opacity ?? 0).toFixed(3),
    transform:
      `translate3d(${tf.tx.toFixed(2)}px, ${tf.ty.toFixed(2)}px, 0) ` +
      `rotateX(${tf.rx.toFixed(2)}deg) rotateY(${tf.ry.toFixed(2)}deg) rotateZ(${tf.rz.toFixed(2)}deg) ` +
      `scale(${tf.s.toFixed(4)})`,
  }
}

/**
 * 落定后的微摆 + 扫光（**氛围**，走墙钟）。
 *
 * 未落定的卡不摆 —— 否则入场姿势会被叠加成一团糊。
 */
function swayStyle(index: number) {
  const c = state.value.cards[index]
  if (!c || c.entry < 1) return { transform: 'none', '--sheen': '130%' }
  const s = swayAt(clock.value, index * 430)
  return {
    transform: `rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg)`,
    '--sheen': `${s.sheen.toFixed(1)}%`,
  }
}

/** SR 光晕环：扩散 + 淡出（环始终贴着卡面，不外扩到邻卡上） */
function glowStyle(index: number) {
  const g = state.value.cards[index]?.glow ?? 0
  return {
    transform: `scale(${(0.88 + g * 0.24).toFixed(3)})`,
    opacity: (g * 0.95).toFixed(3),
    borderColor: `rgba(159, 198, 240, ${(0.35 + g * 0.65).toFixed(3)})`,
    boxShadow: `0 0 ${(10 + g * 26).toFixed(1)}px rgba(159, 198, 240, ${(g * 0.7).toFixed(3)})`,
  }
}

/** 虹彩流动：底图边长是卡面的 6 倍，1.6s 走完 120% 正好平移一整块，循环处不跳色。 */
const foilFlow = computed(() => `${(((clock.value % 1600) / 1600) * 120).toFixed(2)}%`)

/**
 * foil 镭射卡皮（**终幕大卡专属**）。
 *
 * - `--wipe`：**事实**（由 `t` 推导）—— 擦除位置。
 * - 虹彩流动：**氛围**（走墙钟）—— 参考站 `foil-flow` 是无限循环。
 * - 闪粉 / 扫光：**氛围**（走墙钟）—— 参考站 `foil-glitter` / `foil-sheen` 同为无限循环。
 */
function foilSkinStyle(foil: { visible: boolean; wipe: number; bgX: number; bgY: number }) {
  // 参考站 `foil-glitter .9s steps(3)`：三档闪烁，中间一档压暗
  const glitterStep = Math.floor((clock.value % 900) / 300)
  const glitter = glitterStep === 1 ? 0.4 : 1
  // 参考站 `foil-sheen 1.3s ease-in-out`：translateX(-60%) → translateX(60%)
  const sheenP = (clock.value % 1300) / 1300
  const sheenX = -60 + 120 * ease.inOutSine(sheenP)
  return {
    opacity: '1',
    backgroundPosition: `${foilFlow.value} ${foilFlow.value}`,
    '--wipe': `${foil.wipe.toFixed(2)}%`,
    '--glitter': glitter.toFixed(2),
    '--foil-sheen': `${sheenX.toFixed(1)}%`,
  }
}

/** 卡包：撕封 + 飞出（由 `t` 推导） */
const packStyle = computed(() => {
  const p = state.value.pack
  const sway = swayAt(clock.value, 0)
  return {
    opacity: p.opacity.toFixed(3),
    transform:
      `translateY(${p.offsetY.toFixed(2)}px) scale(${p.scale.toFixed(4)}) ` +
      `rotateX(${sway.rx.toFixed(2)}deg) rotateY(${sway.ry.toFixed(2)}deg)`,
  }
})

/** 封口：撕开时掀起并飞走 */
const sealStyle = computed(() => {
  const p = state.value.pack
  return {
    transform: `translateY(${p.sealOffsetY.toFixed(2)}px) rotate(${p.sealAngle.toFixed(2)}deg)`,
    opacity: p.sealOpacity.toFixed(3),
  }
})

/** 卡包扫光 */
const packSheenStyle = computed(() => ({
  backgroundPosition: `${state.value.pack.sheen.toFixed(1)}% 0`,
}))

/** 光柱：scaleX + 透明度（由 `t` 推导） */
const pillarStyle = computed(() => ({
  opacity: state.value.pillar.opacity.toFixed(3),
  transform: `translate(-50%, -50%) scaleX(${state.value.pillar.scaleX.toFixed(3)})`,
}))

/** 光爆：白光闪 */
const flashStyle = computed(() => ({
  opacity: Math.min(0.92, state.value.flash * 0.92).toFixed(3),
}))

/** 放射光束：旋转 + 透明度（由 `t` 推导） */
const raysStyle = computed(() => {
  const r = state.value.rays
  return {
    opacity: r.opacity.toFixed(3),
    transform: `rotate(${r.rotate.toFixed(2)}deg)`,
  }
})

/** 光环：呼吸（由 `t` 推导） */
const auraStyle = computed(() => {
  const a = state.value.aura
  return {
    opacity: a.opacity.toFixed(3),
    transform: `translate(-50%, -50%) scale(${a.scale.toFixed(3)})`,
  }
})

/** 星屑（由墙钟驱动 —— 氛围，不是事实） */
const TWINKLES = twinkleSpecs(0x7a11e, 14)
const twinkles = computed(() => {
  const tier = state.value.cards.find((c) => c.entry > 0)?.tier ?? 'plain'
  if (tier === 'plain') return []
  const count = tier === 'burst' ? TWINKLES.length : Math.ceil(TWINKLES.length / 2)
  return TWINKLES.slice(0, count).map((spec) => twinkleAt(spec, clock.value))
})

function twinkleStyle(tw: { x: number; y: number; opacity: number; scale: number; rot: number; size: number }) {
  return {
    left: `${(tw.x * 100).toFixed(2)}%`,
    top: `${(tw.y * 100).toFixed(2)}%`,
    opacity: tw.opacity.toFixed(3),
    transform: `translate(-50%, -50%) rotate(${tw.rot.toFixed(2)}deg) scale(${tw.scale.toFixed(3)})`,
    width: `${tw.size.toFixed(1)}px`,
    height: `${tw.size.toFixed(1)}px`,
  }
}

/**
 * 顶部标题（卡池名）：随序幕淡入，爆点时让位。
 */
const titleStyle = computed(() => {
  const prelude = clamp01((t.value - REVEAL_TIMING.PACK_HOLD_MS) / 420)
  return { opacity: (prelude * (state.value.burst ? 0 : 1)).toFixed(3) }
})

/**
 * 全屏爆点层：暗角交给背景渐变。
 *
 * ⚠ 不要再给整层加 opacity——光束用 `mix-blend-mode: screen` 叠加，
 *   层透明度会把光束一起压成灰色（看着像「没打光」）。
 */
const burstStyle = computed(() => {
  const b = state.value.burst
  const p = b?.progress ?? 0
  const release = b?.release ?? 0
  // 停住等待期间保持暗角（画面停住但不失掉「爆点」的氛围）
  const core = Math.max(ease.burst(p), b?.waiting ? 0.42 : 0)
  // 收束时整体压暗（改渐变本身的透明度，不用整层 opacity——见上方警告）
  const k = 1 - release
  return {
    background: `radial-gradient(circle at 50% 46%, rgba(44, 34, 18, ${((0.55 + core * 0.4) * k).toFixed(3)}) 0%, rgba(10, 8, 5, ${(0.92 * k).toFixed(3)}) 55%, rgba(4, 3, 2, ${(0.99 * k).toFixed(3)}) 100%)`,
  }
})

/** 爆点背光：从中心射出的竖直光束；停住期间留一点余韵 */
const beamStyle = computed(() => {
  const b = state.value.burst
  const p = b?.progress ?? 0
  const release = b?.release ?? 0
  const core = ease.burst(p)
  return {
    opacity: (Math.max(core, b?.waiting ? 0.16 : 0) * 0.95 * (1 - release)).toFixed(3),
    transform: `translate(-50%, -50%) scaleX(${(0.45 + core * 0.85).toFixed(3)})`,
  }
})

/** 爆点大字（SSR）冲击：砸下来 → 定住 → 点击继续后才淡出 */
const wordStyle = computed(() => {
  const b = state.value.burst
  const p = b?.progress ?? 0
  const release = b?.release ?? 0
  const inA = clamp01(p / 0.14)
  // 停住期间一直亮着（玩家要看得清），点击放行后才淡出
  const outA = 1 - release
  const scale = p < 0.14 ? 1.65 - ease.outCubic(p / 0.14) * 0.65 : 1
  return {
    opacity: (inA * outA * 0.9).toFixed(3),
    transform: `translate(-50%, -50%) scale(${scale.toFixed(3)})`,
  }
})

/** 爆点主卡：回弹入场 → 悬浮 → 停住（轻微起伏）→ 点击后淡出 */
const burstCardStyle = computed(() => {
  const b = state.value.burst
  const p = b?.progress ?? 0
  const release = b?.release ?? 0
  let scale: number
  if (p < 0.2) scale = 0.55 + ease.outBack(p / 0.2) * 0.55
  else scale = 1.1 - (p - 0.2) * 0.13
  // 爆点动画结束后：轻微悬浮 + 呼吸，避免画面完全静止（走墙钟）
  const bob = Math.sin((clock.value / 1000) * 2)
  let dy = 0
  if (p >= 0.999) {
    scale = 1 + bob * 0.014
    dy = bob * 7
  }
  // ⚠ 主卡在 foil 卡皮套上之前**不露卡面**（参考站的 `present()` 与 `.foil` 同时发生）
  const cardOn = b?.cardOn ?? false
  const fadeIn = cardOn ? 1 : 0
  const fadeOut = 1 - release
  return {
    transform: `translate(-50%, calc(-50% + ${dy.toFixed(1)}px)) scale(${scale.toFixed(3)})`,
    opacity: (fadeIn * fadeOut).toFixed(3),
    // 爆点主卡的镭射：虹彩持续流动（氛围）
    '--foil-x': foilFlow.value,
  }
})

/**
 * 停住提示「点击任意处继续」。
 *
 * 脉动同样走推导（不用 CSS animation——动画优先级高于行内样式，
 * 会把行内 opacity 顶掉，同 AGENTS.md 铁律 #23 记的坑）。
 */
const holdHintStyle = computed(() => {
  const fxEndAt = state.value.burst?.event.fxEndAt ?? 0
  const a = clamp01((clock.value - fxEndAt) / 260)
  const pulse = 0.68 + 0.32 * Math.sin((clock.value / 1000) * 3.2)
  return { opacity: (a * pulse).toFixed(3) }
})

/** 卡阵整体：随序幕淡入，爆点时整体退场（避免残影干扰爆点） */
const stageStyle = computed(() => {
  const c = clamp01((t.value - (REVEAL_TIMING.PACK_HOLD_MS + REVEAL_TIMING.TEAR_MS)) / 420)
  if (state.value.burst) {
    return { opacity: '0', transform: 'translateY(-4vh) scale(1.12)' }
  }
  return {
    opacity: c.toFixed(3),
    transform: `translateY(-4vh) scale(${(0.94 + c * 0.06).toFixed(3)})`,
  }
})

// ─────────────────────────── Canvas 特效 ───────────────────────────

const MOTES = chargeMotes(0x5a17, 40)
const PARTICLES = burstParticles(0xb0a5, 130)

/** 序幕期间上升的光点（氛围） */
function drawMotes(c: CanvasRenderingContext2D, w: number, h: number): void {
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (const m of MOTES) {
    const f = moteAt(m, clock.value)
    const a = f.alpha * 0.5
    if (a <= 0.01) continue
    c.fillStyle = `rgba(255, 231, 178, ${a.toFixed(3)})`
    c.beginPath()
    c.arc(f.x * w, f.y * h, f.size * 1.1, 0, Math.PI * 2)
    c.fill()
  }
  c.restore()
}

function drawBurst(c: CanvasRenderingContext2D, w: number, h: number, st: RevealState): void {
  const burst = st.burst
  if (!burst) return
  const cx = w / 2
  const cy = h * 0.46
  const age = t.value - burst.event.fxAt
  const p = burst.progress
  // 扩散半径要够大：主卡会盖住中心 ±160px，粒子太近就全被卡片挡住
  const scale = Math.max(w, h) * 0.62

  // 核心光爆
  const core = ease.burst(p)
  const rad = 30 + 300 * core
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, rad)
  g.addColorStop(0, `rgba(255, 252, 240, ${(core * 0.95).toFixed(3)})`)
  g.addColorStop(0.22, `rgba(255, 226, 160, ${(core * 0.6).toFixed(3)})`)
  g.addColorStop(0.55, `rgba(232, 186, 96, ${(core * 0.22).toFixed(3)})`)
  g.addColorStop(1, 'rgba(232, 200, 122, 0)')
  c.fillStyle = g
  c.beginPath()
  c.arc(cx, cy, rad, 0, Math.PI * 2)
  c.fill()

  // 粒子爆炸（沿飞行方向拉成火花条）
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (const pt of PARTICLES) {
    const f = particleAt(pt, age)
    if (f.alpha <= 0.01) continue
    const x = cx + f.x * scale
    const y = cy + f.y * scale
    if (x < -20 || x > w + 20 || y < -20 || y > h + 20) continue
    const hot = pt.tint > 0.62
    c.fillStyle = hot
      ? `rgba(255, 253, 244, ${Math.min(1, f.alpha * 1.1).toFixed(3)})`
      : `rgba(248, 206, 116, ${f.alpha.toFixed(3)})`
    c.save()
    c.translate(x, y)
    c.rotate(pt.angle)
    const s = f.size
    c.fillRect(-s * 2.1, -s * 0.24, s * 4.2, s * 0.48)
    c.restore()
  }
  c.restore()
}

function draw(): void {
  const canvas = canvasRef.value
  if (!canvas) return
  // 铁律 #17：先取 ctx → 再设尺寸 → 最后 setTransform
  const c = canvas.getContext('2d')
  if (!c) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  const pw = Math.round(w * dpr)
  const ph = Math.round(h * dpr)
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw
    canvas.height = ph
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, w, h)

  const st = state.value
  if (st.phase === 'pack' || st.phase === 'tear') drawMotes(c, w, h)
  if (st.burst) drawBurst(c, w, h, st)
}

// ─────────────────────────── 播放循环 ───────────────────────────

let raf = 0
let lastTs = 0
/** 上一帧的推导状态：仅用于「音效触发」的边沿检测，不累积任何演出状态 */
let prevState: RevealState | null = null
/** 上一帧的演出时刻：用于识别「跳过」造成的时间跳变 */
let lastProjectedT = 0

function fireSounds(cur: RevealState, jumped: boolean): void {
  const prev = prevState
  prevState = cur
  if (!prev || jumped) return

  // 序幕：撕封 → 光柱 → 光爆
  if (prev.phase !== cur.phase) {
    if (cur.phase === 'tear') playRevealSound('tear')
    else if (cur.phase === 'pillar') playRevealSound('pillar')
    else if (cur.phase === 'flash') playRevealSound('flash')
    else if (cur.phase === 'burst') {
      playRevealSound('burst')
      duckMusic(3)
    }
  }

  // SSR 终幕：foil 镭射卡皮**套上**的那一下（事实，由 `t` 推导 ⇒ 边沿检测）
  const foilNow = cur.burst?.foil.visible ?? false
  const foilBefore = prev.burst?.foil.visible ?? false
  if (foilNow && !foilBefore) playRevealSound('foil')

  // 卡牌：翻面完成（揭示）
  for (let i = 0; i < cur.cards.length; i++) {
    const now = cur.cards[i]
    const before = prev.cards[i]
    if (!before) continue
    if (!now.revealed || before.revealed) continue
    if (now.tier === 'burst') {
      playRevealSound('rarity', 'SSR')
    } else if (now.tier === 'glow') {
      playRevealSound('rarity', 'SR')
    } else {
      playRevealSound('flip')
    }
  }
}

function loop(ts: number): void {
  if (!lastTs) lastTs = ts
  // 卡顿时限幅，避免一帧跳太多导致演出"瞬移"
  const dt = Math.min(64, ts - lastTs)
  lastTs = ts
  // 墙钟一直走（氛围动效用）；时间轴遇到闸门就冻结
  clock.value += dt
  if (!waiting.value) {
    const next = t.value + dt
    // 下一道闸门（尚未到达的 SSR 爆点结束点）
    const gate = plan.gates.find((g) => g > t.value)
    if (gate !== undefined && next >= gate) {
      // 精确落在闸门点上：画面停住，等玩家点击
      t.value = gate
      waiting.value = true
    } else {
      t.value = Math.min(plan.duration, next)
    }
  }
  const st = state.value
  // 时间跳变（跳过）时不要把「跳过的卡牌」当成逐张翻开，否则会齐响一片
  fireSounds(st, t.value - lastProjectedT > 150)
  lastProjectedT = t.value
  draw()
  if (st.done) {
    emit('finished')
    return
  }
  raf = requestAnimationFrame(loop)
}

/**
 * 舞台点击：
 * - 正停在闸门上（等玩家点击）→ **放行**：时间轴继续，演一段收束再翻下一张；
 * - 否则 → 直接跳到结算（等同右上角「跳过」）。
 */
function onStageClick(): void {
  if (waiting.value) {
    waiting.value = false
    return
  }
  skip()
}

function skip(): void {
  if (t.value >= plan.duration) return
  playRevealSound('skip')
  waiting.value = false
  t.value = plan.duration
  draw()
}

onMounted(() => {
  // 尊重「减少动态效果」的系统偏好：直接跳到结算
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      t.value = plan.duration
      emit('finished')
      return
    }
  } catch {
    // matchMedia 不可用：继续正常演出
  }
  playRevealSound('pack')
  raf = requestAnimationFrame(loop)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
})
</script>

<template>
  <div
    class="reveal"
    data-testid="gacha-reveal"
    :data-phase="state.phase"
    :style="rootStyle"
    @click="onStageClick"
  >
    <canvas ref="canvasRef" class="fx"></canvas>

    <!-- 序幕 · 卡包 -->
    <div v-if="state.pack.visible" class="pack-stage" data-testid="gacha-pack" :style="packStyle">
      <div class="pack">
        <div class="pack-sheen" :style="packSheenStyle"></div>
        <div class="pack-seal" :style="sealStyle"></div>
        <div class="pack-body">
          <div class="pack-sigil">{{ skin.sigil }}</div>
          <div class="pack-name">{{ title }}</div>
        </div>
        <div v-if="count" class="pack-count">×{{ count }}</div>
      </div>
    </div>

    <!-- 序幕 · 光柱 -->
    <div class="pillar" :style="pillarStyle"></div>

    <!-- 序幕 · 光爆 -->
    <div class="flash" :style="flashStyle"></div>

    <!-- 顶部标题 -->
    <div class="title" :style="titleStyle">{{ title }}</div>

    <!-- 放射光束 + 光环（仪式层） -->
    <div v-if="state.rays.visible" class="rays" :style="raysStyle"></div>
    <div v-if="state.aura.visible" class="aura" :style="auraStyle"></div>

    <!-- 星屑 -->
    <div class="twinkles">
      <i v-for="(tw, i) in twinkles" :key="i" :style="twinkleStyle(tw)"></i>
    </div>

    <!-- 卡阵 -->
    <div class="stage" :class="{ single: isSingle }" :style="stageStyle">
      <div v-for="(card, i) in state.cards" :key="i" class="slot" data-testid="gacha-reveal-card">
        <div class="entry" :style="entryStyle(i)">
          <div class="sway" :style="swayStyle(i)">
            <div class="card" :style="cardStyle(i)">
              <div class="face back">
                <span class="sigil">圣</span>
              </div>
              <div class="face front" :class="[`rarity-${rarityOf(i).toLowerCase()}`, { dup: !isNewOf(i) }]">
                <img class="art" :src="portraitOf(i)" :alt="nameOf(i)" />
                <span class="tag" :class="`tag-${rarityOf(i).toLowerCase()}`">{{ rarityOf(i) }}</span>
                <span v-if="!isNewOf(i)" class="dup-mark">重复</span>
                <span class="name">{{ nameOf(i) }}</span>
                <div class="sheen"></div>
              </div>
            </div>
          </div>
          <div v-if="card.glow > 0" class="glow" :style="glowStyle(i)"></div>
        </div>
      </div>
    </div>

    <!-- 全屏爆点 · 背景层（暗角 + 背光 + 白闪） -->
    <div v-if="state.burst" class="burst-bg" :style="burstStyle">
      <div class="burst-beam" :style="beamStyle"></div>
      <div class="flash burst-flash" :style="flashStyle"></div>
    </div>

    <!-- 爆点大字与主卡：画在粒子层之上，保持锐利 -->
    <div v-if="state.burst" class="burst-word" :style="wordStyle">SSR</div>
    <div v-if="state.burst" class="burst-card" :style="burstCardStyle" data-testid="gacha-burst">
      <img class="art" :src="portraitOf(burstIndex)" :alt="nameOf(burstIndex)" />
      <div class="burst-foil"></div>
      <div class="burst-meta">
        <span class="tag tag-ssr">SSR</span>
        <span class="name">{{ nameOf(burstIndex) }}</span>
        <span class="sub">{{ isNewOf(burstIndex) ? '新获得' : '重复转化' }}</span>
      </div>
      <!--
        foil 镭射卡皮（**终幕专属** —— 参考站 `.card.foil .foil-skin`）。
        ⚠ 实心虹彩整块盖住卡面 ⇒ `z-index` 要高于卡面与名牌，
          擦除（`--wipe`）由 `t` 推导；闪粉与扫光是**氛围**，走墙钟。
      -->
      <div
        v-if="state.burst.foil.visible"
        class="foil-skin"
        :style="foilSkinStyle(state.burst.foil)"
      >
        <i></i>
      </div>
    </div>

    <!-- 停住提示：爆点放完后画面停住，玩家点击才继续 -->
    <div
      v-if="state.burst && state.burst.waiting"
      class="hold-hint"
      data-testid="gacha-hold-hint"
      :style="holdHintStyle"
    >
      点击任意处继续
    </div>

    <button class="skip" data-testid="gacha-skip" @click.stop="skip">跳过</button>
  </div>
</template>

<style scoped>
.reveal {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: radial-gradient(circle at 50% 42%, #1d1811 0%, #0b0907 62%, #050403 100%);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  will-change: transform;
}

.reveal::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(
    ellipse 72% 44% at 50% 48%,
    rgba(232, 200, 122, 0.1) 0%,
    rgba(232, 200, 122, 0) 72%
  );
  pointer-events: none;
}

.fx {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  /* 画布压在爆点背景之上、卡片之下——否则粒子会被背景层盖住 */
  z-index: 3;
}

/* ── 序幕 · 卡包 ─────────────────────────────── */
.pack-stage {
  position: absolute;
  left: 50%;
  top: 46%;
  z-index: 4;
  width: 168px;
  aspect-ratio: 3 / 4.2;
  margin-left: -84px;
  margin-top: -235px;
  perspective: 900px;
  pointer-events: none;
}

.pack {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 10px;
  background: linear-gradient(165deg, color-mix(in srgb, var(--pack-base) 82%, #fff 18%) 0%, var(--pack-base) 46%, color-mix(in srgb, var(--pack-base) 72%, #000 28%) 100%);
  border: 1px solid var(--pack-edge);
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.5),
    0 18px 44px -18px rgba(0, 0, 0, 0.9),
    0 0 34px -6px color-mix(in srgb, var(--pack-edge) 55%, transparent);
  overflow: hidden;
}

.pack-sheen {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  background: linear-gradient(
    108deg,
    transparent 32%,
    rgba(255, 255, 255, 0.34) 47%,
    rgba(255, 255, 255, 0.08) 55%,
    transparent 66%
  );
  background-size: 260% 100%;
  background-repeat: no-repeat;
}

.pack-seal {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 17px;
  z-index: 4;
  background: linear-gradient(180deg, var(--pack-seal) 0%, color-mix(in srgb, var(--pack-seal) 62%, #000 38%) 100%);
  border-bottom: 1px solid color-mix(in srgb, var(--pack-edge) 70%, #000 30%);
  clip-path: polygon(
    0% 0%,
    100% 0%,
    100% 58%,
    93.33% 100%,
    86.66% 58%,
    80% 100%,
    73.33% 58%,
    66.66% 100%,
    60% 58%,
    53.33% 100%,
    46.66% 58%,
    40% 100%,
    33.33% 58%,
    26.66% 100%,
    20% 58%,
    13.33% 100%,
    6.66% 58%,
    0% 100%
  );
}

.pack-body {
  position: absolute;
  inset: 17px 0 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 8px 10px 12px;
}

.pack-sigil {
  width: 52%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, var(--pack-seal) 66%, transparent);
  background: radial-gradient(circle at 50% 38%, color-mix(in srgb, var(--pack-seal) 22%, transparent) 0%, transparent 62%);
  color: var(--pack-seal);
  font-size: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  letter-spacing: 0;
  box-shadow: inset 0 0 18px color-mix(in srgb, var(--pack-seal) 26%, transparent);
}

.pack-name {
  font-size: 12px;
  letter-spacing: 0.1em;
  color: var(--pack-seal);
  text-align: center;
  text-shadow: 0 0 12px color-mix(in srgb, var(--pack-seal) 46%, transparent);
  opacity: 0.92;
}

.pack-count {
  position: absolute;
  right: 6px;
  top: 22px;
  z-index: 5;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(6, 5, 4, 0.78);
  border: 1px solid color-mix(in srgb, var(--pack-edge) 62%, transparent);
  color: var(--pack-seal);
}

/* ── 序幕 · 光柱 / 光爆 ───────────────────────── */
.pillar {
  position: absolute;
  left: 50%;
  top: 46%;
  z-index: 1;
  width: 42%;
  height: 132%;
  transform: translate(-50%, -50%);
  background: linear-gradient(
    to bottom,
    rgba(255, 228, 166, 0) 0%,
    rgba(255, 228, 166, 0.12) 30%,
    rgba(255, 244, 214, 0.42) 50%,
    rgba(255, 228, 166, 0.12) 70%,
    rgba(255, 228, 166, 0) 100%
  );
  filter: blur(9px);
  pointer-events: none;
}

.flash {
  position: absolute;
  inset: 0;
  z-index: 5;
  background: radial-gradient(
    circle at 50% 46%,
    rgba(255, 253, 246, 0.92) 0%,
    rgba(255, 250, 240, 0.5) 45%,
    rgba(255, 240, 210, 0) 86%
  );
  pointer-events: none;
}

/* 顶部标题（卡池名） */
.title {
  position: absolute;
  top: 52px;
  z-index: 6;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 13px;
  letter-spacing: 0.32em;
  text-indent: 0.32em;
  color: var(--c-gold);
  pointer-events: none;
}

/* ── 仪式层 ─────────────────────────────────── */
.rays {
  position: absolute;
  left: 50%;
  top: 46%;
  width: 160vmax;
  height: 160vmax;
  margin: -80vmax 0 0 -80vmax;
  background: repeating-conic-gradient(
    from 0deg,
    rgba(255, 228, 166, 0.9) 0deg 1.8deg,
    rgba(255, 228, 166, 0) 1.8deg 8deg
  );
  mix-blend-mode: screen;
  -webkit-mask-image: radial-gradient(
    circle at 50% 50%,
    transparent 6%,
    rgba(0, 0, 0, 0.5) 20%,
    #000 42%,
    transparent 74%
  );
  mask-image: radial-gradient(
    circle at 50% 50%,
    transparent 6%,
    rgba(0, 0, 0, 0.5) 20%,
    #000 42%,
    transparent 74%
  );
  pointer-events: none;
}

.aura {
  position: absolute;
  left: 50%;
  top: 46%;
  width: 74%;
  aspect-ratio: 3 / 4;
  transform: translate(-50%, -50%);
  z-index: 0;
  border-radius: 30px;
  pointer-events: none;
  background: radial-gradient(closest-side, rgba(232, 200, 122, 0.72) 0%, transparent 100%);
  filter: blur(18px);
}

.twinkles {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  overflow: hidden;
}

.twinkles i {
  position: absolute;
  margin: calc(var(--s, 14px) / -2);
  opacity: 0;
  background: #fffbe8;
  clip-path: polygon(50% 0, 57% 43%, 100% 50%, 57% 57%, 50% 100%, 43% 57%, 0 50%, 43% 43%);
  filter: drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 5px #ffb52e);
}

/* ── 卡阵 ───────────────────────────────────── */
.stage {
  position: relative;
  z-index: 2;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 10px 8px;
  width: 100%;
  max-width: 404px;
  padding: 0 12px;
}

.stage.single {
  grid-template-columns: 1fr;
  max-width: 200px;
}

.slot {
  position: relative;
  aspect-ratio: 3 / 4;
  perspective: 760px;
}

.entry,
.sway {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  will-change: transform;
}

.card {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  will-change: transform;
}

.face {
  position: absolute;
  inset: 0;
  border-radius: 9px;
  overflow: hidden;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}

.face.back {
  background:
    radial-gradient(circle at 50% 42%, rgba(232, 200, 122, 0.16) 0%, rgba(232, 200, 122, 0) 58%),
    linear-gradient(160deg, #2c261c 0%, #191510 62%, #12100c 100%);
  border: 1px solid #4a4132;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sigil {
  width: 46%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1px solid rgba(232, 200, 122, 0.55);
  color: rgba(232, 200, 122, 0.9);
  font-size: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  letter-spacing: 0;
  box-shadow: inset 0 0 14px rgba(232, 200, 122, 0.28);
}

.face.front {
  transform: rotateY(180deg);
  border: 1px solid #3a342a;
  background: #14120f;
}

.face.front.rarity-ssr {
  border-color: #8a7233;
  box-shadow: 0 0 12px rgba(232, 200, 122, 0.5);
}

.face.front.rarity-sr {
  border-color: #46617f;
  box-shadow: 0 0 9px rgba(159, 198, 240, 0.4);
}

.face.front.dup .art {
  filter: saturate(0.55) brightness(0.78);
}

.art {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.face .tag {
  position: absolute;
  top: 3px;
  left: 3px;
  font-size: 9px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(8, 7, 5, 0.78);
  border: 1px solid;
  z-index: 2;
}

.dup-mark {
  position: absolute;
  top: 3px;
  right: 3px;
  font-size: 9px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(8, 7, 5, 0.78);
  border: 1px solid #4a4a52;
  color: var(--r-n);
  z-index: 2;
}

.face .name {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 2px 3px;
  font-size: 10px;
  text-align: center;
  color: var(--c-text);
  background: linear-gradient(to top, rgba(6, 5, 4, 0.94) 40%, rgba(6, 5, 4, 0));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  z-index: 2;
}

/* 落定后的扫光（氛围） */
.sheen {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  background: linear-gradient(
    108deg,
    transparent 30%,
    rgba(255, 255, 255, 0.26) 46%,
    rgba(255, 255, 255, 0.06) 54%,
    transparent 68%
  );
  background-size: 220% 100%;
  background-position: var(--sheen, 130%) 0;
  background-repeat: no-repeat;
}

/*
 * 虹彩底图。渐变指向对角、色带重复两遍，平移一块宽或高都正好相差一个色带周期，
 * 平铺后没有接缝。换成固定角度或只排一遍色带，流动时卡面上会露出彩色带。
 */
.foil-skin,
.burst-foil {
  background-image: repeating-linear-gradient(
    to bottom right,
    #ff3d7f 0%,
    #ff9f0a 8.333%,
    #ffd60a 16.667%,
    #22d39a 25%,
    #2f9bff 33.333%,
    #a855f7 41.667%,
    #ff3d7f 50%
  );
  background-size: 600% 600%;
}

/*
 * foil 镭射卡皮（**终幕大卡专属** —— 逐字对照参考站 `.card.foil .foil-skin`）。
 *
 * ⚠ 参考站的 foil 是**实心**虹彩蒙皮（`z-index:20`，整块盖住卡面），
 *   靠 `mask` + `--wipe` 擦除退场；卡阵里逐张翻的牌**从不加** foil。
 *   早先实现把实心蒙皮套到卡阵每张卡上 ⇒ 画面上出现「一块块整虹彩方块」，
 *   卡面完全看不见 —— 与参考站不符，已改回终幕专属。
 */
.foil-skin {
  position: absolute;
  inset: 0;
  z-index: 20;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
  -webkit-mask-image: linear-gradient(
    180deg,
    transparent calc(var(--wipe, -6%) - 6%),
    #000 calc(var(--wipe, -6%) + 6%)
  );
  mask-image: linear-gradient(
    180deg,
    transparent calc(var(--wipe, -6%) - 6%),
    #000 calc(var(--wipe, -6%) + 6%)
  );
}

/* 闪粉（参考站 `.foil-skin:before`，`mix-blend-mode:screen`） */
.foil-skin::before {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle, #fff 0 1px, transparent 1.5px) 0 0 / 14px 14px,
    radial-gradient(circle, #ffffffb0 0 1px, transparent 1.5px) 7px 7px / 14px 14px;
  opacity: var(--glitter, 1);
  mix-blend-mode: screen;
}

/* 扫光（参考站 `.foil-skin i`） */
.foil-skin i {
  position: absolute;
  inset: -50%;
  background: linear-gradient(105deg, transparent 40%, #ffffffd0 50%, transparent 60%);
  transform: translateX(var(--foil-sheen, -60%));
}

/*
 * SR 光晕环。
 *
 * ⚠ 环必须**贴着卡面**：外扩倍率过大时会盖到**邻卡**上，
 *   看起来像一只空的大蓝框（截图里一眼就能看出），不是「这张卡在发光」。
 *   `inset: -6%`（112%）× 最大 `scale 1.12` ⇒ 最多 1.25 倍卡面。
 */
.glow {
  position: absolute;
  inset: -6%;
  border: 2px solid rgba(159, 198, 240, 0.8);
  border-radius: 12px;
  pointer-events: none;
  z-index: 5;
}

/* ── SSR 全屏爆点 ─────────────────────────────── */
.burst-bg {
  position: absolute;
  inset: 0;
  overflow: hidden;
  z-index: 1;
}

.burst-beam {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 46%;
  height: 132%;
  background: linear-gradient(
    to bottom,
    rgba(255, 228, 166, 0) 0%,
    rgba(255, 228, 166, 0.14) 32%,
    rgba(255, 242, 208, 0.4) 50%,
    rgba(255, 228, 166, 0.14) 68%,
    rgba(255, 228, 166, 0) 100%
  );
  filter: blur(10px);
  pointer-events: none;
}

.burst-flash {
  z-index: 1;
}

.burst-card {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 4;
  width: 72%;
  max-width: 262px;
  border-radius: 14px;
  overflow: hidden;
  border: 2px solid var(--r-ssr);
  box-shadow:
    0 0 40px rgba(232, 200, 122, 0.75),
    0 0 90px rgba(232, 200, 122, 0.42);
  background: #100d09;
}

/* 爆点主卡的持续镭射 */
.burst-foil {
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  background-position: var(--foil-x, 0%) var(--foil-x, 0%);
  mix-blend-mode: screen;
  opacity: 0.34;
}

.burst-card .art {
  width: 100%;
  aspect-ratio: 3 / 4;
  object-fit: cover;
}

.burst-meta {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 8px 6px 9px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  background: linear-gradient(to top, rgba(5, 4, 3, 0.96) 46%, rgba(5, 4, 3, 0));
  z-index: 4;
}

.burst-meta .name {
  font-size: 15px;
  color: var(--c-gold-2);
  text-shadow: 0 0 14px rgba(232, 200, 122, 0.6);
}

.burst-meta .sub {
  font-size: 11px;
  color: var(--c-text-dim);
}

.burst-word {
  position: absolute;
  left: 50%;
  top: 17%;
  z-index: 4;
  font-size: 74px;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: transparent;
  background: linear-gradient(180deg, #fff8e6 0%, #f0d089 42%, #b98f3f 100%);
  -webkit-background-clip: text;
  background-clip: text;
  filter: drop-shadow(0 0 26px rgba(232, 200, 122, 0.85));
  pointer-events: none;
}

/* ── 驻留提示（SSR 爆点后停住）───────────────────── */
.hold-hint {
  position: absolute;
  left: 50%;
  bottom: 11%;
  transform: translateX(-50%);
  z-index: 5;
  font-size: 13px;
  letter-spacing: 0.22em;
  text-indent: 0.22em;
  color: var(--c-gold-2);
  text-shadow: 0 0 16px rgba(232, 200, 122, 0.55);
  pointer-events: none;
  white-space: nowrap;
}

/* ── 跳过 ─────────────────────────────────────── */
.skip {
  position: absolute;
  right: 14px;
  top: 14px;
  z-index: 6;
  padding: 6px 14px;
  font-size: 12px;
  color: var(--c-text-dim);
  border: 1px solid var(--c-line-2);
  border-radius: 999px;
  background: rgba(10, 9, 7, 0.72);
}
</style>
