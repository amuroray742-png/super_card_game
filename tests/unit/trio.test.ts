import { describe, expect, it } from 'vitest'
import { GATE_FACE_X, GATE_SHOWCASE_STAGE, gateSprite, TRIO_DEMOS } from '../../src/core/config/art.ts'
import { TRIO } from '../../src/core/config/economy.ts'
import { TRIOS, TRIO_LIST } from '../../src/core/config/trios.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { previewGate } from '../../src/core/systems/gate-preview.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { simulateBattle } from '../../src/core/systems/battle.ts'
import { teamTrios } from '../../src/core/systems/trio.ts'
import { formatNumber } from '../../src/core/utils/format.ts'
import type { BattleContext, BattleUnit, SkillDef, SkillTarget, TrioId } from '../../src/core/model/types.ts'
import { collectEffects, EVENT_DURATION, gateTimeline } from '../../src/presentation/utils/battle-timeline.ts'
import { soundCues } from '../../src/presentation/utils/gate-audio.ts'
import { advanceGateTime, directGate } from '../../src/presentation/utils/gate-director.ts'
import { fullTrio, trioAt, TRIO_FACTOR } from '../../src/presentation/utils/gate-trio.ts'
import { trioHint, trioProgressList, trioTag } from '../../src/presentation/utils/team-view.ts'
import { sampleTeams, trioGain } from '../../tools/balance/archetype-teams.ts'
import { FORMED_TEAMS, LOOSE_TEAMS } from '../../tools/balance/reference-build.ts'
import { makeBattleUnit } from './helpers.ts'

const pve: BattleContext = { mode: 'pve', seed: 47 }
const strike = (target: SkillTarget): SkillDef => ({
  id: 'normal', name: '测试', kind: 'normal', desc: '', target, effects: [{ type: 'damage', target, ratio: 0.01 }],
  ratio: 1, cooldown: 0, unlockLevel: 1, unlockStar: 1,
})
const team = (ids: readonly string[], extra: Partial<BattleUnit> = {}) =>
  ids.map((id, slot) => makeBattleUnit({ id, slot, skills: [strike('enemy')], hp: 1e6, maxHp: 1e6, ...extra }))
const foe = (id: string, slot: number, extra: Partial<BattleUnit> = {}) =>
  makeBattleUnit({ id, slot, side: 'enemy', skills: [], hp: 1e6, maxHp: 1e6, ...extra })
const fight = (allies: BattleUnit[], enemies: BattleUnit[], ctx = pve) => simulateBattle(allies, enemies, ctx, ctx.seed).log
const calls = (log: ReturnType<typeof fight>) => log.filter((e) => e.trio && e.kind === 'tactic')
const hits = (log: ReturnType<typeof fight>, id?: TrioId) =>
  log.filter((e) => e.trio && e.kind === 'damage' && (!id || e.trio === id))

