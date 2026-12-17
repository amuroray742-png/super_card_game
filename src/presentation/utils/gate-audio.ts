import { fullCut, type GatePlan } from './gate-director.ts'
import { startedCount } from './battle-timeline.ts'
import { weaponShot } from './gate-weapons.ts'
import { elementSound } from './gate-elements.ts'
import { duetAt, fullDuet } from './gate-ensemble.ts'
import type { CloseupMode, Element } from '../../core/model/types.ts'
import type { GateStyle, GateTechnique } from '../../core/config/art.ts'

let context: AudioContext | undefined

/** 移动端只在点击挑战、试映或播放按钮的同步调用栈中解锁。 */
export function unlockBattleSound(enabled: boolean) {
  if (!enabled || typeof AudioContext === 'undefined') return
  try {
    context ??= new AudioContext()
    if (context.state === 'suspended') void context.resume().catch(() => {})
  } catch {
    /* 静音降级 */
  }
}

const note: Record<Element, number> = { 金: 740, 木: 523, 水: 392, 火: 294, 土: 147 }
const phrases: Record<GateStyle | GateTechnique, number[]> = {
  dune: [196, 294, 392, 587],
  spur: [147, 220, 330, 440],
  quill: [330, 440, 659, 494],
  edict: [262, 392, 523, 784],
  statute: [587, 494, 294, 247],
  reform: [294, 392, 494, 659],
  ox: [110, 165, 98, 55],
  hawkeye: [1319, 988, 740, 494],
  wall: [165, 247, 330, 494],
  banquet: [165, 82, 55, 49],
  night: [988, 740, 440, 294],
  mace: [247, 165, 110, 73],
  pact: [330, 494, 392, 247],
  wealth: [523, 784, 1047, 1568],
  mirror: [1047, 784, 523, 659],
  truce: [247, 370, 494, 587],
  codex: [330, 392, 523, 659],
  lodestone: [740, 554, 1108, 831],
  type: [294, 247, 196, 147],
  paper: [440, 494, 784, 880],
  cosmos: [392, 587, 880, 1175],
  pilgrimage: [262, 392, 494, 659],
  bronze: [220, 165, 110, 65],
  elegy: [784, 659, 494, 392],
  annals: [440, 587, 740, 880],
  academy: [494, 659, 988, 1319],
  jade: [330, 494, 554, 659],
  harvest: [349, 440, 523, 698],
  sails: [220, 294, 440, 587],
  heart: [262, 330, 523, 659],
  fortress: [130, 196, 98, 65],
  herbal: [523, 698, 880, 1047],
  peaks: [330, 440, 587, 784],
  orbit: [392, 587, 784, 1175],
  manual: [220, 330, 294, 440],
  solar: [330, 494, 659, 988],
  salvo: [165, 110, 73, 55],
  laurel: [392, 494, 587, 784],
  pincer: [196, 294, 147, 98],
  fulcrum: [294, 440, 220, 587],
  banner: [440, 554, 659, 880],
  lamp: [659, 988, 831, 1319],
  cipher: [880, 440, 880, 220],
  volley: [1175, 988, 784, 392],
  flood: [247, 370, 494, 740],
  route: [330, 440, 494, 659],
  fleet: [392, 587, 740, 988],
  scope: [1175, 1760, 880],
  glider: [294, 370, 494, 587],
  guard: [196, 247, 294, 392],
  fire: [147, 220, 330, 587],
  gravity: [659, 330, 165, 82],
  radium: [740, 1047, 988, 1480],
  decoy: [587, 440, 294, 147],
  rush: [493, 740, 987, 1480],
  senate: [262, 330, 392, 523],
  logic: [370, 554, 740, 1109],
  pulse: [523, 784, 659, 1047],
  rampart: [147, 196, 294, 392],
  dialogue: [440, 659, 494, 740],
  quake: [147, 110, 73, 37],
  standard: [220, 330, 440, 660],
  ink: [880, 1175, 659, 440],
  coil: [494, 988, 740, 1480],
  leaf: [523, 659, 784, 1047],
  scroll: [294, 440, 587, 880],
  dragon: [440, 660, 1320],
  roar: [130, 98, 65, 49],
  falcon: [1568, 1175, 784],
  woodbird: [294, 587, 440, 880],
  trigram: [659, 494, 330],
  lute: [523, 659, 784, 1047, 1319],
}

/** 音效仅消费实际连续播放经过的区间。暂停、跳转、跳过均丢弃余音。 */
export class GateAudio {
  private output?: GainNode
  private breeze?: AudioBufferSourceNode

