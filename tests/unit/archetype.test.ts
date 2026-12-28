import { describe, expect, it } from 'vitest'
import { ARCHETYPE_LIST, ARCHETYPES } from '../../src/core/config/archetypes.ts'
import { ARCHETYPE } from '../../src/core/config/economy.ts'
import { HEROES, getHero } from '../../src/core/config/heroes/index.ts'
import { PARTNERS } from '../../src/core/config/partners.ts'
import { getStage, stageEncounter } from '../../src/core/config/stages.ts'
import { arenaContext } from '../../src/core/systems/arena.ts'
import { heroArchetypes, teamArchetypes } from '../../src/core/systems/archetype.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { buildAllyUnits, runBattle, simulateBattle } from '../../src/core/systems/battle.ts'
import type { ArchetypeId, BattleUnit, SkillDef, SkillEffect } from '../../src/core/model/types.ts'
import { formatNumber } from '../../src/core/utils/format.ts'
import { buildTimeline, collectEffects } from '../../src/presentation/utils/battle-timeline.ts'
import { soundCues } from '../../src/presentation/utils/gate-audio.ts'
import { blastAt } from '../../src/presentation/utils/gate-detonate.ts'
import { directGate } from '../../src/presentation/utils/gate-director.ts'
import { archetypeHint, archetypeMembers, archetypeTags } from '../../src/presentation/utils/team-view.ts'
import { makeBattleUnit, makeHero } from './helpers.ts'

const ctx = { mode: 'pve' as const, seed: 47 }
const skill = (effects: SkillEffect[]): SkillDef => ({
  id: 'normal', name: '测试', kind: 'normal', desc: '', target: effects[0].target, effects,
  ratio: 1, cooldown: 0, unlockLevel: 1, unlockStar: 1,
})
const attack = skill([{ type: 'damage', target: 'enemy', ratio: 1 }])
const designate = skill([{ type: 'designate', target: 'enemy' }])
/** 各流派制造者的战技，和利用者一起上阵就能引爆 */
const MAKE: Record<ArchetypeId, SkillEffect> = {
  designate: designate.effects[0],
  dot: { type: 'dot', kind: 'burn', target: 'enemy', turns: 3, ratio: 0.2 },
  stun: { type: 'control', kind: 'stun', target: 'enemy', turns: 1 },
  shield: { type: 'shield', target: 'ally', ratio: 0.3 },
}
const maker = (id: string, extra: Partial<BattleUnit> = {}) => {
  const unit = makeBattleUnit({ id, skills: [designate], ...extra })
  unit.stats.spd = 300
  return unit
}
const user = (id: string, extra: Partial<BattleUnit> = {}) =>
  makeBattleUnit({ id, slot: 1, skills: [attack], detonates: ['designate'], ...extra })
const foe = (id: string, slot: number, extra: Partial<BattleUnit> = {}) =>
  makeBattleUnit({ id, slot, side: 'enemy', skills: [], hp: 1e6, maxHp: 1e6, ...extra })
/** 指定流派的一名制造者和一名利用者 */
const duo = (id: ArchetypeId, taker: Partial<BattleUnit> = {}) => [
  maker('m', { skills: [skill([MAKE[id]])], makes: [id] }),
  user('u', { detonates: [id], ...taker }),
]
/** 只看第一回合 */
function round(allies: BattleUnit[], enemies: BattleUnit[], n = 1) {
  return simulateBattle(allies, enemies, ctx, ctx.seed).log.filter((e) => e.round === n)
}
const blasts = (log: ReturnType<typeof round>) => log.filter((e) => e.detonate && e.kind === 'damage')

