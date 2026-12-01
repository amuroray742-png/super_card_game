/**
 * 抽卡演出时间轴（纯逻辑，**零 DOM 依赖**，可在 Node 下单测）。
 *
 * 铁律 #20 / #23：演出是时间的纯函数 `f(t)`。
 * 整段演出先由 `planReveal()` 排成**事件表**，任意时刻的画面由
 * `projectReveal(t)` **推导**出来，不做增量累积状态。因此：
 * - 跳过 = 直接把 `t` 设到末尾；
 * - 倍速 = 时间缩放；
 * - 重播 = 清零。
 *
 * ## 视觉语言参考
 *
 * 本模块的编排参考 [100bcards.com](https://100bcards.com/) 的开包演出：
 * 卡包待机 → 封口撕开 → 光柱升起 → 光爆 + 放射光束 + 星屑 →
 * 逐张翻牌（5 种入场姿势轮换）→ SSR 全屏仪式（foil 镭射 + 大字 + 停住等点击）。
 *
 * ⚠ **参考站用 CSS `@keyframes`，这里必须用 JS 计算**：
 *   CSS `animation` 的优先级**高于行内样式**，会把行内的 `opacity` 淡出顶掉
 *   （AGENTS.md 铁律 #23 记过的坑：「召唤中」压在卡阵上）。
 *   所以下面每条关键帧都是「关键帧停点表 + 分段插值」，不是 CSS。
 *
 * 节奏常量属**表现层**，放本文件（不进 `core/config/economy.ts`，铁律 #20）。
 */
import type { Rarity } from '../../core/model/types.ts'
import { Rng } from '../../core/rng.ts'

// ─────────────────────────── 类型 ───────────────────────────

/** 演出中的一张卡（事实由 core 的抽卡结果给出，表现层不自行推导） */
export interface RevealItem {
  heroId: string
  rarity: Rarity
  /** 是否首次获得 */
  isNew: boolean
}

/** 特效档位 */
export type RevealTier = 'plain' | 'glow' | 'burst'

/** 入场姿势（参考站 5 种，按卡序轮换） */
export type EntryVariant = 0 | 1 | 2 | 3 | 4

export type RevealPhase =
  | 'pack'
  | 'tear'
  | 'pillar'
  | 'flash'
  | 'flip'
  | 'burst'
  | 'hold'
  | 'release'
  | 'settle'
  | 'done'

export interface RevealEvent {
  /** 卡序（0 起） */
  index: number
  item: RevealItem
  tier: RevealTier
  /** 入场姿势（按卡序轮换） */
  variant: EntryVariant
  /** 入场开始时刻 */
  startAt: number
  /** 入场结束时刻（落定） */
  entryEndAt: number
  /** 光效起点（落定后） */
  fxAt: number
  /** 光效**动画**结束时刻（burst 时即**闸门点**：画面停住等玩家点击） */
  fxEndAt: number
  /** 点击继续后的**收束**结束时刻（仅 burst 有值；其余等于 fxEndAt） */
  releaseEndAt: number
  /**
   * foil 镭射卡皮**套上**的时刻（仅 burst；其余为 -1）。
   *
   * ⚠ 参考站的 foil 是**终幕大卡专属**：`.foil-skin` 只在 tier=4（UR）的卡上生成，
   *   卡阵里那张张翻的牌**从不加** `.foil` 类 ⇒ 卡阵里不会有「整块虹彩盖住卡面」。
   */
  foilOnAt: number
  /** foil **开始擦除**的时刻（仅 burst） */
  foilDissolveAt: number
  /** foil **擦除完成**（卡面完全露出）的时刻（仅 burst） */
  foilEndAt: number
}

export interface RevealPlan {
  events: RevealEvent[]
  /** 参与全屏爆点的 SSR 事件（按时间序） */
  burstEvents: RevealEvent[]
  /**
   * **闸门点**：SSR 爆点动画结束的时刻。
   *
   * 时间轴推进到闸门点就**冻结**（画面停住等玩家点击），
   * 玩家点击放行后才继续往后翻卡。
   */
  gates: number[]
  /** 序幕结束时刻（撕封 + 光柱 + 光爆全部演完） */
  preludeEndAt: number
  /** 整段演出总时长（ms） */
  duration: number
}

/** 入场变换（全部为「归零 = 落定」的增量） */
export interface EntryTransform {
  tx: number
  ty: number
  rz: number
  ry: number
  rx: number
  s: number
}

/** foil 镭射卡皮状态 */
export interface FoilFrame {
  /** 是否可见 */
  visible: boolean
  /**
   * 遮罩擦除位置（百分比）。
   *
   * ⚠ 口径取参考站：`foil-wipe` 关键帧是 `--wipe: -6% → 106%`
   *   （`-6%` = 完全盖住卡面，`106%` = 完全退场）。
   *   配合 `mask: linear-gradient(180deg, transparent calc(--wipe - 6%), #000 calc(--wipe + 6%))`。
   */
  wipe: number
  /** 虹彩渐变的 background-position（百分比） */
  bgX: number
  bgY: number
}

/** foil 擦除的起点（完全盖住）——参考站 `@keyframes foil-wipe{0%{--wipe:-6%}}` */
export const FOIL_WIPE_START = -6
/** foil 擦除的终点（完全退场）——参考站 `@keyframes foil-wipe{100%{--wipe:106%}}` */
export const FOIL_WIPE_END = 106