describe('群英合击的规则', () => {
  it('第二回合开始时放一次，三人依次出手，先于所有人的行动', () => {
    const log = fight(team(TRIOS.shuhan.members), [foe('e', 0)])
    const [call, ...rest] = calls(log)
    expect(rest).toEqual([])
    expect(call.round).toBe(TRIO.ROUND)
    expect(call.text).toBe('zhaoyun、zhangfei、huangzhong合击「蜀汉名将」')
    const at = log.indexOf(call)
    expect(log[at - 1].kind).toBe('round')
    const own = log.slice(at + 1).filter((e) => e.actionId === call.actionId)
    expect(own.map((e) => [e.kind, e.actorId, e.targetId])).toEqual(
      TRIOS.shuhan.members.map((id) => ['damage', id, 'e']),
    )
    // 每击都是配置的倍率，三人攻击力相同。随机浮动不超过一成
    for (const e of own) expect(Math.abs(e.amount / (100 * TRIOS.shuhan.ratio) - 1)).toBeLessThan(0.11)
  })
  it('缺人、有人倒下和竞技场都不放', () => {
    const [a, b, c] = TRIOS.shuhan.members
    expect(calls(fight(team([a, b, 'libai']), [foe('e', 0)]))).toEqual([])
    const fallen = team([a, b, c])
    fallen[2].hp = 1
    const killer = foe('e', 0, { skills: [strike('allEnemies')] })
    killer.stats.spd = 300
    expect(calls(fight(fallen, [killer]))).toEqual([])
    expect(calls(fight(team([a, b, c]), [foe('e', 0)], { mode: 'arena', seed: 47 }))).toEqual([])
  })
  it('两组都齐时分两回合放', () => {
    const ids = [...TRIOS.xila.members, ...TRIOS.tianwen.members]
    expect(teamTrios(ids).map((t) => t.id)).toEqual(['xila', 'tianwen'])
    expect(calls(fight(team(ids), [foe('e', 0)])).map((e) => [e.trio, e.round])).toEqual([
      ['xila', TRIO.ROUND],
      ['tianwen', TRIO.ROUND + 1],
    ])
  })
  it('群攻时每名敌人各挨一下，敌人少于三名时轮着打，三人都出手', () => {
    const allies = team(TRIOS.chibi.members)
    const six = hits(fight(allies, [0, 1, 2, 3, 4, 5].map((slot) => foe('e' + slot, slot))))
    expect(new Set(six.map((e) => e.targetId)).size).toBe(6)
    expect(six).toHaveLength(6)
    const one = hits(fight(team(TRIOS.chibi.members), [foe('e', 0)]))
    expect(one.map((e) => e.actorId)).toEqual(TRIOS.chibi.members)
  })
  it('目标中途倒下，余下的人改打下一名', () => {
    const log = hits(fight(team(TRIOS.shuhan.members), [foe('front', 0, { hp: 700 }), foe('back', 3)]))
    expect(log.map((e) => e.targetId)).toEqual(['front', 'back', 'back'])
  })
  it('不产蓄力，也不引爆', () => {
    const allies = team(TRIOS.shuhan.members, { detonates: ['designate'] })
    const maker = makeBattleUnit({
      id: 'maker', slot: 3, makes: ['designate'],
      skills: [{ ...strike('enemy'), effects: [{ type: 'designate', target: 'enemy' }] }],
    })
    maker.stats.spd = 1
    // 制造者最后行动，标定留到下一回合的合击
    const log = fight([...allies, maker], [foe('e', 0)])
    const at = log.indexOf(calls(log)[0])
    const next = log.findIndex((e, i) => i > at && e.kind === 'skill')
    expect(log.slice(at, next).some((e) => e.detonate || e.charge)).toBe(false)
    expect(log.slice(next).some((e) => e.detonate)).toBe(true)
  })
  it.each([
    ['hongmen', 'control'],
    ['chibi', 'dot'],
    ['mobei', 'debuff'],
    ['tianwen', 'debuff'],
    ['xila', 'buff'],
  ] as const)('%s 的附加效果在三人打完之后生效', (id, kind) => {
    const log = fight(team(TRIOS[id].members), [foe('e', 0)])
    const call = calls(log)[0]
    const last = log.lastIndexOf(hits(log, id).at(-1)!)
    const effect = log.findIndex((e) => e.actionId === call.actionId && e.kind === kind)
    expect(effect).toBeGreaterThan(last)
    expect(log[effect].actorId).toBe(TRIOS[id].members[0])
  })
  it('震慑让敌人当回合不能行动', () => {
    const enemy = foe('e', 0, { skills: [strike('enemy')] })
    const log = fight(team(TRIOS.hongmen.members), [enemy]).filter((e) => e.round === TRIO.ROUND)
    expect(log.some((e) => e.kind === 'control' && e.actorId === 'e')).toBe(true)
    expect(log.some((e) => e.kind === 'skill' && e.actorId === 'e')).toBe(false)
  })
})

