import { existsSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { actionSound, ambientTrack, bgmPath, bgmTrack, OPENING_AUDIO, SFX_PATH, UI_SFX_PATH } from '../../src/core/config/audio.ts'
import { BGM_LOOP, SFX_SPRITE, UI_SPRITE } from '../../src/core/config/audio-sprite.ts'
import { GATE_SHOWCASE_STAGE } from '../../src/core/config/art.ts'
import { DUNGEON_STAGES } from '../../src/core/config/dungeons.ts'
import { STAGES } from '../../src/core/config/stages.ts'
import { createNewSave, normalizeSave } from '../../src/core/save/schema.ts'
import { exportSave } from '../../src/core/save/serialize.ts'
import { applyAction } from '../../src/core/systems/actions.ts'
import { parseGameAction } from '../../src/core/systems/action-protocol.ts'
import { previewDuel, previewGate, type GateDemoTeam } from '../../src/core/systems/gate-preview.ts'
import { Rng } from '../../src/core/rng.ts'
import { gateTimeline } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate, type GatePlan } from '../../src/presentation/utils/gate-director.ts'
import { outcomeAt, soundCues } from '../../src/presentation/utils/gate-audio.ts'
import { loopPosition } from '../../src/presentation/utils/battle-sound.ts'
import { clickSound } from '../../src/presentation/utils/ui-sound.ts'

const sample = (team: GateDemoTeam) => directGate(gateTimeline(previewGate(GATE_SHOWCASE_STAGE, 1, team)))
const names = (plan: GatePlan, at: number, speed = 1) => soundCues(plan, at, at + 1, speed, true).map(c => c.name)
/** 按每帧 16 毫秒播完整场，与真实播放一样分段取声音 */
function whole(plan: GatePlan, speed: number, win = true) {
  const cues = []
  for (let t = 0; t < plan.tl.duration; t += 16 * speed) {
    cues.push(...soundCues(plan, t, Math.min(plan.tl.duration, t + 16 * speed), speed, win))
  }
  return cues
}

describe('战斗音频', () => {
  it('素材齐全，总大小不超过 6 MB', () => {
    for (const path of [SFX_PATH, UI_SFX_PATH, ...Object.values(OPENING_AUDIO), ...(Object.keys(BGM_LOOP) as (keyof typeof BGM_LOOP)[]).map(bgmPath)]) {
      expect(existsSync('public' + path), path).toBe(true)
    }
    const bytes = readdirSync('public/audio').reduce((sum, f) => sum + statSync('public/audio/' + f).size, 0)
    expect(bytes).toBeLessThan(6 * 1024 * 1024)
  })

  it.each([['战斗', SFX_SPRITE], ['界面', UI_SPRITE]])('%s音效合集的片段互不重叠', (_, sheet) => {
    const clips = Object.values(sheet).flat().sort((a, b) => a[0] - b[0])
    clips.slice(1).forEach(([at], i) => expect(at).toBeGreaterThan(clips[i][0] + clips[i][1]))
  })

  it('按场次选曲：章末首领、竞技场与天梯、其余主线和副本', () => {
    const bosses = STAGES.filter(s => bgmTrack(s.id) === 'boss')
    expect(bosses).toHaveLength(10)
    for (const chapter of new Set(STAGES.map(s => s.chapter))) {
      expect(bosses.map(s => s.id)).toContain(Math.max(...STAGES.filter(s => s.chapter === chapter).map(s => s.id)))
    }
    expect([bgmTrack('arena'), bgmTrack('ladder'), bgmTrack(1)]).toEqual(['duel', 'duel', 'battle'])
    expect(DUNGEON_STAGES.every(s => bgmTrack(s.id) === 'battle')).toBe(true)
  })

  it('续播位置在循环段内回绕', () => {
    expect(loopPosition(60, 30, 80)).toBe(10)
    expect(loopPosition(0, 5, 80)).toBe(5)
  })

  it('命中、暴击、破盾和终结技都有声音，且只在正向跨过时触发', () => {
    const plan = sample('second')
    const crit = plan.strikes.find(h => h.kind === 'crit')!
    expect(names(plan, crit.at)).toContain('crit')
    expect(names(plan, crit.at).some(n => n.startsWith('hit-'))).toBe(true)
    expect(names(plan, plan.ultimates[0].at)).toContain('ult-charge')
    expect(soundCues(plan, crit.at, crit.at, 1, true)).toEqual([])
    expect(soundCues(plan, crit.at + 1, crit.at, 1, true)).toEqual([])
    const ambush = sample('ambush')
    expect(names(ambush, ambush.duets[0].at)).toContain('bond')
  })

  it('削弱和追击有各自的声音', () => {
    const heard = new Map<string, boolean>()
    for (const stage of [31, 62, 93, 124, 155]) for (const team of ['voyage', 'ambush', undefined] as const) {
      const plan = directGate(gateTimeline(previewGate(stage, 1, team)))
      for (const { at, entry } of plan.tl.events) {
        if (entry.kind !== 'debuff' && entry.kind !== 'followup') continue
        if (entry.bond || entry.condition) continue
        heard.set(entry.kind, (heard.get(entry.kind) ?? true) && names(plan, at).includes(entry.kind === 'debuff' ? 'weaken' : 'chase'))
      }
    }
    expect(Object.fromEntries(heard)).toEqual({ debuff: true, followup: true })
  })

  it('连击逐段升调', () => {
    const plan = sample('voyage')
    const fleet = plan.ultimates.find(c => c.ultimate.motion === 'fleet')!
    const rates = fleet.responses!.map(e =>
      soundCues(plan, e.at, e.at + 1, 1, true).find(c => c.name.startsWith('hit-'))!.rate)
    expect(rates[1]).toBeGreaterThan(rates[0])
    expect(rates[2]).toBeGreaterThan(rates[1])
  })

  it('4 倍速以上只留重音', () => {
    const plan = sample('voyage')
    const slow = whole(plan, 1), quick = whole(plan, 4)
    expect(quick.length).toBeGreaterThan(0)
    expect(quick.length).toBeLessThan(slow.length / 2)
    expect(quick.every(c => c.heavy)).toBe(true)
    expect(names(plan, plan.ultimates[0].at, 8)).toContain('ult-charge')
  })

  it.each([1, 2, 4, 8])('%i 倍速下胜负短曲恰好响一次', speed => {
    const result = previewGate(GATE_SHOWCASE_STAGE, 1, 'voyage')
    const duel = previewDuel('arena', 1)
    const plans: [GatePlan, boolean][] = [
      [directGate(gateTimeline({ ...result, win: true })), true],
      [directGate(gateTimeline({ ...result, win: false })), false],
      [directGate(gateTimeline({ ...duel, win: true }, 'arena')), true],
      [directGate(gateTimeline({ ...duel, win: false }, 'arena')), false],
    ]
    for (const [plan, win] of plans) {
      const stingers = whole(plan, speed, win).filter(c => c.stinger)
      expect(stingers.map(c => c.name)).toEqual([win ? 'win' : 'lose'])
      expect(outcomeAt(plan.tl)).toBeLessThanOrEqual(plan.tl.duration)
    }
  })
})