/** 卡牌状态 */
export interface RevealCardState {
  /** 翻转进度 0..1（0 = 卡背，1 = 正面） */
  flip: number
  /** 正面是否已完全可见 */
  revealed: boolean
  /**
   * 入场不透明度 0..1。
   *
   * ⚠ **还没轮到的那张卡是透明的**：入场变换的「起点姿势」是歪的、
   *   小的（参考站的 `float-spin` 起点是 `translateY(130px) rotateY(-540deg) scale(.35)`），
   *   若直接摆在网格里，未轮到的卡会歪七扭八地杵在那儿。
   *   所以「没开始」= 透明；轮到了才淡入并开始演。
   */
  opacity: number
  /** 光效强度 0..1（无光效为 0） */
  glow: number
  tier: RevealTier
  /** 入场姿势 */
  variant: EntryVariant
  /** 入场进度 0..1（1 = 已落定） */
  entry: number
  /** 入场变换 */
  transform: EntryTransform
}

/** 卡包序幕状态 */
export interface PackFrame {
  visible: boolean
  opacity: number
  scale: number
  offsetY: number
  /** 扫光位置（百分比） */
  sheen: number
  /** 封口撕开角度（deg） */
  sealAngle: number
  /** 封口撕开位移（px） */
  sealOffsetY: number
  /** 封口透明度 */
  sealOpacity: number
}

/** 放射光束状态 */
export interface RaysFrame {
  visible: boolean
  rotate: number
  opacity: number
}

/** 光环状态 */
export interface AuraFrame {
  visible: boolean
  opacity: number
  scale: number
}

/** 星屑状态 */
export interface TwinkleFrame {
  x: number
  y: number
  opacity: number
  scale: number
  rot: number
  size: number
}

export interface RevealState {
  phase: RevealPhase
  /** 序幕：卡包 */
  pack: PackFrame
  /** 序幕：光柱 */
  pillar: { opacity: number; scaleX: number }
  /** 序幕：光爆（0..1） */
  flash: number
  /** 放射光束（跟着当前仪式档） */
  rays: RaysFrame
  /** 光环（跟着当前仪式档） */
  aura: AuraFrame
  /** 星屑（跟着当前仪式档） */
  twinkles: TwinkleFrame[]
  /** 卡牌状态 */
  cards: RevealCardState[]
  /**
   * 当前进行中的全屏爆点（SSR）：
   *  progress = 爆点动画进度；release = 点击继续后的收束进度；waiting = 是否正停住等点击；
   *  foil = 终幕大卡的镭射卡皮；cardOn = 主卡是否已登场（foil 套上之前不露卡面）
   */
  burst: {
    event: RevealEvent
    progress: number
    release: number
    waiting: boolean
    foil: FoilFrame
    cardOn: boolean
  } | null
  /** 收尾进度 0..1 */
  settle: number
  done: boolean
}

// ─────────────────────────── 节奏常量 ───────────────────────────

export const REVEAL_TIMING = {
  /** 序幕 · 卡包封面待机（微摆 + 扫光） */
  PACK_HOLD_MS: 520,
  /** 序幕 · 封口撕开 + 卡包飞出 */
  TEAR_MS: 520,
  /** 序幕 · 光柱升起 */
  PILLAR_MS: 560,
  /** 序幕 · 光爆 */
  FLASH_MS: 620,
  /** 相邻卡牌的入场间隔 */
  STEP_MS: 120,
  /** 卡牌淡入时长（从透明到完全显现） */
  CARD_FADE_IN_MS: 140,
  /** SR 光效时长（与后续翻牌重叠，不阻塞） */
  GLOW_MS: 560,
  /** SSR 全屏爆点**动画**时长（**独占时间**，阻塞后续翻牌） */
  BURST_MS: 1150,
  /**
   * 玩家点击「继续」后的**收束**时长（爆点层淡出）。
   *
   * 爆点动画放完后画面**停住等玩家点击**（无限期，不自动结束），
   * 点击后才演这一段收束，再翻下一张卡。
   */
  RELEASE_MS: 340,
  /** 收尾（光效落定）时长 */
  SETTLE_MS: 260,
  /**
   * SSR 终幕 · foil 镭射卡皮**套上**的延迟（从爆点起点算）。
   *
   * ⚠ 对齐参考站的终幕节奏：先「光爆 + 大字砸下」，再让主卡**裹着镭射卡皮**登场。
   */
  BURST_FOIL_DELAY_MS: 240,
  /**
   * SSR 终幕 · foil 卡皮**停留**时长（实心虹彩整块盖住卡面）。
   *
   * 参考站：`.foil` → `.dissolve` 之间隔了 1100ms。
   */
  BURST_FOIL_HOLD_MS: 760,
  /** SSR 终幕 · foil **擦除**退场时长（卡面随之逐段露出） */
  BURST_FOIL_WIPE_MS: 720,
  /** SSR 终幕 · foil 落定后到**闸门点**的一小拍 */
  BURST_LAND_MS: 140,
} as const

/**
 * 各档位的**入场时长**（ms）。
 *
 * ⚠ 低稀有度压得更短（U5）：十连里绝大多数是 N/R，
 *   每张都拖满会把演出拖到十几秒。
 */
export const ENTRY_MS_BY_TIER: Record<RevealTier, number> = {
  plain: 240,
  glow: 380,
  burst: 460,
}

/** 震屏最大位移（px） */
export const SHAKE_MAX_PX = 9

