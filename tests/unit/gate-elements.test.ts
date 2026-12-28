import { describe, it, expect } from 'vitest'
import type { BattleLogEntry, SkillEffect } from '../../src/core/model/types.ts'
import { GATE_SHOWCASE_STAGE } from '../../src/core/config/art.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { buildAllyUnits, simulateBattle } from '../../src/core/systems/battle.ts'
import { buildTimeline, projectState } from '../../src/presentation/utils/battle-timeline.ts'
import { directGate } from '../../src/presentation/utils/gate-director.ts'
import { tracesAt } from '../../src/presentation/utils/gate-elements.ts'
import { makeBattleUnit, makeHero } from './helpers.ts'

function actor(id: string, effect: SkillEffect, side: 'ally' | 'enemy' = 'ally') {
  return makeBattleUnit({
    id,
    side,
    skills: [
      {
        id,
        name: id,
        kind: 'normal',
        desc: '',
        target: effect.target,
        effects: [effect],
        ratio: 0,
        cooldown: 0,
        unlockLevel: 1,
        unlockStar: 1,
      },
    ],
  })
}
function battle(team: 'blades' | 'ranged') {
  const b = previewGate(GATE_SHOWCASE_STAGE, 1001, team)
  return buildTimeline(b.log, b.roster)
}

describe('五行命中和异常状态', () => {
  it('五行取自出手者，痕迹只取最新的有效落点，快进提前散去，回跳恢复', () => {
    const plans = [directGate(battle('blades')), directGate(battle('ranged'))]
    const hits = plans.flatMap((plan) => plan.strikes)
    expect(new Set(hits.map((h) => h.actor.element))).toEqual(new Set(['金', '木', '水', '火', '土']))
    const hit = hits[0],
      at = hit.at
    const events = [hit, { ...hit, at: at + 100 }, { ...hit, kind: 'thorns' as const, at: at + 150 }]
    const traces = (t: number, fast = false) => tracesAt(events, at + t, fast).map((v) => v.hit.at - at)
    expect(traces(-1)).toEqual([])
    expect(traces(152)).toEqual([100])
    expect(traces(430)).toEqual([100])
    expect(traces(430, true)).toEqual([])
    expect(traces(1800)).toEqual([])
    expect(traces(12)).toEqual([0])
  })
  it('吸收、免疫、持续掉血和治疗均不生成第二次打击，部分吸收只生成一次', () => {
    const tl = battle('ranged'),
      base = tl.events.find((e) => e.entry.kind === 'damage')!.entry
    const log: BattleLogEntry[] = [
      { ...base, absorbed: true },
      { ...base, immuneElement: '水', amount: 0 },
      { ...base, kind: 'dot', condition: 'burn' },
      { ...base, kind: 'heal' },
      { ...base, absorbed: false, amount: 5, shieldState: { remaining: 0, absorbed: 10, broken: true } },
    ]
    const plan = directGate(buildTimeline(log, tl.roster))
    expect(plan.strikes.map((e) => e.at)).toEqual([plan.tl.events[4].at])
  })
  it('中毒与灼烧可并存，到期、重播和跳转跨过检查点也一致', () => {
    const toxin = (kind: 'poison' | 'burn', turns: number): SkillEffect => ({ type: 'dot', kind, ratio: 0.01, turns, target: 'enemy' })
    const [venom, fire] = [actor('venom', toxin('poison', 2)), actor('fire', toxin('burn', 1))]
    venom.stats.spd = 200
    for (const u of [venom, fire]) u.skills[0].cooldown = 9
    const both = simulateBattle([venom, fire], [makeBattleUnit({ id: 'foe', side: 'enemy' })], { mode: 'pve', seed: 1 }, 1)
    const tl = buildTimeline(both.log, both.roster),
      first = tl.events.find((e) => e.entry.condition === 'burn')!,
      id = first.entry.targetId
    const next = tl.events.find(
      (e) =>
        e.at > first.at && e.entry.conditionChanges?.some((item) => item.id === id && !item.active.length),
    )!
    const peek = (t: number) => projectState(tl, t).units[id].conditions
    expect(peek(first.at)).toEqual(['poison', 'burn'])
    expect(peek(next.at)).toBeUndefined()
    expect(peek(first.at - 1)).toEqual(['poison'])
    expect(peek(first.at)).toEqual(['poison', 'burn'])
    expect(battle('ranged').events.some((e) => e.entry.condition === 'stun')).toBe(true)
    // 毕昇单独上阵，墨印没人引爆才会一直掉血
    const press = buildAllyUnits([makeHero('bisheng')], { mode: 'pve', seed: 1 })
    const dummy = makeBattleUnit({ id: 'foe', side: 'enemy', hp: 1e6, maxHp: 1e6 })
    const solo = simulateBattle(press, [dummy], { mode: 'pve', seed: 1 }, 1)
    const ink = buildTimeline(solo.log, solo.roster).events.filter((e) => e.entry.condition === 'mark')
    expect(ink.some((e) => !e.entry.amount)).toBe(true)
    expect(ink.some((e) => e.entry.amount > 0)).toBe(true)
  })
  it('沉默来自技能字段，旧战报的文字不产生异常', () => {
    const a = actor('speaker', { type: 'control', kind: 'silence', target: 'allEnemies', turns: 1 })
    const b = simulateBattle([a], [makeBattleUnit({ id: 'foe', side: 'enemy' })], { mode: 'pve', seed: 1 }, 1)
    const event = b.log.find((e) => e.kind === 'control')!
    expect(event.condition).toBe('silence')
    expect(event.conditionChanges).toEqual([{ id: 'foe', active: ['silence'] }])
    const tl = buildTimeline([{ ...event, condition: undefined, conditionChanges: undefined }], b.roster)
    expect(projectState(tl, tl.duration).units.foe.conditions).toBeUndefined()
  })
  it('真实净化会在同一行动内移除徽记，不等下一回合', () => {
    const a = actor('venom', { type: 'dot', kind: 'poison', ratio: 0.1, turns: 3, target: 'allEnemies' })
    const b = actor('medic', { type: 'cleanse', target: 'poisoned' }, 'enemy')
    const result = simulateBattle([a], [b], { mode: 'pve', seed: 1 }, 1)
    const tl = buildTimeline(result.log, result.roster),
      ev = tl.events.find((e) => e.entry.skillStatus === 'cleanse')!
    expect(projectState(tl, ev.at - 1).units.medic.conditions).toEqual(['poison'])
    expect(projectState(tl, ev.at).units.medic.conditions).toBeUndefined()
  })
})
