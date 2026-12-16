import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { GATE_ART, GATE_BOSS_DEMOS, gateSprite, gateFrame } from '../../src/core/config/art.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, collectEffects, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate, advanceGateTime, canShowGate } from '../../src/presentation/utils/gate-director.ts'
import { bossMoment, bossPose } from '../../src/presentation/utils/gate-boss.ts'

function preview(stage: number, seed = 1001) {
  const battle = previewGate(stage, seed, 'boss')
  return directGate(buildTimeline(battle.log, battle.roster))
}
const [giant, mirage, tide, storm, grove, magma, frost, dream, abyss, star] = GATE_BOSS_DEMOS
describe('首领演出', () => {
  it('十场试映都用真实关卡和核心事件，每个首领都有完整的机制与死亡', () => {
    for (let seed = 1001; seed <= 1032; seed++) {
      for (const trial of GATE_BOSS_DEMOS) {
        const plan = preview(trial.stage, seed)
        expect(canShowGate(trial.stage, plan.tl.roster)).toBe(true)
        const boss = plan.boss!
        const kinds = boss.cues.map((c) => c.kind)
        if (trial === giant || trial === star) expect(kinds).toEqual(['arrival', 'guard', 'break', 'fall'])
        if (trial === mirage || trial === dream)
          expect(kinds).toEqual(['arrival', 'summon', 'summon', 'fall'])
        if (trial === tide) expect(kinds.join(' ')).toMatch(/^arrival (regen ){2,3}fall$/)
        if (trial === storm) expect(kinds).toEqual(['arrival', 'charge', 'enrage', 'release', 'fall'])
        if (trial === grove) expect(kinds.join(' ')).toMatch(/^arrival (thorns )+fall$/)
        if (trial === magma || trial === frost) expect(kinds.join(' ')).toMatch(/^arrival (immunity )+fall$/)
        if (trial === abyss)
          expect(kinds.join(' ')).toMatch(/^arrival charge (release enrage|enrage release) fall$/)
        expect(boss.impacts.length).toBe(trial === storm ? 1 : trial === abyss ? 6 : 0)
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
  it.each([
    [magma.stage, '火'],
    [frost.stage, '水'],
  ] as const)('第 %i 关保留真实施法，免疫%s时无伤害、震动或飘字', (stage, element) => {
    const { boss, casts, contacts, tl } = preview(stage)
    const blocked = tl.events.filter((e) => e.entry.immuneElement)
    const cues = boss!.cues.filter((c) => c.kind === 'immunity')
    expect(cues.map((c) => c.event)).toEqual(blocked)
    expect(blocked.length).toBeGreaterThan(1)
    expect(casts.some((c) => c.ultimate && c.targets.some((e) => blocked.includes(e)))).toBe(true)
    if (stage === magma.stage) expect(casts.some((c) => c.leap && blocked.includes(c.leap.hit))).toBe(true)
    for (const [i, cue] of cues.entries()) {
      const { entry, at } = cue.event
      expect(entry).toMatchObject({
        kind: 'damage',
        amount: 0,
        immuneElement: element,
        targetId: boss!.actor.id,
      })
      expect(casts.some((c) => c.entry.actorId === entry.actorId && c.targets.includes(cue.event))).toBe(true)
      expect(contacts.has(at)).toBe(false)
      expect(
        collectEffects(tl, at).some(
          (fx) =>
            fx.targetId === entry.targetId &&
            (fx.kind === 'float-crit' || fx.kind === 'float-damage' || fx.kind === 'hit'),
        ),
      ).toBe(false)
      expect(projectState(tl, at).units[entry.targetId].hp).toBe(
        projectState(tl, at - 1).units[entry.targetId].hp,
      )
      expect((cue.end - at) * cue.factor).toBeCloseTo(i ? 310 : 780)
      const moment = bossMoment(boss, projectState(tl, at), at)!
      expect(bossPose(moment, 0, false).frame).toBe(4)
    }
    const fall = boss!.cues.at(-1)!.at
    expect(bossPose(bossMoment(boss, projectState(tl, fall), fall)!, 0, false).frame).toBe(5)
    const before = blocked[0].at - 1
    expect(bossMoment(boss, projectState(tl, before), before)!.phase).toBe('idle')
    // 旧战报只有 0 点伤害，不得从文案、五行或首领类型反推免疫。
    const legacy = directGate(
      buildTimeline(
        tl.events.map(({ entry }) => ({ ...entry, immuneElement: undefined })),
        tl.roster,
      ),
    )
    expect(legacy.boss!.cues.some((c) => c.kind === 'immunity')).toBe(false)
    expect(
      legacy.casts.flatMap((c) => c.targets).some((e) => e.entry.kind === 'damage' && !e.entry.amount),
    ).toBe(false)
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
  it.each([
    [1001, false],
    [1007, true],
  ] as const)('凝视逐人命中，种子 %i 的狂暴先于释放为 %s，回跳还原蓝瞳', (seed, early) => {
    const { boss, tl } = preview(abyss.stage, seed)
    const at = (t: number) => bossMoment(boss, projectState(tl, t), t)!
    const release = boss!.cues.find((c) => c.kind === 'release')!
    const targets = boss!.impacts
    expect(boss!.atlas).toBe('watcher')
    expect(boss!.enrage!.at < release.at).toBe(early)
    expect(at(release.at - 1).warning).toMatchObject({ scope: 'allEnemies', executeAtRound: 3 })
    expect(at(release.at).warning).toBeUndefined()
    expect(at(targets[0].at - 1).impacts).toHaveLength(0)
    expect(targets.map((e) => e.entry.targetId)).toEqual(release.event.entry.hits![0].actual)
    for (const hit of targets) {
      const moment = at(hit.at)
      expect(moment.phase).toBe('gaze')
      expect(moment.impacts.at(-1)).toBe(hit)
      expect(
        moment.impacts.every((e) => e.at <= hit.at && e.entry.actionId === release.event.entry.actionId),
      ).toBe(true)
      expect(bossPose(moment, 0, false).frame).toBe(early ? 6 : 2)
    }
    const enrage = boss!.enrage!
    expect(at(enrage.end).enraged).toBe(true)
    expect(at(enrage.at - 1).enraged).toBe(false)
    expect(bossPose(at(enrage.at - 1), 0, false).frame).toBeLessThan(4)
  })
  it.each([storm.stage, abyss.stage])(
    '第 %i 关打断、一般增益和后续普通行动不产生狂暴、落雷或凝视',
    (stage) => {
      const { boss, tl } = preview(stage)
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
    },
  )
  it('星盘按真实盾量点亮。起盾、吸收、碎裂与击破用独立帧，倒播会还原', () => {
    const { boss, tl } = preview(star.stage)
    const [arrival, guard, broken, fall] = boss!.cues
    const moment = (at: number) => bossMoment(boss, projectState(tl, at), at)!
    expect(boss!.atlas).toBe('empyrean')
    expect(moment(guard.at - 1).shieldRatio).toBe(0)
    expect(moment(guard.at).shieldRatio).toBeCloseTo(
      guard.event.entry.shieldState!.remaining / boss!.shieldCapacity,
    )
    expect(moment(broken.at - 1).shieldRatio).toBeGreaterThan(0)
    expect(moment(broken.at).shieldRatio).toBe(0)
    expect(moment(fall.at).finisher?.id).toBe(fall.event.entry.actorId)
    expect(moment(fall.end)).toBeUndefined()
    for (const [event, expected] of [
      [fall, 7],
      [broken, 6],
      [boss!.absorptions[1], 5],
      [guard, 4],
      [arrival, 1],
    ] as const) {
      const frame = moment(event.at)
      expect(bossPose(frame, 3, true)).toEqual({ extra: false, frame: expected })
    }
    expect(bossPose(moment(guard.end + 1), 2, false).frame).toBe(2)
    expect(moment(guard.at).absorption).toBe(1)
    expect(moment(arrival.at).absorption).toBe(0)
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