// ─────────────────────────── 工具 ───────────────────────────

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/** 缓动函数集合（纯函数，供表现层取用） */
export const ease = {
  outCubic: (p: number): number => 1 - Math.pow(1 - p, 3),
  inCubic: (p: number): number => p * p * p,
  inOutSine: (p: number): number => -(Math.cos(Math.PI * p) - 1) / 2,
  /** 带回弹的入场 */
  outBack: (p: number): number => {
    const c1 = 1.70158
    const c3 = c1 + 1
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2)
  },
  /** 光爆强度：瞬间冲到顶再缓慢落下 */
  burst: (p: number): number => {
    const x = clamp01(p)
    if (x < 0.12) return x / 0.12
    return Math.pow(1 - (x - 0.12) / 0.88, 1.7)
  },
}

/**
 * 三次贝塞尔缓动（与 CSS `cubic-bezier(x1,y1,x2,y2)` 等价）。
 *
 * ⚠ 参考站的入场动画全部用 `cubic-bezier(...)`——
 *   要复刻那条「先冲出去再稳稳落下」的节奏，就得真的解这条曲线，
 *   而不是拿现成的 ease 凑。
 *
 * 纯函数、无 DOM：先用牛顿迭代解 x(t)，不收敛再退回二分。
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (p: number) => number {
  const A = (a: number, b: number) => 1 - 3 * b + 3 * a
  const B = (a: number, b: number) => 3 * b - 6 * a
  const C = (a: number) => 3 * a
  const calc = (t: number, a: number, b: number) => ((A(a, b) * t + B(a, b)) * t + C(a)) * t
  const slope = (t: number, a: number, b: number) => 3 * A(a, b) * t * t + 2 * B(a, b) * t + C(a)

  return (p: number): number => {
    const x = clamp01(p)
    if (x === 0 || x === 1) return x
    // 牛顿迭代（曲线在典型参数下单调，10 次足够）
    let t = x
    for (let i = 0; i < 10; i++) {
      const d = slope(t, x1, x2)
      if (Math.abs(d) < 1e-6) break
      const err = calc(t, x1, x2) - x
      if (Math.abs(err) < 1e-6) return calc(t, y1, y2)
      t -= err / d
    }
    // 二分兜底
    let lo = 0
    let hi = 1
    t = x
    for (let i = 0; i < 24; i++) {
      const v = calc(t, x1, x2)
      if (Math.abs(v - x) < 1e-6) break
      if (v > x) hi = t
      else lo = t
      t = (lo + hi) / 2
    }
    return calc(t, y1, y2)
  }
}

/** 稀有度 → 特效档位 */
export function revealTier(rarity: Rarity): RevealTier {
  if (rarity === 'SSR') return 'burst'
  if (rarity === 'SR') return 'glow'
  return 'plain'
}

/** 卡序 → 入场姿势（参考站 5 种轮换） */
export function entryVariantOf(index: number): EntryVariant {
  return (((index % 5) + 5) % 5) as EntryVariant
}

// ─────────────────────────── 关键帧插值 ───────────────────────────

/**
 * 关键帧停点。
 *
 * `at` 为该停点在动画里的归一化位置；其余为可动画属性。
 * 缺省属性按「从上一停点继承」处理。
 */
interface KeyStop {
  at: number
  tx?: number
  ty?: number
  rz?: number
  ry?: number
  rx?: number
  s?: number
}

/**
 * 按停点表插值出某个属性的值。
 *
 * 段内用 `easing` 缓动 —— 与 CSS 行为一致：
 * `animation-timing-function` 作用于**每一段关键帧区间**，不是整段。
 */
function sampleStops(stops: KeyStop[], p: number, easing: (x: number) => number): KeyStop {
  const x = clamp01(p)
  if (stops.length === 0) return { at: 0 }
  if (x <= stops[0].at) return { ...stops[0], at: x }
  const last = stops[stops.length - 1]
  if (x >= last.at) return { ...last, at: x }

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    if (x < a.at || x > b.at) continue
    const span = b.at - a.at
    const u = span <= 0 ? 0 : (x - a.at) / span
    const e = easing(u)
    const pick = (key: 'tx' | 'ty' | 'rz' | 'ry' | 'rx' | 's'): number => {
      const av = a[key] ?? b[key] ?? 0
      const bv = b[key] ?? a[key] ?? 0
      return av + (bv - av) * e
    }
    return {
      at: x,
      tx: pick('tx'),
      ty: pick('ty'),
      rz: pick('rz'),
      ry: pick('ry'),
      rx: pick('rx'),
      s: pick('s'),
    }
  }
  return { ...last, at: x }
}

// ─────────────────────────── 入场姿势 ───────────────────────────

/**
 * 5 种入场姿势的关键帧停点（移植参考站的 `rise-in` / `soft-flip` /
 * `float-spin` / `bloom-spin` / `nova-spin`）。
 */
