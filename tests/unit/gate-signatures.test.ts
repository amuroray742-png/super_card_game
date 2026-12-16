import { describe, expect, it, vi } from 'vitest'
import { GateAudio, unlockBattleSound } from '../../src/presentation/utils/gate-audio.ts'
import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import {
  GATE_SHOWCASE_STAGE,
  gateSprite,
  gateMotionPath,
  gateStancePath,
  gateStanceFrame,
  gateTechniqueFrame,
  gateUltimateArt,
} from '../../src/core/config/art.ts'
import { BATTLE } from '../../src/core/config/economy.ts'
import { previewGate, type GateDemoTeam } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import {
  advanceGateTime,
  directGate,
  fullCut,
  gateMoment,
} from '../../src/presentation/utils/gate-director.ts'
import { techniquePose } from '../../src/presentation/utils/gate-techniques.ts'

function sample(team: GateDemoTeam, seed = 1) {
  const { log, roster } = previewGate(GATE_SHOWCASE_STAGE, seed, team)
  return directGate(buildTimeline(log, roster))
}
const featured = HEROES
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex')

describe('全员终结技', () => {
  it('每名英灵的立绘、四帧施法和四帧站姿都独立，透明边缘不串帧', async () => {
    const poses = new Set<string>(),
      portraits = new Set<string>()
    for (const hero of featured) {
      const motion = gateSprite({ side: 'ally', defId: hero.id })!.splash!
      expect(motion, hero.name).toBeTruthy()
      const art = gateUltimateArt(hero.id)
      if (!('x' in art)) throw new Error(hero.name + ' 缺少独立立绘')
      expect(art.path).not.toBe(hero.portrait)
      const pixels = await sharp('public' + art.path)
        .extract({ left: art.x, top: 0, width: art.width, height: art.height })
        .extractChannel('alpha')
        .raw()
        .toBuffer()
      // 旧双人图集有 alpha 量化，按实心区域与透明区域的覆盖率检验。
      let clear = 0,
        solid = 0
      for (const alpha of pixels) {
        if (alpha < 30) clear++
        if (alpha > 225) solid++
      }
      expect(clear, hero.name).toBeGreaterThan(pixels.length * 0.05)
      expect(solid, hero.name).toBeGreaterThan(pixels.length * 0.3)
      portraits.add(digest(pixels))
      for (let frame = 0; frame < 4; frame++) {
        for (const [path, { x, y, w, h }] of [
          [gateMotionPath(motion), gateTechniqueFrame(motion, frame)],
          [gateStancePath(motion), gateStanceFrame(frame)],
        ] as const) {
          const alpha = await sharp('public' + path)
            .extract({ left: x, top: y, width: w, height: h })
            .extractChannel('alpha')
            .raw()
            .toBuffer()
          expect(alpha.filter((v) => v > 100).length, path + ' ' + frame).toBeGreaterThan(w * h * 0.1)
          expect(
            alpha.some((a, i) => a > 0 && (i < w || i >= w * (h - 1) || i % w === 0 || i % w === w - 1)),
            hero.name,
          ).toBe(false)
          poses.add(digest(alpha))
        }
      }
    }
    expect(portraits.size).toBe(featured.length)
    expect(poses.size).toBe(featured.length * 8)
  }, 20000)

  it('十三队覆盖全员，分组试映在第四回合各有六人真实出招', () => {
    const seen = new Set<string>()
    for (const team of ['original', 'second', ...BATTLE.GATE_ENSEMBLES.map((t) => t.key)] as const) {
      const plan = sample(team)
      for (const cast of plan.ultimates.filter((c) => c.first)) {
        seen.add(cast.ultimate.actor.defId)
        const { motion, effects } = cast.ultimate
        expect(motion).toBe(gateSprite(cast.ultimate.actor)?.splash)
        expect(effects.every((e) => e.entry.actionId === cast.entry.actionId && e.entry.targetId)).toBe(true)
        if (!cast.leap) {
          const frames = new Set<number>()
          for (let t = cast.at; t < cast.end; t += 10)
            frames.add(techniquePose(motion!, t, cast.at, cast.contact, cast.end))
          expect([...frames], motion).toEqual([0, 1, 2, 3])
        }
      }
    }
    expect(featured.every((h) => seen.has(h.id))).toBe(true)
    for (const team of BATTLE.GATE_ENSEMBLES)
      for (let seed = 1; seed <= 32; seed++) {
        const plan = sample(team.key, seed)
        const first = plan.ultimates.filter((c) => fullCut(c, 'first', 1) && c.entry.round === 4)
        expect(first.map((c) => c.ultimate.actor.defId).sort()).toEqual([...team.ids].sort())
        const hits = first.flatMap((c) =>
          c.ultimate.effects.map((ev) => plan.contacts.get(ev.at)?.combo ?? 0),
        )
        if (team.key === 'thunder') expect(Math.max(...hits)).toBe(2)
        if (team.key === 'voyage') expect(Math.max(...hits)).toBe(3)
      }
  })

  it('炮阵留在原位，前置增益不引发重击。二段攻击只在首个实伤顿帧一次', () => {
    const plan = sample('thunder')
    const shot = plan.ultimates.find((c) => c.ultimate.motion === 'salvo')!
    expect(shot.leap).toBeUndefined()
    expect(shot.ultimate.effects.filter((e) => e.entry.kind === 'buff')).toHaveLength(6)
    const dash = plan.ultimates.find((c) => c.ultimate.motion === 'rush')!
    const hits = dash.targets.map((e) => plan.contacts.get(e.at)!)
    expect(hits.map((c) => c.combo)).toEqual([1, 2])
    expect(hits.map((c) => c.finisher)).toEqual([true, false])
    expect(dash.leap?.hit.at).toBe(hits[0].at)
    const at = hits[0].at
    expect(advanceGateTime(plan, at, hits[0].kind === 'crit' ? 84 : 60, 'all', 1)).toBeCloseTo(at + 12)
    expect(advanceGateTime(plan, at, 60, 'all', 4)).toBe(at + 240)
  })

  it('齐射从真实队友出发，跳转和重播以当前时刻还原连击', () => {
    const plan = sample('voyage')
    const fleet = plan.ultimates.find((c) => c.ultimate.motion === 'fleet')!
    const hits = fleet.responses!.map((e) => plan.contacts.get(e.at)!)
    expect(hits.map((h) => h.combo)).toEqual([1, 2, 3])
    expect(new Set(hits.map((h) => h.actor.id)).size).toBe(3)
    const count = (t: number) => gateMoment(plan, projectState(plan.tl, t), t, 'all', 1).combo?.combo
    expect([hits[0].at, hits[2].at, hits[2].at + 600, hits[1].at, hits[0].at].map(count)).toEqual([
      undefined,
      3,
      undefined,
      2,
      undefined,
    ])
  })

  it('合成音只在正向跨过命中时播放，连击音阶上行，暴击与终结技保留各自重音', () => {
    const starts: number[] = []
    const disconnect = vi.fn()
    const node = { connect: () => node, disconnect, start() {}, stop() {} }
    const param = {
      setValueAtTime: (hz: number) => starts.push(hz),
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
    }
    class TestContext {
      state = 'running'
      sampleRate = 100
      currentTime = 1
      createGain() {
        return { ...node, gain: { ...param, setValueAtTime() {} } }
      }
      createOscillator() {
        return { ...node, frequency: param }
      }
      createBuffer() {
        return { getChannelData: () => new Float32Array(200) }
      }
      createBufferSource() {
        return { ...node }
      }
      createBiquadFilter() {
        return { ...node, frequency: {} }
      }
    }
    vi.stubGlobal('AudioContext', TestContext)
    try {
      unlockBattleSound(true)
      const audio = new GateAudio()
      const plan = sample('voyage')
      const fleet = plan.ultimates.find((c) => c.ultimate.motion === 'fleet')!
      const [one, two, three] = fleet.responses!
      const play = (at: number, speed = 1, step = 1) => {
        starts.length = 0
        audio.play(plan, at, at + step, speed, true, 'off')
        return [...starts]
      }
      expect(play(one.at)).toContain(110)
      expect(play(three.at)[0]).toBeGreaterThan(play(two.at)[0])
      expect(play(three.at, 4)).toEqual([])
      expect(play(two.at, 1, 0)).toEqual([])
      expect(play(two.at, 1, -1)).toEqual([])
      const crit = [...plan.contacts.values()].find((h) => h.kind === 'crit')!
      expect(play(crit.at)).toContain(2190)
      const ambush = sample('ambush')
      const at = ambush.duets[0].at
      starts.length = 0
      audio.play(ambush, at, at + 1, 1, true, 'all')
      expect(starts.slice(-3)).toEqual([196, 294, 392])
      starts.length = 0
      audio.play(ambush, at, at + 1, 4, true, 'all')
      audio.play(ambush, at + 1, at, 1, true, 'all')
      expect(starts).toEqual([])
      audio.stop()
      expect(disconnect).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('普通技能触发自身追击时仍保留第二道弹道', () => {
    const { roster, log } = previewGate(GATE_SHOWCASE_STAGE, 1, 'thunder')
    const cast = log.find((e) => e.kind === 'skill' && !e.charge?.spent && e.actorId === 'turing')!
    const hit = {
      round: cast.round,
      actorId: cast.actorId,
      actionId: cast.actionId,
      targetId: roster.find((u) => u.side === 'enemy')!.id,
      kind: 'damage' as const,
      amount: 25,
      text: '',
    }
    const plan = directGate(buildTimeline([cast, hit, { ...hit, kind: 'followup', amount: 0 }, hit], roster))
    expect(plan.casts[0].targets).toHaveLength(2)
    expect([...plan.contacts.values()].map((c) => c.combo)).toEqual([1, 2])
  })

  it('群攻不同目标、吸收、免疫、反伤与持续伤害均不叠加，行动和回合边界归零', () => {
    const { roster } = previewGate(GATE_SHOWCASE_STAGE - 1, 1, 'thunder')
    const [first, second] = roster.filter((u) => u.side === 'enemy')
    const hit = {
      kind: 'damage' as const,
      round: 1,
      actionId: 1,
      actorId: roster.find((u) => u.side === 'ally')!.id,
      targetId: first.id,
      amount: 12,
      text: '',
    }
    const plan = directGate(
      buildTimeline(
        [
          hit,
          { ...hit, targetId: second.id },
          { ...hit, absorbed: true },
          { ...hit, immuneElement: '火', amount: 0 },
          { ...hit, kind: 'dot' },
          { ...hit, bossCue: 'thorns', actorId: first.id, targetId: hit.actorId },
          { ...hit, crit: true },
          { ...hit, actionId: 2 },
          { ...hit, round: 2, actionId: 2 },
          { ...hit, actionId: undefined },
        ],
        roster,
      ),
    )
    expect([...plan.contacts.values()].map((h) => h.combo)).toEqual([1, 1, 1, 2, 1, 1, 1])
  })
})
