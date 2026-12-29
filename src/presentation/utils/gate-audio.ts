/**
 * 把战斗回放经过的区间换算成音效。选音是纯函数，播放交给 battle-sound.ts。
 * 暂停、跳转、跳过均丢弃余音。
 */
import { type GatePlan } from './gate-director.ts'
import { startedCount } from './battle-timeline.ts'
import { weaponShot } from './gate-weapons.ts'
import { duckMusic, soundOutput, spriteSource } from './battle-sound.ts'
import type { ArchetypeId, BattleCondition, BattleUnitRosterEntry, Element } from '../../core/model/types.ts'
import { gateSprite, gateWeapon, type GateStyle, type GateTechnique } from '../../core/config/art.ts'
import { strikeSound, type SfxName } from '../../core/config/audio.ts'

export interface SoundCue {
  name: SfxName
  gain: number
  rate: number
  pan: number
  delay: number
  /** 重音在快进时保留，声部占满时顶掉较早的声音 */
  heavy?: boolean
  duck?: boolean
  /** 胜负短曲。音乐或音效任一打开就播放 */
  stinger?: boolean
}

const elementSounds: Record<Element, SfxName> = {
  金: 'el-metal', 木: 'el-wood', 水: 'el-water', 火: 'el-fire', 土: 'el-earth',
}
const conditionSounds: Record<BattleCondition, [SfxName, number]> = {
  stun: ['el-metal', 0.7], silence: ['el-water', 0.7], poison: ['el-wood', 0.75], burn: ['el-fire', 1], mark: ['el-metal', 1.25],
  designate: ['el-metal', 1.5], opening: ['el-earth', 1.4],
}
/** 各流派引爆：蓄势时急促的三声，以及炸开时叠上的两声 */
const blastSounds: Record<ArchetypeId, { rise: [SfxName, number]; burst: [SfxName, number][] }> = {
  designate: { rise: ['el-metal', 1.3], burst: [['el-fire', 0.8], ['crit', 0.75]] },
  dot: { rise: ['el-wood', 0.9], burst: [['el-fire', 0.62], ['el-wood', 0.6]] },
  stun: { rise: ['el-earth', 1.1], burst: [['el-earth', 0.65], ['crit', 0.6]] },
  shield: { rise: ['shield', 1], burst: [['shield-break', 0.8], ['crit', 0.85]] },
}
/** 各英灵终结技的短旋律。低音用鼓，中音用拨弦，高音用钟。 */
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

function phraseNote(hz: number): [SfxName, number] {
  if (hz < 200) {
    // 手机扬声器放不出更低的鼓音，抬高八度
    while (hz < 110) hz *= 2
    return ['note-drum', hz / 150]
  }
  return hz <= 700 ? ['note-pluck', hz / 440] : ['note-bell', hz / 880]
}

/** 胜负已定的时刻，音乐在这里停下，接胜负短曲。 */
export function outcomeAt(tl: GatePlan['tl']) {
  return tl.duel?.outro ?? tl.victoryAt ?? tl.duration
}

function strikeOf(unit: BattleUnitRosterEntry) {
  const sprite = gateSprite(unit)
  return strikeSound(sprite, sprite && gateWeapon(sprite)?.kind)
}