describe('标定的制造与引爆', () => {
  it('利用者命中队友的标定时消耗它，并追加一次高倍率重击', () => {
    const log = round([maker('m'), user('u')], [foe('e', 0)])
    const [hit, blast] = log.filter((e) => e.actorId === 'u' && e.kind === 'damage')
    expect(hit.detonate).toBeUndefined()
    expect(blast).toMatchObject({ targetId: 'e', detonate: { archetype: 'designate', maker: 'm' } })
    // 随机浮动之外就是倍率
    expect(blast.amount / hit.amount).toBeGreaterThan(ARCHETYPE.DESIGNATE_RATIO * 0.75)
    expect(log.find((e) => e.detonate && e.kind === 'tactic')?.text).toBe('u引爆m的标定，重击e')
    const states = log.flatMap((e) => e.conditionChanges ?? []).filter((c) => c.id === 'e')
    expect(states.map((c) => c.active)).toEqual([['designate'], []])
  })
  it('不能引爆自己的标定，没有利用者时标定保留', () => {
    const self = maker('m', { detonates: ['designate'], skills: [skill([...designate.effects, ...attack.effects])] })
    expect(blasts(round([self], [foe('e', 0)]))).toEqual([])
    expect(blasts(round([maker('m'), user('u', { detonates: undefined })], [foe('e', 0)]))).toEqual([])
  })
  it('每人每回合最多引爆一次，两人的标定逐个消耗', () => {
    const double = user('u', { skills: [skill([...attack.effects, ...attack.effects])] })
    const one = round([maker('m'), maker('n', { slot: 2 }), double], [foe('e', 0)])
    expect(blasts(one)).toHaveLength(1)
    const two = round([maker('m'), maker('n', { slot: 2 }), user('u'), user('v', { slot: 3 })], [foe('e', 0)])
    expect(new Set(blasts(two).map((e) => e.detonate!.maker))).toEqual(new Set(['m', 'n']))
    expect(blasts(two)).toHaveLength(2)
  })
  it('单体攻击越过前排找带标定的敌人，首领优先', () => {
    const rear = maker('m', { skills: [skill([{ type: 'designate', target: 'rear' }])] })
    const picked = blasts(round([rear, user('u')], [foe('front', 0), foe('back', 3)]))
    expect(picked.map((e) => e.targetId)).toEqual(['back'])
    const all = maker('m', { skills: [skill([{ type: 'designate', target: 'allEnemies' }])] })
    const boss = foe('boss', 0, { bossMechanic: { type: 'regen' } as BattleUnit['bossMechanic'] })
    const first = blasts(round([all, user('u')], [boss, foe('weak', 1, { hp: 5e5 })]))
    expect(first.map((e) => e.targetId)).toEqual(['boss'])
  })
  it('目标已被这一击打倒时不引爆', () => {
    expect(blasts(round([maker('m'), user('u')], [foe('e', 0, { hp: 1 }), foe('f', 5)]))).toEqual([])
  })
  it('竞技不启用', () => {
    const heroes = ['zhangliang', 'hanxin'].map((id, slot) => makeHero(id, {}, slot))
    expect(buildAllyUnits(heroes, arenaContext(1)).every((u) => !u.detonates && !u.makes)).toBe(true)
    expect(buildAllyUnits(heroes, ctx)[1].detonates).toEqual(['designate'])
  })
  it('真实名册在真实关卡里打得出来', () => {
    const allies = ['zhangfei', 'zhenghe', 'xuxiake', 'suqin'].map((id, slot) => makeHero(id, { level: 24 }, slot))
    const stage = getStage(31)
    const { log } = runBattle({ allies, ...stageEncounter(stage), enemyScale: stage.enemyScale, ctx })
    expect(blasts(log).length).toBeGreaterThan(1)
  })
})

describe('灼毒的制造与引爆', () => {
  it('把剩余的持续伤害放大后一次结清，敌人不再掉血', () => {
    const allies = duo('dot')
    const log = round(allies, [foe('e', 0)])
    const [blast] = blasts(log)
    // 每回合的伤害 × 3 回合 × 倍率
    const tick = allies[0].stats.atk * 0.2
    expect(blast.amount / (tick * 3 * ARCHETYPES.dot.ratio)).toBeCloseTo(1, 1)
    expect(log.find((e) => e.detonate && e.kind === 'tactic')?.text).toBe('u引爆m留下的灼毒，一次结清e')
    expect(log.some((e) => e.kind === 'dot' && e.amount > 0)).toBe(false)
  })
  it('波及同列和邻列，隔一列的敌人不受影响', () => {
    const log = round(duo('dot'), [foe('e', 0), foe('back', 3), foe('near', 1), foe('far', 2)])
    const main = blasts(log).find((e) => !e.detonate!.splash)!
    const splash = blasts(log).filter((e) => e.detonate!.splash)
    expect(splash.map((e) => e.targetId).sort()).toEqual(['back', 'near'])
    for (const e of splash) expect(e.amount / main.amount).toBeCloseTo(ARCHETYPE.DOT_SPLASH, 1)
  })
  it('墨印也算灼毒，已经结清的不会再引爆', () => {
    const [ink, taker] = duo('dot')
    ink.trait = getHero('bisheng').trait
    const second = user('v', { slot: 2, detonates: ['dot'] })
    expect(blasts(round([ink, taker, second], [foe('e', 0)]))).toHaveLength(1)
  })
})