describe('界面声音', () => {
  it('招募页单独一首，其余页面共用', () => {
    expect(['gacha', 'gacha-pool', 'expedition', 'camp', undefined].map(ambientTrack)).toEqual(['gacha', 'gacha', 'lobby', 'lobby', 'lobby'])
  })

  it('养成由轻到重，没有产出时不出声', () => {
    const fed = { applied: 1, booksUsed: 1, expRemaining: 0, blockedByRealm: false }
    expect(actionSound('hero.feedBooks', { ...fed, levelsGained: 2 })).toBe('levelup')
    expect(actionSound('hero.feedBooks', { ...fed, levelsGained: 0 })).toBeUndefined()
    expect(actionSound('hero.upgradeStar', undefined)).toBe('starup')
    expect(actionSound('hero.breakRealm', undefined)).toBe('breakthrough')
    expect(actionSound('idle.tick', { channels: [], rolls: 0 })).toBeUndefined()
    expect(actionSound('idle.tick', { channels: [], rolls: 3 })).toBe('claimbig')
    expect(actionSound('idle.heartbeat', undefined)).toBeUndefined()
  })

  it('一次点击只出一个声音', () => {
    const none = { button: false, tab: false, navigated: false, opened: false }
    expect(clickSound(none)).toBeUndefined()
    expect(clickSound({ ...none, button: true })).toBe('tap')
    expect(clickSound({ ...none, button: true, tab: true })).toBe('tab')
    expect(clickSound({ ...none, opened: true })).toBe('open')
    expect(clickSound({ button: true, tab: false, navigated: true, opened: true })).toBe('tab')
  })
})

describe('音乐开关', () => {
  it('新号默认打开，旧档沿用音效的选择', () => {
    expect(createNewSave(0).settings.music).toBe(true)
    const old = (sfx: boolean) => {
      const raw = structuredClone(createNewSave(0)) as any
      raw.settings = { speed: 2, sfx, skipAnim: false }
      return normalizeSave(raw).settings
    }
    expect(old(false)).toMatchObject({ sfx: false, music: false })
    expect(old(true)).toMatchObject({ sfx: true, music: true })
  })

  it('音乐与音效各自保存，非法值被拒绝', () => {
    const save = createNewSave(0)
    const action = parseGameAction({ type: 'settings.update', music: false })!
    applyAction(save, action, { now: 0, rng: new Rng(1), randomSeed: () => 1 })
    expect(save.settings).toMatchObject({ music: false, sfx: true })
    expect(normalizeSave(structuredClone(save)).settings.music).toBe(false)
    expect(parseGameAction({ type: 'settings.update', music: 'off' })).toBeNull()
  })

  it('导入缺少音乐开关的旧档不会被拒绝', () => {
    const raw = createNewSave(1000, 42) as any
    delete raw.settings.music
    raw.settings.sfx = false
    const save = createNewSave(1000, 7)
    const result = applyAction(save, { type: 'save.import', payload: exportSave(raw) }, { now: 5000, rng: new Rng(7), randomSeed: () => 1 })
    expect(result.ok).toBe(true)
    expect(save.settings.music).toBe(false)
  })
})
