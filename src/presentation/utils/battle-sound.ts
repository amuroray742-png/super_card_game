/**
 * 游戏音频引擎：解锁、加载、音乐循环、压低和总限幅。
 * 素材按需下载。没到位或浏览器不支持时静音，不影响操作和战斗。
 */
import { ref } from 'vue'
import { bgmPath, GACHA_SFX_PATH, OPENING_AUDIO, SFX_PATH, UI_SFX_PATH, type BgmTrack, type GachaSound, type SfxName, type UiSound } from '../../core/config/audio.ts'
import { BGM_LOOP, GACHA_SPRITE, SFX_MARK, SFX_SPRITE, UI_SPRITE } from '../../core/config/audio-sprite.ts'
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
interface Sheet {
  path: string
  ready?: { buffer: AudioBuffer; shift: number }
  loading?: Promise<void>
}
const battleSheet: Sheet = { path: SFX_PATH }
const uiSheet: Sheet = { path: UI_SFX_PATH }
const gachaSheet: Sheet = { path: GACHA_SFX_PATH }
/** 解码后的音乐占内存较大，只留最近一首。 */
let song: { track: BgmTrack; buffer: Promise<AudioBuffer | undefined> } | undefined
let playing: { track: BgmTrack; source: AudioBufferSourceNode; fade: GainNode; at: number; from: number } | undefined
/** 占用音乐的战斗画面。没有曲目表示这场战斗此刻要安静，不回落到界面音乐。 */
let holder: { by: object; track?: BgmTrack } | undefined
/** 当前页面的背景音乐，没有战斗占用时播放。 */
let ambient: BgmTrack | undefined
let resumeTimer: ReturnType<typeof setTimeout> | undefined
/** 每首音乐上次停下的位置，下次接着放。 */
const rest = new Map<BgmTrack, number>()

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

function unlock(settings: { sfx?: boolean; music?: boolean }, sheet: Sheet) {
  if ((!settings.sfx && !settings.music) || typeof AudioContext === 'undefined') return
  try {
    engine ??= createEngine()
    wake()
    if (settings.sfx || sheet === battleSheet) loadSheet(sheet)
    // 加载失败过的音乐在下一次点击时重试
    if (!holder && resumeTimer === undefined) void syncMusic()
  } catch {
    /* 静音降级 */
  }
}

/** 移动端只在点击挑战、试映或播放按钮的同步调用栈中解锁。 */
export function unlockBattleSound(settings: { sfx?: boolean; music?: boolean }) {
  if (!battleMuted.value) unlock(settings, battleSheet)
}

/** 在任意一次点击的同步调用栈中解锁界面声音。 */
export function unlockUiSound(settings: { sfx?: boolean; music?: boolean }) {
  unlock(settings, uiSheet)
}

/** 点进招募页和点购买时调用，提前下载开包音效。 */
export function unlockGachaSound(settings: { sfx?: boolean; music?: boolean }) {
  unlock(settings, gachaSheet)
}

async function load(path: string) {
  const res = await fetch(path)
  if (!res.ok) throw new Error(`${res.status} ${path}`)
  return engine!.ctx.decodeAudioData(await res.arrayBuffer())
}

function loadSheet(sheet: Sheet) {
  if (sheet.ready) return
  sheet.loading ??= load(sheet.path).then(
    buffer => {
      // 各浏览器解码时去掉的编码补白不同，用开头的脉冲对齐。
      const head = buffer.getChannelData(0).subarray(0, Math.round(SFX_MARK * 2.5 * buffer.sampleRate))
      let peak = 0
      for (let i = 1; i < head.length; i++) if (Math.abs(head[i]) > Math.abs(head[peak])) peak = i
      sheet.ready = { buffer, shift: peak / buffer.sampleRate - SFX_MARK }
    },
    () => { sheet.loading = undefined }, // 下次解锁再试
  )
}

/** 可以出声时返回上下文和音效总线。素材还没到位时返回空，不等待。 */
export function soundOutput() {
  if (!engine || !battleSheet.ready || engine.ctx.state !== 'running') return
  return { ctx: engine.ctx, bus: engine.sfx }
}

function clip(sheet: Sheet, [at, seconds]: readonly [number, number], rate: number) {
  const source = engine!.ctx.createBufferSource()
  const { buffer, shift } = sheet.ready!
  source.buffer = buffer
  source.playbackRate.value = rate
  return { source, start: (when: number) => source.start(when, Math.max(0, at + shift), seconds) }
}

export function spriteSource(name: SfxName, variant: number, rate: number) {
  const clips = SFX_SPRITE[name]
  return clip(battleSheet, clips[variant % clips.length], rate)
}

/** 播放一个界面音效。返回是否真的出声。 */
export function playUiClip(name: UiSound) {
  if (!engine || !uiSheet.ready || engine.ctx.state !== 'running') return false
  const { source, start } = clip(uiSheet, UI_SPRITE[name][0], 1)
  source.connect(engine.sfx)
  start(0)
  return true
}