describe('群英合击的配置和强度', () => {
  it('说明里的倍率就是实际倍率，蜀汉名将确实最高', () => {
    for (const t of TRIO_LIST) expect(t.desc).toContain(`每击 ${Math.round(t.ratio * 100)}% 攻击`)
    expect(Math.max(...TRIO_LIST.map((t) => t.ratio))).toBe(TRIOS.shuhan.ratio)
    expect(TRIOS.shuhan.desc).toContain('最高')
  })
  it('标定难度的参考队没有凑齐任何一组', () => {
    for (const ids of [...LOOSE_TEAMS, ...FORMED_TEAMS]) expect(teamTrios(ids)).toEqual([])
  })
  it('十八人的立绘都登记了脸的位置', () => {
    for (const id of TRIO_LIST.flatMap((t) => t.members)) {
      const key = gateSprite({ defId: id, side: 'ally' } as Parameters<typeof gateSprite>[0])?.splash
      expect(GATE_FACE_X[key!], id).toBeGreaterThan(0)
    }
  })
  it('单组只加几个百分点，不值得为它拆掉流派', () => {
    const teams = sampleTeams('designate', 0, 0, 4)
    const gains = TRIO_LIST.map((t) => trioGain(t, teams, 3))
    const average = gains.reduce((a, b) => a + b, 0) / gains.length
    expect(average).toBeGreaterThan(0.01)
    expect(average).toBeLessThan(0.05)
    for (const g of gains) expect(g).toBeLessThan(0.07)
  }, 60_000)
})

describe('群英合击的演出', () => {
  const demos = TRIO_DEMOS.map(({ key }) => {
    const battle = previewGate(GATE_SHOWCASE_STAGE, 1, key)
    return { battle, plan: directGate(gateTimeline(battle)) }
  })
  it('三队试映依次放出全部六组', () => {
    expect(demos.flatMap(({ plan }) => plan.trios.map((c) => c.trio.id)).sort()).toEqual(Object.keys(TRIOS).sort())
    for (const { plan } of demos) expect(plan.trios).toHaveLength(2)
  })
  it('署名、落点和时刻取自战报，每一击都是重击', () => {
    for (const { plan } of demos) for (const cue of plan.trios) {
      expect(cue.actors.map((u) => u.defId)).toEqual([...cue.trio.members])
      expect(cue.wide).toBe(false)
      expect(cue.cut - cue.at).toBe(EVENT_DURATION.tactic)
      expect(cue.hits.length).toBeGreaterThanOrEqual(3)
      for (const hit of cue.hits) {
        expect(hit.at).toBeGreaterThanOrEqual(cue.cut)
        const { entry } = plan.tl.events.find((e) => e.at === hit.at)!
        expect([entry.actorId, entry.targetId]).toEqual([hit.actor.id, hit.target.id])
        // 被护盾全额挡下时没有重击反馈，声音和飘字走护盾那一套
        if (!entry.absorbed) expect(['heavy', 'crit']).toContain(plan.contacts.get(hit.at)?.kind)
      }
      expect(trioAt(plan.trios, cue.at - 1)).not.toBe(cue)
      expect(trioAt(plan.trios, cue.at)).toBe(cue)
      expect(trioAt(plan.trios, cue.end)).not.toBe(cue)
    }
  })
  it('特写放慢时间，关闭特写或高倍速时不放慢', () => {
    const { plan } = demos[0]
    const [cue] = plan.trios
    const pace = (mode: 'first' | 'all' | 'off', speed: number) => advanceGateTime(plan, cue.at, 60, mode, speed) - cue.at
    expect(pace('first', 1)).toBeCloseTo(60 / TRIO_FACTOR)
    expect(pace('all', 2)).toBeCloseTo(120 / TRIO_FACTOR)
    expect(pace('off', 1)).toBe(60)
    expect(pace('all', 4)).toBe(240)
    expect(fullTrio({ ...cue, wide: true }, 'all', 1)).toBe(false)
  })
  it('同一目标上的三击合成一个数，不混进别人的伤害', () => {
    // 一队的两组打的是同一名首领，数字也要分开
    for (const { battle, plan } of demos) for (const cue of plan.trios) {
      const last = cue.hits.at(-1)!
      const floats = collectEffects(plan.tl, last.at).filter((f) => f.kind === 'float-trio' && f.targetId === last.target.id)
      expect(floats).toHaveLength(1)
      const total = battle.log
        .filter((e) => e.trio === cue.trio.id && e.kind === 'damage' && !e.absorbed && e.targetId === last.target.id)
        .reduce((sum, e) => sum + e.amount, 0)
      expect(floats[0].value).toBe(total)
    }
  })
  it('入场有鼓和钟，高倍速仍有重音', () => {
    const { plan } = demos[0]
    const [cue] = plan.trios
    const names = soundCues(plan, cue.at, cue.at + 1, 1, true).map((s) => s.name)
    expect(names.filter((n) => n === 'note-drum')).toHaveLength(3)
    expect(names).toContain('note-bell')
    expect(soundCues(plan, cue.at, cue.at + 1, 8, true).some((s) => s.heavy)).toBe(true)
  })
  it('结算写明每组打出多少伤害，护盾挡下的也算', () => {
    for (const { battle, plan } of demos) for (const { trio } of plan.trios) {
      const total = hits(battle.log, trio.id)
        .reduce((sum, e) => sum + e.amount + (e.absorbed ? 0 : (e.shieldState?.absorbed ?? 0)), 0)
      expect(battle.tacticalHighlight).toContain(`合击「${trio.name}」打出 ${formatNumber(total)} 点伤害`)
    }
  })
})