  stop() {
    this.breeze?.stop()
    this.breeze = undefined
    this.output?.disconnect()
    this.output = undefined
  }

  play(plan: GatePlan, from: number, to: number, speed: number, win: boolean, mode: CloseupMode) {
    const { tl, casts } = plan
    const ctx = context
    if (!ctx || ctx.state !== 'running' || to <= from) return
    if (!this.output) {
      this.output = ctx.createGain()
      this.output.gain.value = 0.25
      this.output.connect(ctx.destination)
      const air = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
      const samples = air.getChannelData(0)
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.sin(i * i * 0.013) * (0.08 + 0.035 * Math.sin((2 * Math.PI * i) / samples.length))
      }
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 480
      const src = ctx.createBufferSource()
      src.buffer = air
      src.loop = true
      src.connect(filter).connect(this.output)
      src.start()
      this.breeze = src
    }
    const bus = this.output
    function tone(start: number, end: number, seconds: number, volume: number, pan = 0, delay = 0) {
      if (!ctx) return
      const when = ctx.currentTime + delay
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(start, when)
      osc.frequency.exponentialRampToValueAtTime(end, when + seconds)
      gain.gain.setValueAtTime(0, when)
      gain.gain.linearRampToValueAtTime(volume, when + 0.007)
      gain.gain.exponentialRampToValueAtTime(0.001, when + seconds)
      osc.connect(gain)
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner()
        p.pan.value = pan
        gain.connect(p).connect(bus)
      } else gain.connect(bus)
      osc.start(when)
      osc.stop(when + seconds)
    }
    if (!from && tl.roster.some((u) => u.mechanic)) tone(123, 38, 1.1, 0.7)
    if (speed <= 2) {
      if (tl.duel) {
        const { outro, mvp } = tl.duel
        if (!from && to > 0) {
          tone(145, 55, 0.52 / speed, 0.4, -0.55)
          tone(185, 64, 0.52 / speed, 0.4, 0.55, 0.21 / speed)
          tone(780, 460, 0.57 / speed, 0.16, 0, 0.64 / speed)
        }
        if (!win && from <= outro && to > outro) tone(233, 64, 1.13 / speed, 0.41)
        if (mvp && from <= mvp.at && to > mvp.at) {
          for (const [i, hz] of [330, 494, 659].entries())
            tone(hz, hz, 0.6 / speed, 0.2, 0, (i * 0.12) / speed)
        }
      }
      for (const cue of plan.boss?.cues ?? []) {
        if (cue.at >= to) break
        if (cue.at < from) continue
        if (plan.boss?.atlas === 'empyrean') {
          // 按起盾、碎裂、退场分配音程。终击和弦止于死亡窗口内，跳转时统一断开。
          const bells =
            cue.kind === 'arrival'
              ? [110, 165, 330, 494]
              : cue.kind === 'guard'
                ? [392, 587, 784]
                : cue.kind === 'break'
                  ? [1568, 1175, 659, 196]
                  : cue.kind === 'fall'
                    ? [220, 330, 440, 659, 880, 1320]
                    : []
          const gap = cue.kind === 'fall' ? 0.27 : 0.115
          bells.forEach((hz, i) =>
            tone(hz * 1.014, hz, 0.57 / speed, 0.19, i % 2 ? -0.3 : 0.3, (i * gap) / speed),
          )
          if (cue.kind === 'fall' || cue.kind === 'break') tone(154, 35, 0.7 / speed, 0.58)
          continue
        }
        if (cue.kind === 'arrival') {
          tone(61, 34, 0.65 / speed, 0.48, 0, 0.54 / speed)
          tone(132, 47, 0.42 / speed, 0.25, 0, 0.56 / speed)
        } else if (cue.kind === 'summon') {
          const slot = tl.roster.find((u) => u.id === cue.event.entry.targetId)?.slot
          const pan = slot === undefined ? 0 : ((slot % 3) - 1) * 0.6
          if (plan.boss?.atlas === 'weaver') {
            for (const [i, n] of [523, 784, 1047, 1319].entries())
              tone(n * 1.03, n, 0.42 / speed, 0.14, pan, (i * 0.071) / speed)
          } else {
            tone(112, 396, 0.4 / speed, 0.28, pan)
            tone(784, 587, 0.29 / speed, 0.18, pan, 0.23 / speed)
          }
        } else if (cue.kind === 'regen') {
          for (const [i, n] of [294, 440, 587, 880].entries())
            tone(n * 0.85, n, 0.46 / speed, 0.2, 0, (i * 0.085) / speed)
        } else if (cue.kind === 'immunity') {
          if (cue.event.entry.immuneElement === '火') {
            tone(226, 68, 0.29 / speed, 0.28)
            tone(83, 177, 0.21 / speed, 0.21, 0, 0.05 / speed)
          } else {
            for (const [i, hz] of [1175, 1760, 2349].entries())
              tone(hz, hz * 0.98, 0.27 / speed, 0.12, 0, (i * 0.043) / speed)
          }
        } else if (cue.kind === 'thorns') {
          const slot = plan.contacts.get(cue.at)?.target.slot
          const pan = slot === undefined ? 0 : ((slot % 3) - 1) * 0.52
          tone(670, 166, 0.16 / speed, 0.26, pan)
          tone(193, 60, 0.23 / speed, 0.19, pan, 0.035 / speed)
        } else if (cue.kind === 'charge' && plan.boss?.atlas === 'watcher') {
          tone(146, 73, 0.7 / speed, 0.32)
          tone(293, 147, 0.5 / speed, 0.15, 0, 0.17 / speed)
        } else if (cue.kind === 'enrage') {
          tone(66, 176, 0.43 / speed, 0.44)
          tone(157, 38, 0.73 / speed, 0.48, 0, 0.39 / speed)
        } else if (cue.kind === 'release') {
          if (plan.boss?.atlas === 'watcher') tone(64, 458, 0.58 / speed, 0.37)
          else tone(520, 1740, 0.48 / speed, 0.15)
        } else if (cue.kind === 'fall') {
          tone(146, 34, 0.79 / speed, 0.6)
          tone(1120, 180, 0.33 / speed, 0.31, 0, 0.2 / speed)
          for (const [i, pitch] of [440, 659, 880].entries())
            tone(pitch, pitch * 0.99, 0.64 / speed, 0.19, 0, (0.79 + i * 0.095) / speed)
          for (let j = 0; j < 7; j++)
            tone(180 - j * 16, 32, 0.49 / speed, 0.26, Math.sin(j * 4) * 0.7, (0.28 + j * 0.11) / speed)
        } else if (cue.kind === 'break') {
          for (let j = 0; j < 4; j++)
            tone(1520 + j * 330, 850, 0.34 / speed, 0.14, j % 2 ? 0.47 : -0.47, (j * 0.043) / speed)
        }
      }
      for (const hit of plan.boss?.impacts ?? []) {
        if (hit.at >= from && hit.at < to) {
          if (plan.boss?.atlas === 'watcher') {
            const slot = tl.roster.find((u) => u.id === hit.entry.targetId)?.slot
            tone(832, 124, 0.23 / speed, 0.17, slot === undefined ? 0 : ((slot % 3) - 1) * 0.56)
          } else {
            tone(1140, 55, 0.18, 0.32)
            tone(102, 30, 0.65 / speed, 0.55)
          }
        }
      }
      for (let i = Math.max(0, startedCount(casts, from) - 1); i < casts.length; i++) {
        const cast = casts[i]
        if (cast.at >= to) break
        if (cast.at >= from && cast.ultimate && fullCut(cast, mode, speed)) {
          const pitch = note[cast.ultimate.actor.element]
          tone(92, 39, 0.49 / speed, 0.47)
          tone(pitch / 2, pitch, 0.58 / speed, 0.14, 0, 0.19 / speed)
          tone(pitch * 1.5, pitch * 0.5, 0.19 / speed, 0.15, 0, 0.81 / speed)
        }
        const leap = cast.leap
        const shot = weaponShot(cast)
        if (shot && shot.at >= from && shot.at < to) {
          const [, , rise, fall] = shot.tones
          tone(rise, fall, (shot.hit - shot.at) / (1000 * speed), 0.16)
        }
        const technique = cast.ultimate?.motion
        const contact = leap?.hit.at ?? cast.contact
        if (
          technique &&
          contact >= from &&
          contact < to &&
          !(leap?.hit ?? cast.targets[0])?.entry.immuneElement
        ) {
          phrases[technique].forEach((hz, i) =>
            tone(hz, hz * 0.994, 0.24 / speed, 0.16, 0, (i * 0.059) / speed),
          )
        }
        if (!leap || leap.end < from) continue
        const launch = leap.takeoff
        const hit = leap.hit.at
        const actor = tl.roster.find((u) => u.id === cast.entry.actorId)
        const pan = actor ? ((actor.slot % 3) - 1) * 0.46 : 0
        if (launch >= from && launch < to) {
          const pitch = leap.style === 'cleave' ? 180 : leap.style === 'thrust' ? 325 : 465
          tone(pitch, pitch * 2.6, (hit - launch) / (1000 * speed), 0.14, pan)
        }
        if (hit >= from && hit < to && !leap.hit.entry.absorbed && !leap.hit.entry.immuneElement) {
          if (leap.style === 'cleave') tone(108, 36, 0.21, 0.46, pan)
          else tone(leap.style === 'thrust' ? 970 : 1350, 234, 0.12, 0.22, pan)
        }
      }
    }
    const first = Math.max(0, startedCount(tl.events, from) - 1)
    for (let i = first; i < tl.events.length && tl.events[i].at < to; i++) {
      if (tl.events[i].at < from) continue
      const e = tl.events[i].entry
      const actor = tl.roster.find((u) => u.id === e.actorId)
      const pan = actor ? ((actor.slot % 3) - 1) * 0.46 : 0
      if (e.bond && speed <= 2) {
        const cue = duetAt(plan.duets, tl.events[i].at)?.cue
        if (cue) {
          const a = note[cue.actor.element],
            b = note[cue.partner.element]
          const gap = (fullDuet(cue, mode, speed) ? 0.21 : 0.078) / speed
          tone(a * 0.77, a, 0.24 / speed, 0.21, -0.48)
          tone(b * 1.18, b, 0.26 / speed, 0.21, 0.48, gap)
          const root = cue.target.side === 'enemy' ? 196 : 392
          for (const interval of [1, 1.5, 2])
            tone(root * interval, root * interval, 0.31 / speed, 0.14, 0, gap * 2)
        }
      } else if (e.kind === 'skill' && actor) {
        const n = note[actor.element]
        if (e.charge?.spent) {
          tone(n / 2, n, 0.32, 0.33, pan)
          tone(n * 1.5, n * 2, 0.25, 0.17, pan, 0.06)
        } else if (speed < 4) tone(140, 74, 0.11, 0.24, pan)
      } else if (e.shieldState?.broken || e.kind === 'interrupt') tone(1080, 90, 0.21, 0.36, pan)
      else if (e.kind === 'telegraph') tone(118, 310, 0.44, 0.4)
      else if (speed < 4 && e.condition) {
        const pitch = { stun: 840, silence: 416, poison: 645, burn: 183, mark: 302 }[e.condition]
        tone(pitch, pitch * (e.amount ? 0.53 : 1.46), 0.18 / speed, 0.12, pan)
      } else if (speed < 4 && e.amount > 0) {
        if (e.kind === 'heal') tone(560, 860, 0.21, 0.18, pan)
        if (e.kind === 'damage' && e.bossCue !== 'thorns') {
          const contact = plan.contacts.get(tl.events[i].at)
          if (contact) {
            const [start, end] = elementSound[contact.actor.element]
            tone(start, end, 0.18 / speed, 0.11, pan, 0.017 / speed)
          }
          if (contact?.kind === 'crit') {
            tone(2190, 1640, 0.13 / speed, 0.17, pan)
            tone(1568, 1510, 0.24 / speed, 0.13, -pan, 0.036 / speed)
          }
          if (contact && contact.combo > 1) {
            const pitch = 440 * 2 ** (Math.min(contact.combo - 1, 6) / 3)
            tone(pitch * 0.8, pitch, 0.17 / speed, 0.31, pan)
            tone(pitch * 1.5, pitch * 1.5, 0.19 / speed, 0.14, pan, 0.048 / speed)
          }
          if (contact?.finisher) tone(110, 41, 0.41 / speed, 0.36, 0, 0.057 / speed)
          if (e.absorbed) tone(470, 210, 0.15, 0.24, pan)
          else if (contact?.kind === 'crit' || contact?.kind === 'heavy') {
            tone(contact.kind === 'crit' ? 1450 : 720, 135, 0.095, 0.27, pan)
            tone(180, 32, 0.32 / speed, 0.66, pan, 0.025 / speed)
          } else tone(165, 39, 0.15, 0.44, pan)
        }
      }
    }
    if (win && tl.victoryAt !== undefined && from <= tl.victoryAt && to > tl.victoryAt && speed <= 2) {
      // 跟随转身、举手与落地，跳过或回跳不补播。
      for (const [i, hz] of [392, 494, 587, 784].entries()) {
        tone(hz, hz, 0.3 / speed, 0.27, i % 2 ? 0.26 : -0.26, (0.1 + i * 0.114) / speed)
      }
      tone(135, 51, 0.29 / speed, 0.35, 0, 0.68 / speed)
    }
    if (to >= tl.duration) {
      this.breeze?.stop()
      this.breeze = undefined
      const chord = win ? [330, 415, 494, 660] : [294, 220, 147]
      chord.forEach((hz, i) => tone(hz, hz, 0.66, 0.3, 0, i * 0.105))
    }
  }
}
