import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { GATE_ART, GATE_BOSS_DEMOS, gateSprite, gateFrame } from '../../src/core/config/art.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate, advanceGateTime, canShowGate } from '../../src/presentation/utils/gate-director.ts'
import { bossMoment, bossPose } from '../../src/presentation/utils/gate-boss.ts'

function preview(stage: number, seed = 1001) {
  const battle = previewGate(stage, seed, 'boss')
  return directGate(buildTimeline(battle.log, battle.roster))
}
const [giant, mirage, tide, storm, grove] = GATE_BOSS_DEMOS
describe('首领演出', () => {
  it('五场试映都用真实关卡和核心事件，每个首领都有完整的机制与死亡', () => {
    for (let seed = 1001; seed <= 1032; seed++) {
      for (const trial of GATE_BOSS_DEMOS) {
        const plan = preview(trial.stage, seed)
        expect(canShowGate(trial.stage, plan.tl.roster)).toBe(true)
        const boss = plan.boss!
        const kinds = boss.cues.map((c) => c.kind)
        if (trial === giant) expect(kinds).toEqual(['arrival', 'guard', 'break', 'fall'])
        if (trial === mirage) expect(kinds).toEqual(['arrival', 'summon', 'summon', 'fall'])
        if (trial === tide) expect(kinds.join(' ')).toMatch(/^arrival (regen ){2,3}fall$/)
        if (trial === storm) expect(kinds).toEqual(['arrival', 'charge', 'enrage', 'release', 'fall'])
        if (trial === grove) expect(kinds.join(' ')).toMatch(/^arrival (thorns )+fall$/)
        expect(boss.impacts.length).toBe(trial === storm ? 1 : 0)
        for (const cue of boss.cues) {
          const t = (cue.at + cue.end) / 2
          const frame = bossMoment(boss, projectState(plan.tl, t), t)!
          expect(frame.phase).toBe(cue.kind)
          expect(frame.p).toBeCloseTo(0.5)
        }
        const end = boss.cues.at(-1)!.end
        expect(bossMoment(boss, projectState(plan.tl, end), end)).toBeUndefined()
      }
    }
  })
  it('跳回狂暴前恢复蓝晶形态，退场只听 death，落雷跟随记录的实际受击者', () => {
    const { boss, tl } = preview(storm.stage)
    const at = (t: number) => bossMoment(boss, projectState(tl, t), t)!
    const time = boss!.enrage!.at
    const hit = boss!.impacts[0]
    expect(at(time).enraged).toBe(true)
    expect(at(time + 100).warning?.executeAtRound).toBe(3)
    expect(bossPose(at(time + 100), 0, false).frame).toBe(5)
    expect(at(hit.at - 1).impacts).toHaveLength(0)
    expect(at(hit.at).impacts).toEqual([hit])
    expect(at(hit.at).warning).toBeUndefined()
    expect(at(time - 1).enraged).toBe(false)
    expect(bossPose(at(time - 1), 0, false).frame).toBe(1)
    const death = boss!.cues.at(-1)!.at
    expect(at(death - 1).phase).not.toBe('fall')
    expect(at(death).phase).toBe('fall')
  })
  it('打断、一般增益和后续普通行动不产生狂暴或落雷', () => {
    const { boss, tl } = preview(storm.stage)
    const telegraph = boss!.cues.find((c) => c.kind === 'charge')!.event.entry
    const id = boss!.actor.id
    const data = buildTimeline(
      [
        tl.events[0].entry,
        telegraph,
        { ...telegraph, telegraph: undefined, kind: 'interrupt', actorId: tl.roster[0].id, targetId: id },
        { ...boss!.enrage!.event.entry, bossCue: undefined },
        { ...boss!.cues.find((c) => c.kind === 'release')!.event.entry, bossCue: undefined },
        boss!.impacts[0].entry,
      ],
      tl.roster,
    )
    const p = directGate(data)
    expect(p.boss!.impacts).toHaveLength(0)
    expect(p.boss!.enrage).toBeUndefined()
    const t = data.events[2].at
    expect(bossMoment(p.boss, projectState(data, t), t)).toMatchObject({
      phase: 'interrupt',
      warning: undefined,
    })
  })
  it('破盾动作允许缺图，慢镜头跨段推进与逐帧相同，高倍速不延长', () => {
    const plan = preview(giant.stage)
    const t = plan.boss!.cues.find((c) => c.kind === 'break')!.at
    const frame = bossMoment(plan.boss, projectState(plan.tl, t), t)!
    expect(bossPose(frame, 3, true)).toEqual({ extra: true, frame: 2 })
    expect(bossPose(frame, 3, false)).toEqual({ extra: false, frame: 3 })
    for (const { stage } of GATE_BOSS_DEMOS) {
      const p = preview(stage)
      let small = 0
      for (let i = 0; i < 1500; i++) small = advanceGateTime(p, small, 17, 'all', 1)
      expect(advanceGateTime(p, 0, 1500 * 17, 'all', 1)).toBeCloseTo(small, 5)
      expect(advanceGateTime(p, 0, 1000, 'all', 4)).toBe(4000)
      expect(advanceGateTime(p, 0, 1000, 'all', 8)).toBe(8000)
      expect(advanceGateTime(p, 0, 1000000, 'off', 1)).toBe(p.tl.duration)
    }
  })
  it('八帧雷髓双形态和四帧荒原补帧逐格验证透明轮廓', async () => {
    for (const trial of [giant, storm]) {
      const actor = preview(trial.stage).boss!.actor
      const sprite = gateSprite(actor)!
      const sheet = trial === giant ? GATE_ART.fracture : GATE_ART.thunder
      for (let i = 0; i < (trial === giant ? 4 : 8); i++) {
        const { x, y, w, h } = gateFrame(sprite, i)
        const data = await sharp('public' + sheet)
          .extract({ left: x, top: y, width: w, height: h })
          .extractChannel('alpha')
          .raw()
          .toBuffer()
        const coverage = data.filter((v) => v > 125).length / (w * h)
        expect(coverage).toBeGreaterThan(0.2)
        expect(coverage).toBeLessThan(0.88)
      }
    }
  })
})
