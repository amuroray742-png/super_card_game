/**
 * 抽卡演出音效（**WebAudio 合成**：零素材、零依赖）。
 *
 * 合规说明：项目红线是「不做**配音**」——本模块只合成**无语音音效**
 * （蓄力嗡鸣 / 翻牌轻响 / 光效铃音 / 爆点轰鸣 / 撕封脆响 / 镭射扫频），
 * 不含任何人声与语音文本。
 *
 * 自动播放策略：移动端浏览器要求音频上下文必须在**用户手势**中创建或恢复，
 * 因此首次点击「购买并开包」时同步调用 `unlockAudio()`（此时仍在手势调用栈内）。
 * 解锁失败或环境不支持时全部静默降级，绝不影响抽卡流程。
 */
import type { Rarity } from '../../core/model/types.ts'

export type RevealSound =
  /** 卡包待机垫音 */
  | 'pack'
  /** 封口撕开（撕纸脆响） */
  | 'tear'
  /** 光柱升起的蓄力重音 */
  | 'pillar'
  /** 光爆 */
  | 'flash'
  | 'flip'
  | 'glow'
  /** 稀有度上行音阶 */
  | 'rarity'
  /** foil 镭射 */
  | 'foil'
  | 'burst'
  | 'skip'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null
let enabled = true

/** 浏览器是否支持 WebAudio */
function hasAudio(): boolean {
  return typeof window !== 'undefined' && typeof window.AudioContext !== 'undefined'
}

/**
 * 解锁音频上下文（必须在用户手势中调用）。
 *
 * 幂等：重复调用只做「恢复挂起状态」。
 */
export function unlockAudio(): void {
  if (!enabled || !hasAudio()) return
  try {
    if (!ctx) {
      ctx = new window.AudioContext()
      master = ctx.createGain()
      master.gain.value = 0.9
      master.connect(ctx.destination)
    }
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    // 环境不支持 / 被策略拦截：静默降级
    ctx = null
    master = null
  }
}

/** 开关音效（供设置项调用） */
export function setSoundEnabled(on: boolean): void {
  enabled = on
  if (!on && ctx && ctx.state === 'running') void ctx.suspend()
  if (on && ctx && ctx.state === 'suspended') void ctx.resume()
}

/** 当前是否可用（供表现层判断要不要提示） */
export function soundAvailable(): boolean {
  return enabled && hasAudio()
}

function getNoise(ctxRef: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer
  const len = Math.floor(ctxRef.sampleRate * 1.2)
  const buf = ctxRef.createBuffer(1, len, ctxRef.sampleRate)
  const data = buf.getChannelData(0)
  // 确定性白噪声：同一 seed 每次听感一致
  let seed = 0x2f6e2b1
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0
    data[i] = (seed / 0xffffffff) * 2 - 1
  }
  noiseBuffer = buf
  return buf
}

interface ToneOptions {
  type?: OscillatorType
  from: number
  to?: number
  duration: number
  gain?: number
  delay?: number
  /** 结束前的衰减占比（0 = 线性淡出，1 = 快速淡出） */
  curve?: number
}

function playTone(c: AudioContext, out: GainNode, o: ToneOptions): void {
  const start = c.currentTime + (o.delay ?? 0)
  const dur = Math.max(0.01, o.duration)
  const osc = c.createOscillator()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(Math.max(20, o.from), start)
  if (o.to !== undefined && o.to !== o.from) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), start + dur)
  }
  const g = c.createGain()
  const peak = o.gain ?? 0.12
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.02, dur * 0.2))
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(g)
  g.connect(out)
  osc.start(start)
  osc.stop(start + dur + 0.02)
}

interface NoiseOptions {
  duration: number
  gain?: number
  delay?: number
  /** 带通中心频率 */
  freq: number
  /** 扫向的截止频率 */
  sweepTo?: number
  type?: BiquadFilterType
}

function playNoise(c: AudioContext, out: GainNode, o: NoiseOptions): void {
  const start = c.currentTime + (o.delay ?? 0)
  const dur = Math.max(0.02, o.duration)
  const src = c.createBufferSource()
  src.buffer = getNoise(c)
  const filter = c.createBiquadFilter()
  filter.type = o.type ?? 'bandpass'
  filter.frequency.setValueAtTime(Math.max(40, o.freq), start)
  if (o.sweepTo !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, o.sweepTo), start + dur)
  }
  filter.Q.value = 1.1
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(o.gain ?? 0.08, start + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  src.connect(filter)
  filter.connect(g)
  g.connect(out)
  src.start(start)
  src.stop(start + dur + 0.02)
}

/**
 * 播放一次演出音效。
 *
 * 全部包在 try/catch 里——音效失败绝不能影响抽卡与演出。
 *
 * @param kind 音效种类
 * @param tier 稀有度（只有 `'rarity'` 用得上：SR 奏三音、SSR 奏五音 + 低频重音）
 */
