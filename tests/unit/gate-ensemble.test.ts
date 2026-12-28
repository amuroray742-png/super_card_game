import { describe, expect, it } from 'vitest'
import { GATE_SHOWCASE_STAGE } from '../../src/core/config/art.ts'
import { PARTNERS } from '../../src/core/config/partners.ts'
import { previewGate, type GateDemoTeam } from '../../src/core/systems/gate-preview.ts'
import { buildTimeline, EVENT_DURATION, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate, advanceGateTime } from '../../src/presentation/utils/gate-director.ts'
import {
  duetAt,
  fullDuet,
  ensemblePose,
  planArrival,
  planDuets,
} from '../../src/presentation/utils/gate-ensemble.ts'

function sample(team: GateDemoTeam) {
  const { log, roster } = previewGate(GATE_SHOWCASE_STAGE, 1, team)
  return directGate(buildTimeline(log, roster))
}

describe('全员入场、待机和搭档演出', () => {
  it('按真实槽位错开落地，跳回与重播重现同一姿态，高倍速直接站定', () => {
    const plan = sample('ambush')
    const arrival = plan.arrival!
    expect(arrival.end).toBeLessThanOrEqual(plan.tl.events[1].at)
    expect(planArrival({ ...plan.tl, events: plan.tl.events.slice(1) })).toBeUndefined()
    const pose = (t: number, slot = 1, speed = 1) => ensemblePose(slot, 'ink', t, arrival, speed)
    const landing = pose(arrival.end * 0.44)
    expect(landing.frame).toBe(0)
    expect(pose(arrival.end * 0.44, 5).frame).toBe(1)
    expect(pose(35, 5).alpha).toBeLessThan(pose(35, 1).alpha)
    expect(pose(35, 5, 4)).toMatchObject({ frame: 2, lift: 0, alpha: 1, breath: 0 })
    const frames = new Set<number>()
    for (let t = arrival.end; t < 2400; t += 30) frames.add(pose(t).frame)
    expect(frames).toEqual(new Set([2, 3]))
    expect(pose(arrival.end * 0.44)).toEqual(landing)
    // 首领自带较长的登场。两种开场共用一个时间窗。
    const boss = plan.boss!.cues.find((c) => c.at === 0)!
    expect(advanceGateTime(plan, 0, 100, 'all', 1)).toBeCloseTo(100 / Math.max(arrival.factor, boss.factor))
    expect(advanceGateTime(plan, 0, 100, 'all', 4)).toBe(400)
  })

  it('全部搭档均可双向同屏，只读取事件里的发起者、搭档与目标，缺席、同人或纯文案不触发', () => {
    const { roster, log } = previewGate(GATE_SHOWCASE_STAGE, 1, 'ambush')
    const base = log.find((e) => e.bond)!
    const [a, b, c] = roster.filter((u) => u.side === 'ally')
    const motifs = new Set<string>()
    for (const pair of PARTNERS) {
      const first = { ...a, defId: pair.members[0] },
        second = { ...b, defId: pair.members[1] }
      const event = {
        ...base,
        actorId: first.id,
        targetId: c.id,
        bond: { name: pair.name, initiator: first.id, partner: second.id },
      }
      const reverse = {
        ...event,
        actorId: second.id,
        bond: { name: pair.name, initiator: second.id, partner: first.id },
      }
      const tl = buildTimeline(
        [
          event,
          reverse,
          { ...event, bond: undefined },
          { ...event, targetId: '' },
          { ...event, bond: { ...event.bond, partner: first.id } },
        ],
        [first, second, c],
      )
      const cues = planDuets(tl)
      expect(cues).toHaveLength(2)
      expect(cues[0]).toMatchObject({
        first: true,
        actor: first,
        partner: second,
        target: c,
        motif: pair.motif,
        name: pair.name,
      })
      expect(cues[1]).toMatchObject({ first: false, actor: second, partner: first, target: c })
      expect(planDuets({ ...tl, roster: [first, c] })).toHaveLength(0)
      expect(directGate(tl).contacts.size).toBe(0)
      motifs.add(cues[0].motif)
    }
    expect(motifs.size).toBe(12)
  })

  it('合围特写有明确的开始、结束与倍速边界，首次按搭档去重，离开后不补播', () => {
    const plan = sample('ambush')
    const [one, two] = plan.duets.filter((c) => c.motif === 'encircle')
    expect(one).toBe(plan.duets[0])
    expect(one.end - one.at).toBe(EVENT_DURATION.tactic)
    expect(fullDuet(one, 'first', 2)).toBe(true)
    expect(fullDuet(two, 'first', 1)).toBe(false)
    expect(fullDuet(two, 'all', 1)).toBe(true)
    expect(fullDuet(one, 'off', 1)).toBe(false)
    expect(fullDuet(one, 'all', 4)).toBe(false)
    expect(fullDuet({ ...one, wide: true }, 'all', 1)).toBe(false)
    const at = (t: number) => duetAt(plan.duets, t)?.p
    expect([one.at - 1, one.at, one.end, two.at, one.at + 160].map(at)).toEqual([
      undefined,
      0,
      undefined,
      0,
      0.5,
    ])
    expect(advanceGateTime(plan, one.at, 280, 'all', 1)).toBeCloseTo(one.at + 100)
    expect(advanceGateTime(plan, one.at, 280, 'off', 1)).toBe(one.at + 280)
    expect(advanceGateTime(plan, one.at, 70, 'all', 4)).toBe(one.at + 280)
    expect(projectState(plan.tl, one.at).units[one.target.id].hp).toBe(
      projectState(plan.tl, one.end - 1).units[one.target.id].hp,
    )
  })

  it('传令与乘隙没有伤害，合围只在补上的那一击落地时反馈', () => {
    for (const [team, motif, side] of [
      ['decree', 'command', 'ally'],
      ['ember', 'exploit', 'enemy'],
    ] as const) {
      const plan = sample(team)
      const cue = plan.duets.find((c) => c.motif === motif)!
      expect(cue.target.side).toBe(side)
      expect(plan.contacts.has(cue.at)).toBe(false)
      expect(plan.contacts.has(cue.end)).toBe(false)
    }
    const plan = sample('ambush')
    // 第一次补的那一击被首领护盾挡下，看破盾之后的
    const hit = plan.duets.filter((c) => c.motif === 'encircle').at(-1)!
    expect(plan.contacts.has(hit.at)).toBe(false)
    expect(plan.contacts.get(hit.end)).toMatchObject({ actor: hit.actor, target: hit.target })
  })

  it('持续治疗、标定有落点，选敌说明不冒充命中；旧战报缺少可选标记时安全略过', () => {
    for (const [team, kind] of [
      ['verse', 'renew'],
      ['ambush', 'designate'],
    ] as const) {
      const plan = sample(team)
      const cast = plan.ultimates.find((c) => c.ultimate.effects.some((e) => e.entry.skillStatus === kind))!
      const effect = cast.ultimate.effects.find((e) => e.entry.skillStatus === kind)!
      expect(plan.contacts.has(effect.at)).toBe(false)
      const replay = (flag: boolean) =>
        directGate(
          buildTimeline(
            [cast.entry, { ...effect.entry, skillStatus: flag ? kind : undefined }],
            plan.tl.roster,
          ),
        )
      expect(replay(true).ultimates[0].ultimate.effects[0].entry.targetId).toBe(effect.entry.targetId)
      expect(replay(false).ultimates).toHaveLength(0)
    }
  })
})