describe('震慑的制造与引爆', () => {
  it('震慑留下破绽，利用者消耗破绽追加重击，震慑本身还在', () => {
    const log = round(duo('stun'), [foe('e', 0)])
    expect(blasts(log)[0]).toMatchObject({ targetId: 'e', detonate: { archetype: 'stun', maker: 'm' } })
    expect(log.find((e) => e.detonate && e.kind === 'tactic')?.text).toBe('u引爆m留下的破绽，重击e')
    expect(log.flatMap((e) => e.conditionChanges ?? []).map((c) => c.active)).toContainEqual(['stun'])
  })
  it('首领跳过一次行动后稳住两回合，期间照样留下破绽', () => {
    const boss = () =>
      foe('boss', 0, { bossMechanic: { type: 'enrage', threshold: 0, atkBonus: 0 }, skills: [attack] })
    const [control] = duo('stun')
    const { log } = simulateBattle([control], [boss()], ctx, ctx.seed)
    const acted = (n: number) => log.some((e) => e.round === n && e.actorId === 'boss' && e.kind === 'damage')
    expect([1, 2, 3, 4].map(acted)).toEqual([false, true, true, false])
    expect(log.filter((e) => e.round <= 3 && e.condition === 'opening').map((e) => e.text)).toEqual([
      'boss 稳住了身形，但露出破绽',
      'boss 稳住了身形，但露出破绽',
    ])
    // 普通敌人没有这条规则，一直动不了
    const { log: minion } = simulateBattle([duo('stun')[0]], [foe('e', 0, { skills: [attack] })], ctx, ctx.seed)
    expect(minion.some((e) => e.actorId === 'e' && e.kind === 'damage')).toBe(false)
  })
})

describe('护盾的制造与引爆', () => {
  it('用掉队友给的全部护盾，追加一次重击', () => {
    const log = round(duo('shield'), [foe('e', 0)])
    expect(blasts(log)[0]).toMatchObject({ targetId: 'e', detonate: { archetype: 'shield', maker: 'm' } })
    const tell = log.find((e) => e.detonate && e.kind === 'tactic')!
    expect(tell.text).toBe('u引爆m给的护盾，重击e')
    expect(tell.detonate!.shieldLeft).toBe(0)
  })
  it('自己给自己加的盾不能引爆', () => {
    const self = user('u', {
      detonates: ['shield'],
      skills: [skill([{ type: 'shield', target: 'self', ratio: 0.3 }, ...attack.effects])],
    })
    expect(blasts(round([self], [foe('e', 0)]))).toEqual([])
  })
  it('单体护盾先给利用者，有人生命不到一半时先救人', () => {
    const shielded = (hp: number) => {
      const hurt = makeBattleUnit({ id: 'hurt', slot: 2, skills: [], hp, maxHp: 1000 })
      const log = round([...duo('shield', { hp: 1000, maxHp: 1000 }), hurt], [foe('e', 0)])
      return log.find((e) => e.kind === 'shield')?.targetId
    }
    expect(shielded(600)).toBe('u')
    expect(shielded(300)).toBe('hurt')
  })
})