/** [from, to) 内应当响起的声音。4 倍速以上只留重音和胜负。 */
export function soundCues(plan: GatePlan, from: number, to: number, speed: number, win: boolean): SoundCue[] {
  const { tl, casts, contacts } = plan
  const cues: SoundCue[] = []
  if (to <= from) return cues
  const fast = speed > 2
  const inside = (at: number) => at >= from && at < to
  const units = new Map(tl.roster.map(u => [u.id, u]))
  const panOf = (id?: string) => {
    const slot = id === undefined ? undefined : units.get(id)?.slot
    return slot === undefined ? 0 : ((slot % 3) - 1) * 0.46
  }
  const add = (name: SfxName, gain = 1, more: Partial<SoundCue> = {}) => {
    if (!fast || more.heavy) cues.push({ name, gain, rate: 1, pan: 0, delay: 0, ...more })
  }

  if (tl.duel) {
    if (from === 0) {
      add('note-drum', 1, { pan: -0.5 })
      add('note-drum', 1, { pan: 0.5, rate: 0.84, delay: 0.21 / speed })
    }
    if (tl.duel.mvp && inside(tl.duel.mvp.at)) add('buff', 0.8)
  }
  for (const cue of plan.boss?.cues ?? []) {
    if (cue.kind === 'arrival' && inside(cue.at)) add('boss-arrive', 1, { duck: true })
  }

  for (let i = Math.max(0, startedCount(casts, from) - 1); i < casts.length && casts[i].at < to; i++) {
    const cast = casts[i]
    const actor = units.get(cast.entry.actorId)
    if (!actor) continue
    const pan = panOf(actor.id)
    if (cast.entry.charge?.spent) {
      if (inside(cast.at)) {
        add('ult-charge', 1, { heavy: true, duck: true, pan })
        add(elementSounds[actor.element], 0.8, { delay: 0.2 / speed, pan })
      }
    } else {
      const release = cast.leap?.takeoff ?? weaponShot(cast)?.at ?? cast.at
      if (inside(release)) add(`rel-${strikeOf(actor)}`, 1, { pan })
    }
    const contact = cast.leap?.hit.at ?? cast.contact
    const motion = cast.ultimate?.motion
    if (motion && inside(contact)) {
      phrases[motion].forEach((hz, n) => {
        const [name, rate] = phraseNote(hz)
        add(name, 0.7, { rate, delay: 0.06 + (n * 0.09) / speed })
      })
    }
  }

  const events = tl.events
  for (let i = Math.max(0, startedCount(events, from) - 1); i < events.length && events[i].at < to; i++) {
    const { at, entry: e } = events[i]
    if (at < from) continue
    const pan = panOf(e.targetId || e.actorId)
    if (e.bossCue === 'enrage') add('enrage', 1, { heavy: true, duck: true })
    else if (e.bossCue === 'release') add('ult-charge', 0.9, { rate: 0.8, heavy: true })
    else if (e.bossCue === 'eased') add('shield-break', 1, { rate: 0.8, heavy: true, duck: true, pan })
    else if (e.bossCue === 'restored') add('shield', 0.8, { rate: 0.7, pan })

    const contact = contacts.get(at)
    if (contact) {
      const strike = contact.kind === 'thorns' ? 'blade' : strikeOf(contact.actor)
      const heavy = contact.kind === 'heavy' || contact.kind === 'crit'
      const step = 2 ** (Math.min(contact.combo - 1, 6) / 6)
      add(strike === 'bow' ? 'hit-arrow' : `hit-${strike}`, 1, { heavy, pan, rate: contact.kind === 'thorns' ? 0.85 : step })
      add(elementSounds[contact.actor.element], 0.6, { delay: 0.015, pan })
      if (contact.kind === 'crit') add('crit', 1, { heavy, pan: -pan })
      if (contact.finisher) add('ult-impact', 1, { heavy })
      else if (contact.kind === 'heavy') add('ult-impact', 0.7, { heavy })
      if (contact.blast) {
        const [[low, rate], [top, topRate]] = blastSounds[contact.blast].burst
        add(low, 1, { heavy, rate, pan })
        add(top, 0.8, { heavy, duck: true, rate: topRate })
      }
      if (contact.combo > 1) add('note-pluck', 0.6, { rate: step, pan })
    }
    if (e.shieldState?.broken) add('shield-break', 1, { heavy: true, duck: true, pan })
    else if (e.absorbed) add('shield', 0.8, { pan })
    else if (e.guarded && e.kind === 'damage') add('shield', 0.4, { rate: 1.25, pan })

    if (e.bond) add('bond', 0.9)
    else if (e.trio && e.kind === 'tactic') {
      // 三人依次入场各一声鼓，题字落下时一声钟。特写放慢了时间，倍速和关闭特写时鼓点收紧
      const gap = speed > 2 ? 0.05 : 0.16
      add('ult-charge', 1, { heavy: true, duck: true })
      for (let i = 0; i < 3; i++) add('note-drum', 1, { rate: 0.8 + i * 0.16, delay: 0.05 + i * gap, pan: [-0.5, 0.5, 0][i] })
      add('note-bell', 0.9, { rate: 0.75, delay: 0.05 + 4 * gap })
    }
    else if (e.detonate && e.kind === 'tactic') {
      // 锁定声越来越急，接下一条的重击
      const [name, rate] = blastSounds[e.detonate.archetype].rise
      for (let i = 0; i < 3; i++) add(name, 0.6 + i * 0.15, { rate: rate * (1 + i * 0.2), delay: (i * 0.09) / speed, pan })
    }
    else if (e.kind === 'death') add('kill', 1, { heavy: true, pan })
    else if (e.kind === 'interrupt') add('interrupt', 1, { pan })
    else if (e.kind === 'telegraph') add('telegraph', 1)
    else if (e.kind === 'summon') add('rel-magic', 1.3, { rate: 0.75, pan })
    else if (e.condition) {
      const [name, rate] = conditionSounds[e.condition]
      add(name, 0.7, { rate, pan })
    } else if (e.kind === 'heal' && e.amount > 0) add('heal', 0.7, { pan })
    else if (e.kind === 'shield' && e.amount > 0) add('shield', 0.8, { pan })
    else if (e.kind === 'buff') add('buff', 0.6, { pan })
    else if (e.kind === 'debuff') add('weaken', 0.8, { pan })
    else if (e.kind === 'followup') {
      add('chase', 0.9, { pan })
      if (e.chain) add('note-bell', 0.7, { rate: 1.2, pan })
    }
  }

  const end = outcomeAt(tl)
  // 普通失败没有尾声，胜负时刻就是最后一帧
  if (from <= end && (to > end || (end === tl.duration && to >= end)) && from < tl.duration) {
    add(win ? 'win' : 'lose', 1, { heavy: true, stinger: true, delay: 0.25 })
  }
  return cues
}

