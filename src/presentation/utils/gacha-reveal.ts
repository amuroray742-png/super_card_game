/**
 * 开包演出的时间轴。不依赖 DOM，可在 Node 下单测。
 *
 * 蓄力 → 撕包 → 光爆 → 发牌 → 逐张翻牌 → 收尾。传说队员翻到时离开卡阵，单独登场，
 * 放完停在闸门点等玩家点击。
 *
 * 画面和音效都由时刻推导（铁律 #23）。跳过、快进只需改时刻。
 */
import type { Rarity } from '../../core/model/types.ts'
import type { GachaSound } from '../../core/config/audio.ts'
import { Rng } from '../../core/rng.ts'

/** 演出中的一张卡，内容来自服务端的招募结果 */
export interface RevealItem {
  heroId: string
  rarity: Rarity
  /** 是否首次获得 */
  isNew: boolean
}

export type RevealTier = 'plain' | 'glow' | 'burst'
export type RevealPhase =
  | 'pack' | 'tear' | 'flash' | 'deal' | 'flip' | 'omen' | 'burst' | 'hold' | 'release' | 'settle' | 'done'

export const REVEAL_TIMING = {
  /** 卡包蓄力，封口漏出的光预告本包最高稀有度 */
  PACK_MS: 1150,
  /** 撕开封口 */
  TEAR_MS: 460,
  /** 光爆，卡包同时退场 */
  FLASH_MS: 420,
  /** 单张卡从包口飞到卡位 */
  DEAL_MS: 400,
  DEAL_STEP_MS: 48,
  /** 发完牌到翻第一张 */
  DEAL_REST_MS: 160,
  FLIP_MS: 240,
  /** 史诗翻得慢一些 */
  GLOW_FLIP_MS: 480,
  /** 史诗翻开后多停一会儿再翻下一张 */
  GLOW_REST_MS: 260,
  GLOW_FX_MS: 760,
  STEP_MS: 35,
  /** 传说：卡背在原位震动漏光 */
  OMEN_MS: 760,
  /** 传说：卡背飞到画面中央 */
  RISE_MS: 380,
  /** 传说：正面裹着金箔 */
  FOIL_MS: 460,
  /** 传说：金箔揭开 */
  WIPE_MS: 720,
  /** 传说：揭完到停住 */
  LAND_MS: 420,
  /** 点击后大卡收回卡位 */
  RELEASE_MS: 440,
  /** 全部翻完后停留，整排扫一道光 */
  SETTLE_MS: 850,
} as const
const T = REVEAL_TIMING

export interface RevealEvent {
  index: number
  item: RevealItem
  tier: RevealTier
  startAt: number
  /** 普通和史诗：翻面完成。传说：大卡在中央亮相 */
  fxAt: number
  /** 特效结束。传说：闸门点 */
  fxEndAt: number
  /** 下一张最早可以开始的时刻 */
  endAt: number
}

export interface RevealPlan {
  events: RevealEvent[]
  /** 本包最高档位，决定蓄力漏光和光爆的颜色 */
  top: RevealTier
  dealAt: number
  flipAt: number
  /** 时间轴在这些时刻停住等点击 */
  gates: number[]
  settleAt: number
  duration: number
}

export function clamp01(v: number): number {
  return v > 0 ? Math.min(1, v) : 0
}
/** t 在 [from, from + dur] 内走完的比例 */
export const span = (t: number, from: number, dur: number) => clamp01((t - from) / dur)
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p