export const ENTRY_STOPS: Record<EntryVariant, KeyStop[]> = {
  // v0 · 自下升起
  0: [
    { at: 0, ty: 40, rx: 18, s: 0.55 },
    { at: 1, ty: 0, rx: 0, s: 1 },
  ],
  // v1 · 柔和翻面
  1: [
    { at: 0, ty: 40, ry: -180, s: 0.82 },
    { at: 1, ty: 0, ry: 0, s: 1 },
  ],
  // v2 · 旋转浮起
  2: [
    { at: 0, ty: 130, ry: -540, rz: -10, s: 0.35 },
    { at: 0.52, ty: -22, ry: -24, rz: -4, s: 1.1 },
    { at: 0.7, ty: 4, ry: 4, rz: 2, s: 0.98 },
    { at: 1, ty: 0, ry: 0, rz: 0, s: 1 },
  ],
  // v3 · 绽放旋转
  3: [
    { at: 0, ty: 90, ry: -720, rz: -16, s: 0.4 },
    { at: 0.46, ty: 0, ry: -300, rz: 0, s: 1.28 },
    { at: 0.6, ty: 0, ry: -340, rz: 0, s: 0.94 },
    { at: 0.8, ty: -6, ry: -12, rz: 0, s: 1.03 },
    { at: 1, ty: 0, ry: 0, rz: 0, s: 1 },
  ],
  // v4 · 新星爆发（最夸张）
  4: [
    { at: 0, ty: 60, ry: -1260, rz: -30, s: 0 },
    { at: 0.46, ty: 0, ry: -360, rz: 4, s: 1.32 },
    { at: 0.6, ty: 0, ry: -340, rz: 1, s: 0.94 },
    { at: 0.8, ty: 0, ry: -10, rz: 0, s: 1.04 },
    { at: 1, ty: 0, ry: 0, rz: 0, s: 1 },
  ],
}

/** 每种姿势的缓动（与参考站的 `cubic-bezier(...)` 一致） */
const ENTRY_EASINGS: Record<EntryVariant, (p: number) => number> = {
  0: cubicBezier(0.22, 0.8, 0.24, 1),
  1: cubicBezier(0.25, 0.8, 0.25, 1),
  2: cubicBezier(0.2, 0.75, 0.2, 1),
  3: cubicBezier(0.16, 0.8, 0.2, 1),
  4: cubicBezier(0.14, 0.8, 0.2, 1),
}

/** 归零的入场变换（= 落定姿态） */
export const NEUTRAL_ENTRY: EntryTransform = { tx: 0, ty: 0, rz: 0, ry: 0, rx: 0, s: 1 }

/**
 * 推导入场变换。
 *
 * @param variant 姿势
 * @param p       入场进度 0..1（1 = 已落定 ⇒ 变换归零）
 */
export function entryTransform(variant: EntryVariant, p: number): EntryTransform {
  const v = sampleStops(ENTRY_STOPS[variant], p, ENTRY_EASINGS[variant])
  return {
    tx: v.tx ?? 0,
    ty: v.ty ?? 0,
    rz: v.rz ?? 0,
    ry: v.ry ?? 0,
    rx: v.rx ?? 0,
    s: v.s ?? 1,
  }
}

// ─────────────────────────── 落定后的待机 ───────────────────────────

/**
 * 落定后的**微摆 + 扫光**（移植参考站 `sway 9s`）。
 *
 * ⚠ 这是**氛围**动效：它不改变任何演出事实（卡片仍是「已翻开」），
 *   所以组件可以用墙钟驱动它。
 *
 * @param t      墙钟（ms）
 * @param phase  每张卡的相位偏移（ms），避免所有卡同步摆
 */
export function swayAt(t: number, phase = 0): { rx: number; ry: number; sheen: number } {
  const PERIOD = 9000
  const p = (((t + phase) % PERIOD) + PERIOD) % PERIOD / PERIOD
  const stops: KeyStop[] = [
    { at: 0, rx: 0, ry: 0, s: 130 },
    { at: 0.42, rx: 0, ry: 0, s: 130 },
    { at: 0.58, rx: 2, ry: -8, s: 80 },
    { at: 0.8, rx: -1.5, ry: 8, s: 5 },
    { at: 1, rx: 0, ry: 0, s: 130 },
  ]
  const v = sampleStops(stops, p, ease.inOutSine)
  return { rx: v.rx ?? 0, ry: v.ry ?? 0, sheen: v.s ?? 130 }
}

// ─────────────────────────── foil 镭射 ───────────────────────────

/**
 * foil 镭射卡皮状态（**终幕大卡专属**）。
 *
 * 参考站的原始实现（逐字对照）：
 * - `at(4000,()=>{card.classList.add('foil');present();})` —— 主卡**裹着**镭射卡皮登场；
 * - `.card.foil .foil-skin` 是一层**实心**虹彩渐变（`z-index:20`，盖住卡面）；
 * - `at(5100,()=>{card.classList.add('dissolve')})` —— 开始擦除；
 * - `@keyframes foil-wipe{0%{--wipe:-6%}100%{--wipe:106%}}` —— 擦除区间；
 * - `at(6400,()=>{card.classList.remove('foil','dissolve')})` —— 落定，卡面完全露出。
 *
 * ⚠ 卡阵里逐张翻的牌**没有** foil（参考站 `.foil-skin` 只在 tier=4 的卡上生成，
 *   而卡阵那张张翻的牌只加 `reveal-N` 类）——所以这里是**终幕专属**的蒙皮。
 *
 * @param t           当前时刻
 * @param foilOnAt    套上蒙皮的时刻
 * @param dissolveAt  开始擦除的时刻
 * @param dissolveEnd 擦除完成（落定）的时刻
 */
