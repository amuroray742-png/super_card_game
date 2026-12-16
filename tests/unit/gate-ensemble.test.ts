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
    const rules = new Set<string>()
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
        rule: pair.rule,
        name: pair.name,
      })
      expect(cues[1]).toMatchObject({ first: false, actor: second, partner: first, target: c })
      expect(planDuets({ ...tl, roster: [first, c] })).toHaveLength(0)
      expect(directGate(tl).contacts.size).toBe(0)
      rules.add(cues[0].rule)
    }
    expect(rules.size).toBe(12)
  })

  it('合围特写有明确的开始、结束与倍速边界，首次按搭档去重，离开后不补播', () => {
    const plan = sample('ambush')
    const [one, two] = plan.duets
    expect(one.rule).toBe('encircle')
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

  it('真实传令没有伤害，乘隙只在战报里的追加轻击落地时反馈', () => {
    const command = sample('decree')
    const cue = command.duets.find((c) => c.rule === 'command')!
    expect(cue.target).toBe(cue.partner)
    expect(command.contacts.has(cue.at)).toBe(false)
    const exploit = sample('ember')
    const hit = exploit.duets.find((c) => c.rule === 'exploit')!
    expect(exploit.contacts.has(hit.at)).toBe(false)
    expect(exploit.contacts.get(hit.end)).toMatchObject({ actor: hit.actor, target: hit.target })
  })

  it('持续治疗、标定有落点，选敌说明不冒充命中；旧战报缺少可选标记时安全略过', () => {
    for (const [team, kind] of [
      ['lotus', 'renew'],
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