export const ease = {
  outCubic: (p: number) => 1 - (1 - p) ** 3,
  inCubic: (p: number) => p ** 3,
  inOut: (p: number) => (1 - Math.cos(Math.PI * p)) / 2,
  outBack: (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2,
}

export function revealTier(rarity: Rarity): RevealTier {
  return rarity === 'SSR' ? 'burst' : rarity === 'SR' ? 'glow' : 'plain'
}

export function planReveal(items: readonly RevealItem[]): RevealPlan {
  const tiers = items.map(item => revealTier(item.rarity))
  const dealAt = T.PACK_MS + T.TEAR_MS + T.FLASH_MS * 0.4
  const flipAt = dealAt + T.DEAL_MS + T.DEAL_STEP_MS * Math.max(0, items.length - 1) + T.DEAL_REST_MS
  let at = flipAt
  const events = items.map((item, index): RevealEvent => {
    const tier = tiers[index]
    const startAt = at
    let fxAt = startAt + T.FLIP_MS
    let fxEndAt = fxAt
    let endAt = fxAt + T.STEP_MS
    if (tier === 'glow') {
      fxAt = startAt + T.GLOW_FLIP_MS
      fxEndAt = fxAt + T.GLOW_FX_MS
      endAt = fxAt + T.GLOW_REST_MS
    } else if (tier === 'burst') {
      fxAt = startAt + T.OMEN_MS + T.RISE_MS
      fxEndAt = fxAt + T.FOIL_MS + T.WIPE_MS + T.LAND_MS
      endAt = fxEndAt + T.RELEASE_MS
    }
    at = endAt
    return { index, item, tier, startAt, fxAt, fxEndAt, endAt }
  })
  const settleAt = Math.max(at, ...events.map(e => (e.tier === 'burst' ? e.endAt : e.fxEndAt)))
  return {
    events,
    top: tiers.includes('burst') ? 'burst' : tiers.includes('glow') ? 'glow' : 'plain',
    dealAt,
    flipAt,
    gates: events.filter(e => e.tier === 'burst').map(e => e.fxEndAt),
    settleAt,
    duration: settleAt + T.SETTLE_MS,
  }
}

/** 点击画面后快进到的时刻：先到翻牌，再到下一位传说，最后到收尾。闸门点由组件单独放行。 */
export function nextStop(t: number, plan: RevealPlan): number {
  if (t < plan.dealAt) return plan.dealAt
  for (const e of plan.events) {
    if (e.tier !== 'burst' || t >= e.endAt) continue
    if (t < e.startAt) return e.startAt
    if (t < e.fxAt) return e.fxAt
    return t < e.fxEndAt ? e.fxEndAt : e.endAt
  }
  return t < plan.settleAt ? plan.settleAt : plan.duration
}

export interface RevealCardState {
  /** 发牌进度，0 时还在包里 */
  deal: number
  /** 0 = 卡背，1 = 正面 */
  flip: number
  /** 翻面时抬起的高度 0..1 */
  lift: number
  /** 史诗翻开后的光晕 0..1 */
  glow: number
  /** 传说登场前的漏光 0..1 */
  omen: number
  /** 大卡在中央时，卡位空出来 */
  away: boolean
}

export interface BurstState {
  event: RevealEvent
  /** 从卡位飞到中央 0..1 */
  rise: number
  /** 亮相后经过的毫秒数，亮相前为负 */
  age: number
  /** 金箔揭开的进度 0..1 */
  wipe: number
  /** 姓名落下 0..1 */
  named: number
  /** 正停住等点击 */
  waiting: boolean
  /** 收回卡位 0..1 */
  release: number
}

export interface RevealState {
  phase: RevealPhase
  /** 蓄力 0..1 */
  charge: number
  /** 撕开 0..1 */
  tear: number
  packVisible: boolean
  /** 光爆强度 0..1 */
  flash: number
  /** 聚焦到传说卡时，其余卡变暗的程度 0..1 */
  focus: number
  cards: RevealCardState[]
  burst: BurstState | null
  settle: number
  done: boolean
}

/** 瞬间冲到顶再落下 */
export function flashAt(p: number): number {
  if (p <= 0 || p >= 1) return 0
  return p < 0.12 ? p / 0.12 : (1 - (p - 0.12) / 0.88) ** 2.2
}

export function projectReveal(t: number, plan: RevealPlan): RevealState {
  const tearEnd = T.PACK_MS + T.TEAR_MS
  let burst: BurstState | null = null
  let focus = 0
  let phase: RevealPhase =
    t < T.PACK_MS ? 'pack'
    : t < tearEnd ? 'tear'
    : t < plan.dealAt ? 'flash'
    : t < plan.flipAt ? 'deal'
    : t < plan.settleAt ? 'flip'
    : t < plan.duration ? 'settle' : 'done'

  const cards = plan.events.map((e): RevealCardState => {
    const deal = span(t, plan.dealAt + e.index * T.DEAL_STEP_MS, T.DEAL_MS)
    if (e.tier !== 'burst') {
      const flip = span(t, e.startAt, e.fxAt - e.startAt)
      const glow = e.tier === 'glow' ? flashAt(span(t, e.fxAt - T.GLOW_FLIP_MS * 0.4, T.GLOW_FX_MS)) : 0
      return { deal, flip, lift: Math.sin(Math.PI * flip), glow, omen: 0, away: false }
    }
    const riseAt = e.startAt + T.OMEN_MS
    const active = t >= e.startAt && t < e.endAt
    if (active) {
      const release = t > e.fxEndAt ? span(t, e.fxEndAt, T.RELEASE_MS) : 0
      focus = Math.min(span(t, e.startAt, T.OMEN_MS * 0.6), 1 - release)
      phase = 'omen'
      if (t >= riseAt) {
        const waiting = Math.abs(t - e.fxEndAt) < 0.05
        burst = {
          event: e,
          rise: span(t, riseAt, T.RISE_MS),
          age: t - e.fxAt,
          wipe: span(t, e.fxAt + T.FOIL_MS, T.WIPE_MS),
          named: span(t, e.fxAt + T.FOIL_MS + T.WIPE_MS * 0.8, 260),
          waiting,
          release,
        }
        phase = waiting ? 'hold' : release > 0 ? 'release' : 'burst'
      }
    }
    return {
      deal,
      flip: t >= e.fxAt ? 1 : 0,
      lift: 0,
      glow: 0,
      omen: active ? span(t, e.startAt, T.OMEN_MS) : 0,
      away: active && t >= riseAt,
    }
  })

  return {
    phase,
    charge: span(t, 0, T.PACK_MS),
    tear: span(t, T.PACK_MS, T.TEAR_MS),
    packVisible: t < tearEnd + T.FLASH_MS * 0.5,
    flash: flashAt(span(t, tearEnd, T.FLASH_MS)),
    focus,
    cards,
    burst,
    settle: span(t, plan.settleAt, T.SETTLE_MS),
    done: t >= plan.duration,
  }
}

/** 震屏位移（px）。用正弦叠加，同一时刻结果相同。 */
export function shakeOffset(t: number, plan: RevealPlan): { x: number; y: number } {
  const tearEnd = T.PACK_MS + T.TEAR_MS
  const hit = (at: number, dur: number, px: number) => (t < at || t >= at + dur ? 0 : (1 - (t - at) / dur) ** 2 * px)
  let amp = hit(tearEnd, 320, plan.top === 'burst' ? 7 : 4)
  for (const e of plan.events) if (e.tier === 'burst') amp = Math.max(amp, hit(e.fxAt, 520, 11))
  return {
    x: (Math.sin(t * 0.071) + Math.sin(t * 0.163) * 0.5) * amp * 0.66,
    y: (Math.cos(t * 0.083) + Math.sin(t * 0.191) * 0.5) * amp * 0.66,
  }
}

export interface RevealCue {
  at: number
  name: GachaSound
  gain?: number
  rate?: number
}

/** 逐张翻牌的音阶，与招募音乐同为 D 小调五声，越翻越高 */
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22]