export function foilAt(
  t: number,
  foilOnAt: number,
  dissolveAt: number,
  dissolveEnd: number,
): FoilFrame {
  // 虹彩渐变的流动（参考站 `foil-flow` 1.6s 走完 300%）
  const cycle = ((t % 1600) + 1600) % 1600
  const bgX = (cycle / 1600) * 300
  const bgY = (cycle / 1600) * 300

  if (t < foilOnAt) return { visible: false, wipe: FOIL_WIPE_START, bgX, bgY }
  if (t < dissolveAt) return { visible: true, wipe: FOIL_WIPE_START, bgX, bgY }
  if (t < dissolveEnd) {
    // 参考站的 `foil-wipe` 是 **linear**
    const u = (t - dissolveAt) / Math.max(1, dissolveEnd - dissolveAt)
    return {
      visible: true,
      wipe: FOIL_WIPE_START + (FOIL_WIPE_END - FOIL_WIPE_START) * u,
      bgX,
      bgY,
    }
  }
  return { visible: false, wipe: FOIL_WIPE_END, bgX, bgY }
}

// ─────────────────────────── 序幕（卡包 → 撕封 → 光柱 → 光爆） ───────────────────────────

/** 撕开卡包：参考站 `pack-out .5s cubic-bezier(.5,0,.9,.4)` */
const PACK_OUT_STOPS: KeyStop[] = [
  { at: 0, ty: 0, s: 1 },
  { at: 0.35, ty: -8, s: 1.04 },
  { at: 1, ty: 110, s: 0.82 },
]

/** 光柱：参考站 `pillar 1.5s ease-in both` */
const PILLAR_STOPS: KeyStop[] = [
  { at: 0, s: 0.02 },
  { at: 0.18, s: 0.05 },
  { at: 0.46, s: 0.16 },
  { at: 0.56, s: 1.1 },
  { at: 1, s: 1.5 },
]

/**
 * 卡包序幕状态。
 *
 * @param t       当前时刻
 * @param holdMs  待机时长
 * @param tearMs  撕开时长
 */
export function packAt(t: number, holdMs = REVEAL_TIMING.PACK_HOLD_MS, tearMs = REVEAL_TIMING.TEAR_MS): PackFrame {
  const idle: PackFrame = {
    visible: true,
    opacity: 1,
    scale: 1,
    offsetY: 0,
    sheen: 130,
    sealAngle: 0,
    sealOffsetY: 0,
    sealOpacity: 1,
  }
  if (t < holdMs) {
    // 待机：轻微起伏 + 扫光（氛围，由墙钟驱动即可）
    const bob = Math.sin((t / 1000) * 1.6)
    return { ...idle, scale: 1 + bob * 0.012, offsetY: bob * 5, sheen: 130 - ((t % 2600) / 2600) * 125 }
  }
  if (t >= holdMs + tearMs) {
    return { ...idle, visible: false, opacity: 0 }
  }

  // 撕封 + 飞出
  const u = (t - holdMs) / tearMs
  const eased = cubicBezier(0.5, 0, 0.9, 0.4)(u)
  const v = sampleStops(PACK_OUT_STOPS, eased, (x) => x)
  // 封口在前 45% 被撕开并掀走
  const sealU = clamp01(u / 0.45)
  return {
    visible: true,
    opacity: u < 0.5 ? 1 : 1 - clamp01((u - 0.5) / 0.5),
    scale: v.s ?? 1,
    offsetY: v.ty ?? 0,
    sheen: 130 - eased * 125,
    sealAngle: -150 * ease.outCubic(sealU),
    sealOffsetY: -70 * ease.outCubic(sealU),
    sealOpacity: 1 - clamp01((sealU - 0.6) / 0.4),
  }
}

/** 光柱状态（`opacity 0→1→0`，`scaleX` 走参考站的停点） */
export function pillarAt(t: number, startAt: number, dur = REVEAL_TIMING.PILLAR_MS): { opacity: number; scaleX: number } {
  if (t < startAt || t >= startAt + dur) return { opacity: 0, scaleX: 0.02 }
  const u = (t - startAt) / dur
  const v = sampleStops(PILLAR_STOPS, u, ease.inOutSine)
  // 参考站：18% 前完全透明，之后 1 → 到 100% 归零
  const opacity = u < 0.18 ? 0 : u < 0.56 ? 1 : 1 - clamp01((u - 0.56) / 0.44)
  return { opacity, scaleX: v.s ?? 0.02 }
}

/** 光爆强度（0..1）：瞬间冲到顶再快速落下 */
export function flashAt(t: number, startAt: number, dur = REVEAL_TIMING.FLASH_MS): number {
  if (t < startAt || t >= startAt + dur) return 0
  const u = (t - startAt) / dur
  if (u < 0.1) return u / 0.1
  return Math.pow(1 - (u - 0.1) / 0.9, 2.4)
}

// ─────────────────────────── 光束 / 光环 / 星屑 ───────────────────────────

/** 档位 → 光环基础不透明度（参考站 `.aura` 的分档） */
export const AURA_BASE: Record<RevealTier, number> = {
  plain: 0.22,
  glow: 0.45,
  burst: 0.62,
}

/**
 * 放射光束状态。
 *
 * 参考站：SR 用 `rays-in`（弱，2.4s 后降到 .12），
 * SSR/UR 用 `rays-keep`（强，1.2s 后停在 .38），都配一条无限旋转的 `spin`。
 */