describe('群英合击的提示', () => {
  const save = (up: readonly string[], owned: string[] = []) => {
    const s = createNewSave(0)
    for (const id of [...up, ...owned]) s.heroes[id] = createHeroState(id, 0)
    s.team.slots = [...up, ...Array<null>(6 - up.length).fill(null)]
    return s
  }
  it('写明已凑齐、差谁、手上有没有，差得远时不提', () => {
    expect(trioHint(save(TRIOS.hongmen.members))).toEqual({ title: '可放合击「鸿门宴」', detail: '樊哙、张良、项羽' })
    expect(trioHint(save(['fankuai', 'zhangliang'], ['xiangyu']))).toEqual({
      title: '合击「鸿门宴」还差一位', detail: '可以换上项羽',
    })
    expect(trioHint(save(['fankuai', 'zhangliang']))?.detail).toBe('可以招募项羽')
    expect(trioHint(save(['fankuai']))).toBeUndefined()
    // 两组都只差一位时，先说手上有人能补的
    expect(trioHint(save(['fankuai', 'zhangliang', 'zhouyu', 'caocao'], ['zhugeliang']))?.title).toContain('赤壁')
    expect(trioHint(save([...TRIOS.hongmen.members, ...TRIOS.chibi.members]))?.title).toBe('可放合击「鸿门宴」「赤壁」')
  })
  it('名单按差得少的排，选人标签只在同组有人上阵时出现', () => {
    const s = save(['zhaoyun', 'zhangfei'], ['huangzhong'])
    const [first, second] = trioProgressList(s)
    expect([first.trio.id, first.missing, second.missing]).toEqual(['shuhan', 1, 3])
    expect(first.members.map((m) => m.state)).toEqual(['team', 'team', 'owned'])
    expect(trioTag(s, 'huangzhong')).toBe('合击 蜀汉名将')
    expect(trioTag(s, 'xiangyu')).toBeUndefined()
    expect(trioTag(s, 'libai')).toBeUndefined()
    expect(trioTag(save(['zhaoyun']), 'zhaoyun')).toBeUndefined()
  })
})