/** 整段演出的音效表。只播放正常经过的，快进和跳过不补播。 */
export function revealCues(plan: RevealPlan): RevealCue[] {
  const cues: RevealCue[] = [
    { at: 0, name: 'charge' },
    { at: T.PACK_MS, name: 'tear' },
    { at: T.PACK_MS + T.TEAR_MS, name: plan.top === 'burst' ? 'open-ssr' : plan.top === 'glow' ? 'open-sr' : 'open' },
    { at: plan.settleAt, name: 'finish' },
  ]
  for (const e of plan.events) {
    const wobble = 1 + ((e.index * 7) % 5 - 2) * 0.03
    cues.push({ at: plan.dealAt + e.index * T.DEAL_STEP_MS, name: 'deal', rate: wobble, gain: 0.7 })
    if (e.tier === 'burst') {
      cues.push(
        { at: e.startAt, name: 'omen' },
        { at: e.fxAt, name: 'ssr' },
        { at: e.fxAt + T.FOIL_MS, name: 'wipe' },
        { at: e.fxAt + T.FOIL_MS + T.WIPE_MS * 0.8, name: 'name' },
        { at: e.fxEndAt + 1, name: 'back' },
      )
    } else {
      cues.push({ at: e.startAt, name: 'flip', rate: wobble })
      const mid = (e.startAt + e.fxAt) / 2
      cues.push(e.tier === 'glow'
        ? { at: mid, name: 'sr' }
        : { at: mid, name: 'note', rate: 2 ** (SCALE[e.index % SCALE.length] / 12), gain: 0.8 })
    }
  }
  return cues.sort((a, b) => a.at - b.at)
}

/** 本帧经过的音效，区间为 (from, to] */
export function cuesBetween(cues: readonly RevealCue[], from: number, to: number): RevealCue[] {
  return cues.filter(c => c.at > from && c.at <= to)
}

export interface Spark {
  angle: number
  speed: number
  size: number
  delay: number
  /** 0..1，偏大的更亮 */
  tint: number
}

/** 同一种子得到同一组火花 */
export function sparks(seed: number, count: number): Spark[] {
  const rng = new Rng(seed)
  return Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * Math.PI * 2 + rng.float(-0.2, 0.2),
    speed: rng.float(0.3, 1.3),
    size: rng.float(1, 3.2),
    delay: rng.float(0, 90),
    tint: rng.float(0, 1),
  }))
}

/** 火花在 age 毫秒后的位置：先快后慢，末段下坠。x、y 为相对半径的比例。 */
export function sparkAt(s: Spark, age: number, life: number): { x: number; y: number; alpha: number; tail: number } | null {
  const p = (age - s.delay) / life
  if (p <= 0 || p >= 1) return null
  const dist = s.speed * ease.outCubic(p)
  return {
    x: Math.cos(s.angle) * dist,
    y: Math.sin(s.angle) * dist + 0.22 * p * p,
    alpha: (1 - p) ** 1.4,
    tail: s.speed * (1 - p) ** 2,
  }
}
