/**
 * 战斗音频引擎：解锁、加载、音乐循环、压低和总限幅。
 * 只在进入战斗时按需下载。素材没到位或浏览器不支持时静音，战斗照常播放。
 */
import { ref } from 'vue'
import { bgmPath, SFX_PATH, type BgmTrack, type SfxName } from '../../core/config/audio.ts'
import { BGM_LOOP, SFX_MARK, SFX_SPRITE } from '../../core/config/audio-sprite.ts'
import { ACCOUNT_STORAGE_KEYS } from '../../core/config/account.ts'
import { storage } from '../../platform/storage.ts'

const MUSIC_VOLUME = 0.4
const DUCK_TO = 0.4
const DUCK_SECONDS = 1.5
/** 循环文件开头多录的长度，与 tools/audiogen/loop_bgm.py 的 PAD 一致。 */
const LOOP_PAD = 0.25

interface Engine {
  ctx: AudioContext
  sfx: GainNode
  duck: GainNode
}
let engine: Engine | undefined
let sprite: { buffer: AudioBuffer; shift: number } | undefined
let spriteLoading: Promise<void> | undefined
/** 解码后的音乐占内存较大，只留最近一首。 */
let song: { track: BgmTrack; buffer: Promise<AudioBuffer | undefined> } | undefined
let playing: { track: BgmTrack; source: AudioBufferSourceNode; fade: GainNode; at: number; from: number } | undefined
let owner: object | undefined
/** 连续挑战时，同一首音乐从上次停下的位置接着放。 */
let rest: { track: BgmTrack; position: number } | undefined

/** 战斗画面上的静音按钮，只影响当前设备，不改账号里的两个开关。 */
export const battleMuted = ref(false)
void storage.getFlag(ACCOUNT_STORAGE_KEYS.BATTLE_MUTED).then(value => { battleMuted.value = value }, () => undefined)
export function toggleBattleMuted() {
  battleMuted.value = !battleMuted.value
  void storage.setFlag(ACCOUNT_STORAGE_KEYS.BATTLE_MUTED, battleMuted.value).catch(() => undefined)
}

function wake() {
  const ctx = engine?.ctx
  if (ctx && ctx.state !== 'running' && !document.hidden) void ctx.resume().catch(() => undefined)
}

function createEngine(): Engine {
  const ctx = new AudioContext()
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -6
  limiter.ratio.value = 12
  limiter.attack.value = 0.002
  limiter.release.value = 0.12
  // 压缩器会自动补偿约 3 dB，并放过极短的起音，留出余量避免削波
  const headroom = ctx.createGain()
  headroom.gain.value = 0.84
  limiter.connect(headroom).connect(ctx.destination)
  const sfx = ctx.createGain()
  sfx.connect(limiter)
  const duck = ctx.createGain()
  const music = ctx.createGain()
  music.gain.value = MUSIC_VOLUME
  duck.connect(music).connect(limiter)
  // 切到后台或锁屏立即静音，回来接着放。系统打断后也可能要靠下一次点击恢复。
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx.suspend().catch(() => undefined)
    else wake()
  })
  document.addEventListener('pointerdown', wake)
  return { ctx, sfx, duck }
}

/** 移动端只在点击挑战、试映或播放按钮的同步调用栈中解锁。 */
export function unlockBattleSound(settings: { sfx?: boolean; music?: boolean }) {
  if (battleMuted.value || (!settings.sfx && !settings.music) || typeof AudioContext === 'undefined') return
  try {
    engine ??= createEngine()
    wake()
    loadSprite()
  } catch {
    /* 静音降级 */
  }
}

async function load(path: string) {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`${res.status} ${path}`)
  return engine!.ctx.decodeAudioData(await res.arrayBuffer())
}

function loadSprite() {
  if (sprite) return
  spriteLoading ??= load(SFX_PATH).then(
    buffer => {
      // 各浏览器解码时去掉的编码补白不同，用开头的脉冲对齐。
      const head = buffer.getChannelData(0).subarray(0, Math.round(SFX_MARK * 2.5 * buffer.sampleRate))
      let peak = 0
      for (let i = 1; i < head.length; i++) if (Math.abs(head[i]) > Math.abs(head[peak])) peak = i
      sprite = { buffer, shift: peak / buffer.sampleRate - SFX_MARK }
    },
    () => { spriteLoading = undefined }, // 下一场再试
  )
}

/** 可以出声时返回上下文和音效总线。素材还没到位时返回空，不等待。 */
export function soundOutput() {
  if (!engine || !sprite || engine.ctx.state !== 'running') return
  return { ctx: engine.ctx, bus: engine.sfx }
}

export function spriteSource(name: SfxName, variant: number, rate: number) {
  const { ctx } = engine!
  const clips = SFX_SPRITE[name]
  const [at, seconds] = clips[variant % clips.length]
  const source = ctx.createBufferSource()
  source.buffer = sprite!.buffer
  source.playbackRate.value = rate
  return { source, start: (when: number) => source.start(when, Math.max(0, at + sprite!.shift), seconds) }
}

/** 循环段内的播放位置（秒）。 */
export function loopPosition(from: number, elapsed: number, loop: number) {
  return (from + elapsed) % loop
}

function halt(seconds: number) {
  if (!playing || !engine) return
  const { track, source, fade, at, from } = playing
  const now = engine.ctx.currentTime
  rest = { track, position: loopPosition(from, Math.max(0, now - at), BGM_LOOP[track]) }
  fade.gain.setTargetAtTime(0, now, seconds / 4)
  source.stop(now + seconds)
  playing = undefined
}

/** 音乐始终按原速播放。by 标记使用者，旧画面卸载时不会停掉新画面的音乐。 */
export async function playMusic(track: BgmTrack, by: object) {
  owner = by
  if (!engine || playing?.track === track) return
  halt(0.3)
  if (song?.track !== track) song = { track, buffer: load(bgmPath(track)).catch(() => undefined) }
  const wanted = song
  const buffer = await wanted.buffer
  if (!buffer) {
    if (song === wanted) song = undefined
    return
  }
  if (owner !== by || song !== wanted || playing || !engine) return
  const { ctx, duck } = engine
  const loop = BGM_LOOP[track]
  const from = rest?.track === track ? rest.position : 0
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  // 循环点落在前后重复录制的中间，编码补白不影响接缝。
  source.loopStart = LOOP_PAD / 2
  source.loopEnd = LOOP_PAD / 2 + loop
  const fade = ctx.createGain()
  const at = ctx.currentTime
  fade.gain.setValueAtTime(0, at)
  fade.gain.linearRampToValueAtTime(1, at + (from ? 0.5 : 0.05))
  source.connect(fade).connect(duck)
  source.onended = () => fade.disconnect()
  source.start(at, from + LOOP_PAD > source.loopEnd ? from + LOOP_PAD - loop : from + LOOP_PAD)
  playing = { track, source, fade, at, from }
}

export function stopMusic(by: object) {
  if (owner !== by) return
  owner = undefined
  halt(0.5)
}

/** 终结技特写、首领狂暴、破盾时短暂压低音乐。 */
export function duckMusic() {
  if (!engine) return
  const { ctx, duck } = engine
  duck.gain.cancelScheduledValues(ctx.currentTime)
  duck.gain.setTargetAtTime(DUCK_TO, ctx.currentTime, 0.05)
  duck.gain.setTargetAtTime(1, ctx.currentTime + DUCK_SECONDS, 0.25)
}