describe('流派连携', () => {
  const chained = (allies: BattleUnit[]) => round(allies, [foe('e', 0)]).filter((e) => e.chain)
  const third = (extra: Partial<BattleUnit>) => {
    const unit = makeBattleUnit({ id: 'x', slot: 2, skills: [], ...extra })
    unit.stats.atk = 500
    return unit
  }
  it.each(ARCHETYPE_LIST.map((a) => a.id))('%s 满三人时，引爆后由攻击最高的同流派队友跟上一击', (id) => {
    const log = chained([...duo(id), third({ makes: [id] })])
    expect(log.map((e) => [e.kind, e.actorId, e.targetId])).toEqual([
      ['followup', 'x', 'e'],
      ['damage', 'x', 'e'],
    ])
    expect(log[0].text).toBe(ARCHETYPES[id].name + '连携，x跟上一击')
    // 引爆的演出不算连携那一击
    expect(log.some((e) => e.detonate)).toBe(false)
  })
  it('只有两人，或第三人是别的流派时没有连携', () => {
    expect(chained(duo('designate'))).toEqual([])
    expect(chained([...duo('designate'), third({ makes: ['dot'] })])).toEqual([])
    expect(chained([...duo('designate'), third({ makes: ['designate'], alive: false, hp: 0 })])).toEqual([])
  })
  it('全队每回合最多一次', () => {
    const allies = [...duo('designate'), maker('n', { slot: 3, makes: ['designate'] }), user('v', { slot: 4 })]
    const log = round(allies, [foe('e', 0)])
    expect(blasts(log)).toHaveLength(2)
    expect(log.filter((e) => e.chain && e.kind === 'followup')).toHaveLength(1)
  })
})

describe('流派名单', () => {
  const role = (id: string) => heroArchetypes(getHero(id))
  it('每个流派的利用者不少于七人，同一人不在一个流派里又制造又利用', () => {
    const makers = (id: ArchetypeId) => HEROES.filter((h) => role(h.id).makes.includes(id)).length
    expect(ARCHETYPE_LIST.map((a) => [a.id, makers(a.id), a.users.length])).toEqual([
      ['designate', 10, 8],
      ['dot', 7, 8],
      ['stun', 7, 7],
      ['shield', 13, 8],
    ])
    for (const a of ARCHETYPE_LIST) for (const id of a.users) expect(role(id).makes, id).not.toContain(a.id)
  })
  it('流派里的搭档一人制造、一人利用', () => {
    for (const { rule, members } of PARTNERS) {
      if (rule === 'support') continue
      expect(members.some((id) => role(id).uses.includes(rule)), members.join()).toBe(true)
      expect(members.some((id) => role(id).makes.includes(rule)), members.join()).toBe(true)
    }
  })
  it('队伍进度写明差哪种人', () => {
    const need = (...ids: string[]) => teamArchetypes(ids.map(getHero))[0]
    expect(need('nangdengel')).toMatchObject({ formed: false, need: undefined })
    expect(need('zhangfei', 'suqin').chained).toBe(false)
    expect(need('zhangfei', 'suqin', 'zhangliang').chained).toBe(true)
    expect(need('zhangliang')).toMatchObject({ formed: false, need: 'user' })
    expect(need('zhangfei', 'nangdengel')).toMatchObject({ formed: false, need: 'maker' })
    expect(need('zhangfei', 'suqin')).toMatchObject({ formed: true, makers: ['suqin'], users: ['zhangfei'] })
  })
  it('制造者的普攻说明写的是补强后的倍率', () => {
    const normal = getHero('xuxiake').skills[0]
    expect(normal.desc).toContain(`${Math.round(normal.ratio * 100)}%`)
    expect(getHero('xuxiake').arenaSkills![0].ratio).toBeCloseTo(normal.ratio / ARCHETYPE.MAKER_DAMAGE)
  })
})