export function raysAt(t: number, tier: RevealTier, since: number): RaysFrame {
  if (tier === 'plain') return { visible: false, rotate: 0, opacity: 0 }
  const age = t - since
  if (age < 0) return { visible: false, rotate: 0, opacity: 0 }
  const isStrong = tier === 'burst'
  const spinPeriod = isStrong ? 30000 : 40000
  const rotate = ((t / spinPeriod) * 360) % 360
  let opacity: number
  if (isStrong) {
    // rays-keep：0 → .75（40%）→ .38
    const u = clamp01(age / 1200)
    opacity = u < 0.4 ? (u / 0.4) * 0.75 : 0.75 + ((u - 0.4) / 0.6) * (0.38 - 0.75)
  } else {
    // rays-in：0 → .5（25%）→ .12
    const u = clamp01(age / 2400)
    opacity = u < 0.25 ? (u / 0.25) * 0.5 : 0.5 + ((u - 0.25) / 0.75) * (0.12 - 0.5)
  }
  return { visible: true, rotate, opacity }
}

/** 光环状态（`aura 3.6s ease-in-out infinite`：scale .97 ↔ 1.04） */
export function auraAt(t: number, tier: RevealTier, since: number): AuraFrame {
  if (t < since) return { visible: false, opacity: 0, scale: 1 }
  const period = 3600
  const p = (((t - since) % period) + period) % period / period
  const scale = 0.97 + (1.04 - 0.97) * (0.5 - 0.5 * Math.cos(p * Math.PI * 2))
  return { visible: true, opacity: AURA_BASE[tier], scale }
}

/** 星屑参数（同一 seed → 同一组参数，可复现） */
export interface TwinkleSpec {
  x: number
  y: number
  size: number
  /** 周期（ms） */
  period: number
  /** 起始延迟（ms） */
  delay: number
  /** 自转角速度（deg / s） */
  spin: number
}

/** 生成星屑（参考站 `.twinkles i`） */
export function twinkleSpecs(seed: number, count: number): TwinkleSpec[] {
  const rng = new Rng(seed)
  const out: TwinkleSpec[] = []
  for (let i = 0; i < count; i++) {
    out.push({
      x: rng.float(0.06, 0.94),
      y: rng.float(0.08, 0.9),
      size: rng.float(8, 20),
      period: rng.float(1800, 3200),
      delay: rng.float(0, 2600),
      spin: rng.float(-24, 24),
    })
  }
  return out
}

/** 星屑的关键帧（参考站 `twinkle`：opacity 0→1→.55→.95→0） */
const TWINKLE_STOPS: KeyStop[] = [
  { at: 0, s: 0.15 },
  { at: 0.4, s: 1 },
  { at: 0.55, s: 0.7 },
  { at: 0.7, s: 0.9 },
  { at: 1, s: 0 },
]

/** 星屑在 `t` 时刻的状态 */
export function twinkleAt(spec: TwinkleSpec, t: number): TwinkleFrame {
  const period = spec.period
  const local = (((t - spec.delay) % period) + period) % period / period
  const v = sampleStops(TWINKLE_STOPS, local, ease.inOutSine)
  const scale = v.s ?? 0
  return {
    x: spec.x,
    y: spec.y,
    opacity: scale <= 0 ? 0 : scale >= 1 ? 1 : Math.min(1, scale * 1.15),
    scale,
    rot: spec.spin * (t / 1000),
    size: spec.size,
  }
}

// ─────────────────────────── 事件表 ───────────────────────────

/**
 * 把抽卡结果排成演出事件表。
 *
 * 排期规则：
 * - 序幕（卡包待机 → 撕封 → 光柱 → 光爆）演完才开始翻第一张；
 * - 逐张翻牌：一张落定后才翻下一张（**一次只翻一张**）；
 * - 入场姿势按卡序轮换 5 种；
 * - `SR` 的光效与后续翻牌**重叠**（不阻塞）；
 * - `SSR` 的全屏爆点**独占**时间：爆点结束前，下一张卡不翻；
 * - 爆点动画放完后到达**闸门点**：时间轴冻结，画面停住等玩家点击；
 *   玩家点击后演一小段收束，再翻下一张。
 */
export function planReveal(items: readonly RevealItem[]): RevealPlan {
  const events: RevealEvent[] = []
  const preludeEndAt =
    REVEAL_TIMING.PACK_HOLD_MS + REVEAL_TIMING.TEAR_MS + REVEAL_TIMING.PILLAR_MS + REVEAL_TIMING.FLASH_MS
  let t: number = preludeEndAt

  for (const [index, item] of items.entries()) {
    const tier = revealTier(item.rarity)
    const variant = entryVariantOf(index)
    const startAt = t
    const entryEndAt = startAt + ENTRY_MS_BY_TIER[tier]
    const fxAt = entryEndAt
    // foil 镭射卡皮（**终幕专属**）：裹着登场 → 停留 → 擦除 → 落定
    const foilOnAt = tier === 'burst' ? fxAt + REVEAL_TIMING.BURST_FOIL_DELAY_MS : -1
    const foilDissolveAt = tier === 'burst' ? foilOnAt + REVEAL_TIMING.BURST_FOIL_HOLD_MS : -1
    const foilEndAt = tier === 'burst' ? foilDissolveAt + REVEAL_TIMING.BURST_FOIL_WIPE_MS : -1
    // 闸门点 = foil 落定之后（停住时卡面已经完全露出来）
    const fxEndAt =
      tier === 'burst'
        ? foilEndAt + REVEAL_TIMING.BURST_LAND_MS
        : tier === 'glow'
          ? fxAt + REVEAL_TIMING.GLOW_MS
          : fxAt
    // 爆点：动画放完即闸门点（停住等点击），点击后演一段收束再翻下一张
    const releaseEndAt = tier === 'burst' ? fxEndAt + REVEAL_TIMING.RELEASE_MS : fxEndAt
    events.push({
      index,
      item,
      tier,
      variant,
      startAt,
      entryEndAt,
      fxAt,
      fxEndAt,
      releaseEndAt,
      foilOnAt,
      foilDissolveAt,
      foilEndAt,
    })
    // 一次只翻一张：普通卡等落定 + 一点间隔；SSR 等爆点收束完
    t = tier === 'burst' ? releaseEndAt : entryEndAt + REVEAL_TIMING.STEP_MS
  }

  const last = events[events.length - 1]
  const tail = last ? Math.max(last.entryEndAt, last.releaseEndAt) : preludeEndAt
  return {
    events,
    burstEvents: events.filter((e) => e.tier === 'burst'),
    // 闸门点 = 爆点动画结束的时刻（时间轴推进到这里就冻结）
    gates: events.filter((e) => e.tier === 'burst').map((e) => e.fxEndAt),
    preludeEndAt,
    duration: tail + REVEAL_TIMING.SETTLE_MS,
  }
}