export function playRevealSound(kind: RevealSound, tier?: Rarity): void {
  if (!enabled) return
  if (!ctx || !master) {
    unlockAudio()
    if (!ctx || !master) return
  }
  const c = ctx
  const out = master
  try {
    if (c.state === 'suspended') void c.resume()
    switch (kind) {
      case 'pack': {
        // 卡包待机：极轻的低频垫音（让序幕不至于全静音）
        playTone(c, out, { type: 'sine', from: 90, duration: 0.9, gain: 0.02 })
        playTone(c, out, { type: 'sine', from: 135, duration: 0.7, gain: 0.012, delay: 0.08 })
        break
      }
      case 'tear': {
        // 撕封：带通噪声上扫 + 三段短促脆响（模拟齿孔被撕开）
        playNoise(c, out, { duration: 0.26, gain: 0.1, freq: 1800, sweepTo: 5200, type: 'bandpass' })
        for (let i = 0; i < 3; i++) {
          playNoise(c, out, {
            duration: 0.05,
            gain: 0.085,
            freq: 2600 + i * 900,
            type: 'bandpass',
            delay: 0.04 + i * 0.075,
          })
        }
        break
      }
      case 'pillar': {
        // 光柱升起：低频锯齿上行 + 泛音，末端一记重音
        playTone(c, out, { type: 'sawtooth', from: 120, to: 780, duration: 0.5, gain: 0.05 })
        playTone(c, out, { type: 'sine', from: 240, to: 1560, duration: 0.46, gain: 0.03, delay: 0.05 })
        playNoise(c, out, { duration: 0.48, gain: 0.035, freq: 600, sweepTo: 4200, type: 'bandpass' })
        playTone(c, out, { type: 'sine', from: 196, to: 92, duration: 0.2, gain: 0.11, delay: 0.44 })
        break
      }
      case 'flash': {
        // 光爆：低频轰鸣 + 宽频爆炸 + 高频泛光
        playTone(c, out, { type: 'sine', from: 190, to: 38, duration: 0.9, gain: 0.2 })
        playNoise(c, out, { duration: 0.7, gain: 0.14, freq: 5200, sweepTo: 260, type: 'lowpass' })
        playTone(c, out, { type: 'triangle', from: 3136, duration: 0.4, gain: 0.035, delay: 0.02 })
        break
      }
      case 'flip': {
        // 翻牌：干脆的轻响
        playNoise(c, out, { duration: 0.09, gain: 0.07, freq: 2600 })
        playTone(c, out, { type: 'sine', from: 880, to: 1320, duration: 0.08, gain: 0.05 })
        break
      }
      case 'glow': {
        // SR 光效：两声泛音铃音
        playTone(c, out, { type: 'sine', from: 784, duration: 0.5, gain: 0.09 })
        playTone(c, out, { type: 'sine', from: 1175, duration: 0.42, gain: 0.06, delay: 0.05 })
        playTone(c, out, { type: 'triangle', from: 2350, duration: 0.3, gain: 0.025, delay: 0.02 })
        break
      }
      case 'rarity': {
        // 稀有度上行音阶：SR 三音、SSR 五音 + 低频重音
        const isSsr = tier === 'SSR'
        const notes = isSsr ? [784, 1046, 1318, 1568, 2093] : [784, 1046, 1318]
        for (let i = 0; i < notes.length; i++) {
          playTone(c, out, {
            type: 'sine',
            from: notes[i],
            duration: isSsr ? 0.5 : 0.36,
            gain: isSsr ? 0.075 : 0.06,
            delay: i * (isSsr ? 0.075 : 0.09),
          })
        }
        if (isSsr) {
          playTone(c, out, { type: 'sine', from: 196, to: 98, duration: 0.34, gain: 0.12, delay: 0.06 })
        }
        break
      }
      case 'foil': {
        // foil 镭射：四个失谐正弦上行扫频 + 噪声镭射扫
        const partials = [2200, 3100, 4700, 6300]
        for (let i = 0; i < partials.length; i++) {
          playTone(c, out, {
            type: 'sine',
            from: partials[i] * 0.72,
            to: partials[i] * 1.35,
            duration: 0.42,
            gain: 0.032,
            delay: i * 0.035,
          })
        }
        playNoise(c, out, { duration: 0.4, gain: 0.04, freq: 3400, sweepTo: 8800, type: 'bandpass' })
        break
      }
      case 'burst': {
        // SSR 爆点：低频轰鸣 + 宽频爆炸 + 高频泛光（分层叠加镭射）
        playTone(c, out, { type: 'sine', from: 190, to: 38, duration: 1.0, gain: 0.22 })
        playNoise(c, out, { duration: 0.85, gain: 0.16, freq: 5200, sweepTo: 260, type: 'lowpass' })
        playTone(c, out, { type: 'sine', from: 1568, duration: 0.62, gain: 0.07, delay: 0.03 })
        playTone(c, out, { type: 'sine', from: 2093, duration: 0.55, gain: 0.05, delay: 0.08 })
        playTone(c, out, { type: 'triangle', from: 3136, duration: 0.4, gain: 0.03, delay: 0.12 })
        playNoise(c, out, { duration: 0.5, gain: 0.045, freq: 4200, sweepTo: 9000, type: 'bandpass', delay: 0.05 })
        break
      }
      case 'skip': {
        playTone(c, out, { type: 'sine', from: 620, to: 190, duration: 0.18, gain: 0.06 })
        break
      }
    }
  } catch {
    // 静默降级
  }
}