describe('引爆的演出与战报', () => {
  // 第二章首领没有护盾，重击全部落在血量上
  const stage = getStage(62)
  const allies = ['zhangfei', 'zhenghe', 'xuxiake', 'suqin'].map((id, slot) => makeHero(id, { level: 48 }, slot))
  const battle = runBattle({ allies, ...stageEncounter(stage), enemyScale: stage.enemyScale, ctx })
  const tl = buildTimeline(battle.log, battle.roster, battle.win)
  const plan = directGate(tl)
  it('每次引爆只有一段演出，署名取自战报，重击留到宣告之后', () => {
    const announced = battle.log.filter((e) => e.detonate && e.kind === 'tactic')
    expect(plan.blasts).toHaveLength(announced.length)
    expect(plan.blasts.filter((c) => c.hit !== undefined).length).toBeGreaterThan(2)
    for (const [i, cue] of plan.blasts.entries()) {
      expect(cue.maker.id).toBe(announced[i].detonate!.maker)
      expect(cue.caption).toMatch(/^标定引爆 · .+ × .+$/)
      expect(blastAt(plan.blasts, cue.at)).toBe(cue)
      expect(blastAt(plan.blasts, cue.end)).not.toBe(cue)
      if (cue.hit === undefined) continue
      expect(cue.hit).toBeGreaterThan(cue.at)
      expect(plan.contacts.get(cue.hit)?.blast).toBe('designate')
      expect(collectEffects(tl, cue.hit).some((fx) => fx.kind === 'float-blast')).toBe(true)
      // 高倍速只留重音，引爆仍然听得见
      expect(soundCues(plan, cue.hit, cue.hit + 1, 8, true).some((s) => s.heavy)).toBe(true)
    }
  })
  it('结算写明次数和总伤害', () => {
    const hits = blasts(battle.log)
    const total = hits.reduce((sum, e) => sum + e.amount, 0)
    const chains = battle.log.filter((e) => e.chain && e.kind === 'followup').length
    expect(chains).toBeGreaterThan(0)
    expect(battle.tacticalHighlight).toBe(
      `引爆 ${hits.length} 次，共打出 ${formatNumber(total)} 点伤害，连携 ${chains} 次`,
    )
  })
  it('打在护盾上也会炸开，并计入结算', () => {
    const guarded = runBattle({
      allies: ['zhangfei', 'zhenghe', 'xuxiake', 'suqin'].map((id, slot) => makeHero(id, { level: 30 }, slot)),
      ...stageEncounter(getStage(31)),
      enemyScale: getStage(31).enemyScale,
      ctx,
    })
    const line = buildTimeline(guarded.log, guarded.roster, guarded.win)
    const absorbed = line.events.find((ev) => ev.entry.detonate && ev.entry.absorbed)!
    const staged = directGate(line)
    expect(staged.blasts.some((cue) => cue.hit === absorbed.at)).toBe(true)
    expect(staged.contacts.get(absorbed.at)).toMatchObject({ blast: 'designate', combo: 1 })
    expect(collectEffects(line, absorbed.at).some((fx) => fx.kind === 'float-blast-absorb')).toBe(true)
    expect(guarded.tacticalHighlight).toContain(`引爆 ${blasts(guarded.log).length} 次`)
  })
})

describe('流派提示', () => {
  const save = (team: string[], owned: string[] = []) => {
    const s = createNewSave(0)
    for (const id of [...team, ...owned]) s.heroes[id] = createHeroState(id, 0)
    s.team.slots = [...team, ...Array<null>(6 - team.length).fill(null)]
    return s
  }
  const hint = (s: ReturnType<typeof save>) =>
    archetypeHint(s, teamArchetypes(s.team.slots.flatMap((id) => (id ? [getHero(id)] : []))))
  it('写明已成型、还差哪种人、手上谁能补', () => {
    expect(hint(save(['suqin', 'zhangfei']))).toEqual({ title: '已成标定流', detail: '苏秦制造，张飞引爆' })
    expect(hint(save(['suqin'], ['zhangfei', 'libai']))).toEqual({
      title: '标定流还差一名利用者',
      detail: '可以换上张飞',
    })
    expect(hint(save(['zhangfei'], ['suqin'])).detail).toBe('可以换上苏秦')
    // 手上没有合适的人，改为提示招募
    expect(hint(save(['zhangfei'])).detail).toMatch(/^可以招募/)
    expect(hint(save(['nangdengel'])).title).toBe('还没有流派')
    expect(hint(save(['suqin', 'zhangfei', 'zhangliang'])).title).toBe('已成标定流，可连携')
    expect(hint(save(['suqin', 'zhangfei', 'lishizhen', 'cailun'])).title).toBe('已成标定、灼毒流')
  })
  it('名单与引擎的分工一致，已上阵的排在前面', () => {
    const list = archetypeMembers(save(['zhangfei'], ['hanxin']), 'designate', 'user')
    expect(list.slice(0, 2).map((m) => [m.id, m.state])).toEqual([['zhangfei', 'team'], ['hanxin', 'owned']])
    expect(list.map((m) => m.id).sort()).toEqual([...ARCHETYPES.designate.users].sort())
    expect(archetypeTags('zhangfei')).toEqual(['标定利用'])
    expect(archetypeTags('suqin')).toEqual(['标定制造'])
    expect(archetypeTags('hanxin')).toEqual(['护盾制造', '标定利用'])
    expect(archetypeTags('zhugeliang')).toEqual(['灼毒利用', '震慑利用'])
    expect(archetypeTags('nangdengel')).toEqual([])
  })
})