/** 播放一个开包音效，返回停止函数。 */
export function playGachaClip(name: GachaSound, gain = 1, rate = 1) {
  if (!engine || !gachaSheet.ready || engine.ctx.state !== 'running') return
  const { ctx, sfx } = engine
  const { source, start } = clip(gachaSheet, GACHA_SPRITE[name][0], rate)
  const volume = ctx.createGain()
  volume.gain.value = gain
  source.connect(volume).connect(sfx)
  source.onended = () => volume.disconnect()
  start(0)
  return () => {
    volume.gain.setTargetAtTime(0, ctx.currentTime, 0.04)
    source.stop(ctx.currentTime + 0.25)
  }
}

/** 循环段内的播放位置（秒）。 */
export function loopPosition(from: number, elapsed: number, loop: number) {
  return (from + elapsed) % loop
}

function halt(seconds: number) {
  if (!playing || !engine) return
  const { track, source, fade, at, from } = playing
  const now = engine.ctx.currentTime
  rest.set(track, loopPosition(from, Math.max(0, now - at), BGM_LOOP[track]))
  fade.gain.setTargetAtTime(0, now, seconds / 4)
  source.stop(now + seconds)
  playing = undefined
}

/** 此刻该放的曲目。战斗优先于页面音乐。 */
const wantedTrack = () => (holder ? holder.track : ambient)

/** 让正在播放的音乐与该放的曲目一致。音乐始终按原速播放。 */
async function syncMusic() {
  clearTimeout(resumeTimer)
  resumeTimer = undefined
  if (!engine) return
  const track = wantedTrack()
  if (playing?.track === track) return
  halt(track ? 0.3 : 0.5)
  if (!track) return
  if (song?.track !== track) song = { track, buffer: load(bgmPath(track)).catch(() => undefined) }
  const wanted = song
  const buffer = await wanted.buffer
  if (!buffer) {
    if (song === wanted) song = undefined
    return
  }
  if (wantedTrack() !== track || song !== wanted || playing) return
  const { ctx, duck } = engine
  const loop = BGM_LOOP[track]
  const from = rest.get(track) ?? 0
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

/** by 标记使用者，旧画面卸载时不会停掉新画面的音乐。 */
export function playMusic(track: BgmTrack, by: object) {
  holder = { by, track }
  void syncMusic()
}

/** 战斗开始播放时占住音乐。没有曲目的场次（静音、单人试映）也不放页面音乐。 */
export function holdMusic(by: object) {
  if (holder?.by === by) return
  holder = { by }
  void syncMusic()
}

/** 影片的两条音轨与画面共用秒数。晚到、恢复播放都从当前帧切入。 */
export function openingSound(settings: { music: boolean; sfx: boolean }, time: () => number) {
  const owner = {}
  holdMusic(owner)
  unlock({ music: settings.music || settings.sfx }, uiSheet)
  const audio = engine
  const buffers: AudioBuffer[] = []
  const sources: AudioBufferSourceNode[] = []
  let playing = false
  let disposed = false
  function play(buffer: AudioBuffer) {
    if (!playing || !audio || audio.ctx.state !== 'running') return
    const offset = time()
    if (offset >= buffer.duration) return
    const source = audio.ctx.createBufferSource()
    source.buffer = buffer
    source.connect(audio.sfx)
    source.start(0, offset)
    sources.push(source)
  }
  function stop() {
    playing = false
    for (const source of sources.splice(0)) {
      source.stop()
      source.disconnect()
    }
  }
  function start() {
    if (disposed) return
    stop()
    playing = true
    buffers.forEach(play)
  }
  const sync = () => { if (playing) start() }
  audio?.ctx.addEventListener('statechange', sync)
  if (audio) for (const key of ['music', 'sfx'] as const) {
    if (settings[key]) void load(OPENING_AUDIO[key]).then(buffer => {
      if (disposed) return
      buffers.push(buffer)
      play(buffer)
    }).catch(() => { /* 分轨静音降级 */ })
  }
  return {
    start, stop,
    dispose() {
      disposed = true
      stop()
      audio?.ctx.removeEventListener('statechange', sync)
      releaseMusic(owner)
    },
  }
}

/** 停下战斗音乐，仍然占住，胜负短曲和结算期间保持安静。 */
export function stopMusic(by: object) {
  if (holder?.by !== by) return
  holder = { by }
  void syncMusic()
}

/** 离开战斗后等一会儿再放页面音乐，连着打下一场时不会冒出半秒。 */
const RESUME_DELAY = 900
export function releaseMusic(by: object) {
  if (holder?.by !== by) return
  holder = undefined
  halt(0.5)
  clearTimeout(resumeTimer)
  resumeTimer = setTimeout(() => void syncMusic(), RESUME_DELAY)
}

/** 设定页面背景音乐，不传则停下。 */
export function setAmbientMusic(track?: BgmTrack) {
  if (ambient === track) return
  ambient = track
  if (!holder && resumeTimer === undefined) void syncMusic()
}

/** 终结技特写、首领狂暴、破盾和传说登场时短暂压低音乐。 */
export function duckMusic(seconds = DUCK_SECONDS) {
  if (!engine) return
  const { ctx, duck } = engine
  duck.gain.cancelScheduledValues(ctx.currentTime)
  duck.gain.setTargetAtTime(DUCK_TO, ctx.currentTime, 0.05)
  duck.gain.setTargetAtTime(1, ctx.currentTime + seconds, 0.25)
}