/** 群攻、群疗会在同一刻触发多次，相同声音隔开一点才听得清。 */
const REPEAT_GAP = 0.05
const VOICES = 14
const VOICES_FAST = 6

export class GateAudio {
  private output?: GainNode
  private voices = new Set<{ source: AudioBufferSourceNode; heavy: boolean }>()
  private last = new Map<SfxName, { at: number; variant: number }>()

  stop() {
    const out = this.output
    this.output = undefined
    this.voices.clear()
    this.last.clear()
    if (!out) return
    // 留几毫秒收尾，直接断开会有爆音
    out.gain.setTargetAtTime(0, out.context.currentTime, 0.012)
    setTimeout(() => out.disconnect(), 80)
  }

  /** 返回本次实际发出的声音数，便于检查 */
  play(plan: GatePlan, from: number, to: number, speed: number, win: boolean, sfx = true) {
    const target = soundOutput()
    if (!target) return 0
    const { ctx, bus } = target
    let count = 0
    for (const cue of soundCues(plan, from, to, speed, win)) {
      if (!sfx && !cue.stinger) continue
      if (cue.duck) duckMusic()
      const when = ctx.currentTime + cue.delay
      const last = this.last.get(cue.name)
      if (last && !cue.name.startsWith('note-') && when - last.at < REPEAT_GAP) continue
      if (this.voices.size >= (speed > 2 ? VOICES_FAST : VOICES)) {
        if (!cue.heavy) continue
        const old = [...this.voices].find(v => !v.heavy) ?? [...this.voices][0]
        this.voices.delete(old)
        old.source.stop()
      }
      if (!this.output) {
        this.output = ctx.createGain()
        this.output.connect(bus)
      }
      const variant = last ? last.variant + 1 : Math.floor(Math.random() * 4)
      this.last.set(cue.name, { at: when, variant })
      const { source, start } = spriteSource(cue.name, variant, cue.rate)
      const gain = ctx.createGain()
      gain.gain.value = cue.gain
      source.connect(gain)
      let tail: AudioNode = gain
      if (cue.pan && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner()
        p.pan.value = cue.pan
        tail = gain.connect(p)
      }
      tail.connect(this.output)
      const voice = { source, heavy: !!cue.heavy }
      this.voices.add(voice)
      source.onended = () => {
        this.voices.delete(voice)
        tail.disconnect()
      }
      start(when)
      count++
    }
    return count
  }
}