// ─────────────────────────── 状态推导 ───────────────────────────

/** SR 光效包络：快起慢落 */
export function glowEnvelope(age: number, dur = REVEAL_TIMING.GLOW_MS): number {
  if (age < 0 || age > dur) return 0
  return Math.sin(Math.PI * Math.pow(age / dur, 0.45))
}

/**
 * 推导 `t` 时刻的演出状态。
 *
 * ⚠ 这是**唯一**的状态来源——组件只维护时间量 `t`，画面全部由本函数算出。
 *
 * 「停住等点击」也在这里表达：时间轴被冻结在**闸门点**（`plan.gates` 的值）时，
 * `burst.waiting` 为 true（此时 `t` 恰好等于该闸门点）；
 * 玩家点击放行后时间轴继续，`burst.release` 推进收束淡出。
 */
export function projectReveal(t: number, plan: RevealPlan): RevealState {
  const cards: RevealCardState[] = plan.events.map((e) => {
    const started = t >= e.startAt
    const entry = clamp01((t - e.startAt) / (e.entryEndAt - e.startAt))
    const transform = entry >= 1 ? { ...NEUTRAL_ENTRY } : entryTransform(e.variant, entry)
    // 翻牌进度：入场的前半段完成翻转
    const flip = clamp01((t - e.startAt) / Math.max(1, (e.entryEndAt - e.startAt) * 0.55))
    return {
      flip,
      revealed: t >= e.startAt + (e.entryEndAt - e.startAt) * 0.55,
      // 没轮到 = 透明（见 RevealCardState.opacity 的说明）
      opacity: started ? clamp01((t - e.startAt) / REVEAL_TIMING.CARD_FADE_IN_MS) : 0,
      glow: e.tier === 'glow' ? glowEnvelope(t - e.fxAt) : 0,
      tier: e.tier,
      variant: e.variant,
      entry,
      transform,
    }
  })

  let burst: RevealState['burst'] = null
  for (const e of plan.burstEvents) {
    if (t >= e.fxAt && t < e.releaseEndAt) {
      // 停在闸门点上 = 冻住等玩家点击（时间轴精确落在闸门，误差 < 0.05ms）
      const waiting = t >= e.fxEndAt && t - e.fxEndAt < 0.05
      burst = {
        event: e,
        // 动画进度：停住时停在 1
        progress: clamp01((t - e.fxAt) / REVEAL_TIMING.BURST_MS),
        // 收束进度：停住时为 0，点击放行后才推进
        release: waiting ? 0 : clamp01((t - e.fxEndAt) / REVEAL_TIMING.RELEASE_MS),
        waiting,
        // foil 镭射卡皮（终幕专属）
        foil: foilAt(t, e.foilOnAt, e.foilDissolveAt, e.foilEndAt),
        // 主卡是否已登场（foil 套上之前不露卡面 —— 参考站的 `present()`）
        cardOn: t >= e.foilOnAt,
      }
    }
  }

  // 序幕三段
  const pack = packAt(t)
  const pillarStart = REVEAL_TIMING.PACK_HOLD_MS + REVEAL_TIMING.TEAR_MS
  const pillar = pillarAt(t, pillarStart)
  const flashStart = pillarStart + REVEAL_TIMING.PILLAR_MS
  const flash = flashAt(t, flashStart)

  // 仪式（光束 / 光环 / 星屑）跟着**当前正在登场的那张卡**
  let ceremony: RevealEvent | null = null
  for (const e of plan.events) {
    if (t >= e.startAt) ceremony = e
    else break
  }
  const ceremonyTier: RevealTier = ceremony ? ceremony.tier : 'plain'
  const ceremonySince = ceremony ? ceremony.fxAt : 0
  const rays = ceremony ? raysAt(t, ceremonyTier, ceremonySince) : { visible: false, rotate: 0, opacity: 0 }
  const aura = ceremony ? auraAt(t, ceremonyTier, ceremonySince) : { visible: false, opacity: 0, scale: 1 }

  const settle = clamp01((t - (plan.duration - REVEAL_TIMING.SETTLE_MS)) / REVEAL_TIMING.SETTLE_MS)

  let phase: RevealPhase
  if (burst) phase = burst.waiting ? 'hold' : burst.release > 0 ? 'release' : 'burst'
  else if (t < REVEAL_TIMING.PACK_HOLD_MS) phase = 'pack'
  else if (t < pillarStart) phase = 'tear'
  else if (t < flashStart) phase = 'pillar'
  else if (t < plan.preludeEndAt) phase = 'flash'
  else if (t >= plan.duration) phase = 'done'
  else if (t >= plan.duration - REVEAL_TIMING.SETTLE_MS) phase = 'settle'
  else phase = 'flip'

  return {
    phase,
    pack,
    pillar,
    flash,
    rays,
    aura,
    twinkles: [],
    cards,
    burst,
    settle,
    done: phase === 'done',
  }
}

// ─────────────────────────── 震屏 ───────────────────────────

/**
 * 震屏位移（px）。
 *
 * 用正弦叠加而非 `Math.random`——保证 `f(t)` 可复现、可单测。
 */
export function shakeOffset(t: number, plan: RevealPlan): { x: number; y: number } {
  let amp = 0
  for (const e of plan.burstEvents) {
    if (t >= e.fxAt && t < e.fxEndAt) {
      const p = (t - e.fxAt) / REVEAL_TIMING.BURST_MS
      amp = Math.max(amp, ease.burst(p) * SHAKE_MAX_PX)
    }
  }
  if (amp <= 0.01) return { x: 0, y: 0 }
  return {
    x: (Math.sin(t * 0.037) + Math.sin(t * 0.089) * 0.55) * amp * 0.62,
    y: (Math.cos(t * 0.041) + Math.sin(t * 0.113) * 0.45) * amp * 0.62,
  }
}

// ─────────────────────────── 粒子 ───────────────────────────

export interface BurstParticle {
  /** 初始角度（弧度） */
  angle: number
  /** 初速度（相对舞台短边的比例 / 秒） */
  speed: number
  /** 初始半径（px 基准，由表现层按舞台缩放） */
  size: number
  /** 自转角速度（弧度 / 秒） */
  spin: number
  /** 延迟（ms） */
  delay: number
  /** 色相偏移 0..1（0 = 主色，1 = 高光白） */
  tint: number
}

/** 爆点粒子参数（同一 seed → 同一组参数，可复现） */
export function burstParticles(seed: number, count: number): BurstParticle[] {
  const rng = new Rng(seed)
  const out: BurstParticle[] = []
  for (let i = 0; i < count; i++) {
    // 角度均匀铺开 + 抖动，避免出现规则圆环
    const angle = (i / count) * Math.PI * 2 + rng.float(-0.16, 0.16)
    out.push({
      angle,
      speed: rng.float(0.55, 1.45),
      size: rng.float(2.6, 7),
      spin: rng.float(-7, 7),
      delay: rng.float(0, 130),
      tint: rng.float(0, 1),
    })
  }
  return out
}

export interface ParticleFrame {
  /** 相对舞台中心的偏移（比例，1 = 舞台短边的一半） */
  x: number
  y: number
  alpha: number
  size: number
  rot: number
}

/** 粒子在 `age` 毫秒后的位置（纯函数） */
export function particleAt(p: BurstParticle, age: number, life = 900): ParticleFrame {
  if (age < p.delay) return { x: 0, y: 0, alpha: 0, size: 0, rot: 0 }
  const local = (age - p.delay) / life
  if (local >= 1) return { x: 0, y: 0, alpha: 0, size: 0, rot: 0 }
  const dist = p.speed * local
  // 轻微下坠，让爆点有「炸开再落」的重力感
  const gravity = 0.35 * local * local
  return {
    x: Math.cos(p.angle) * dist,
    y: Math.sin(p.angle) * dist + gravity,
    alpha: Math.pow(1 - local, 1.6),
    size: p.size * (1 - local * 0.55),
    rot: p.spin * (age / 1000),
  }
}

export interface ChargeMote {
  /** 横向位置 0..1 */
  x: number
  /** 上升速度（屏幕高度 / 秒） */
  speed: number
  size: number
  /** 起始相位 0..1 */
  phase: number
  /** 横向漂移 */
  drift: number
}

/** 蓄力阶段的上升光点（同一 seed → 同一组参数） */
export function chargeMotes(seed: number, count: number): ChargeMote[] {
  const rng = new Rng(seed)
  const out: ChargeMote[] = []
  for (let i = 0; i < count; i++) {
    out.push({
      x: rng.float(0.08, 0.92),
      speed: rng.float(0.18, 0.55),
      size: rng.float(1, 2.8),
      phase: rng.float(0, 1),
      drift: rng.float(-0.05, 0.05),
    })
  }
  return out
}

export interface MoteFrame {
  x: number
  y: number
  alpha: number
  size: number
}

/** 光点在 `t` 时刻的位置（纯函数，y 从 1 升到 0） */
export function moteAt(m: ChargeMote, t: number): MoteFrame {
  const phase = (m.phase + (t / 1000) * m.speed) % 1
  const y = 1 - phase
  const fade = Math.min(1, phase * 4) * Math.min(1, (1 - phase) * 3.2)
  return {
    x: m.x + Math.sin((t / 1000) * 1.4 + m.phase * 6.28) * m.drift,
    y,
    alpha: Math.max(0, fade) * 0.9,
    size: m.size,
  }
}
