import { describe, expect, it } from 'vitest'
import { ARCHETYPES } from '../../src/core/config/archetypes.ts'
import { ARCHETYPE } from '../../src/core/config/economy.ts'
import { HEROES, getHero } from '../../src/core/config/heroes/index.ts'
import { PARTNERS } from '../../src/core/config/partners.ts'
import { getStage, stageEncounter } from '../../src/core/config/stages.ts'
import { arenaContext } from '../../src/core/systems/arena.ts'
import { heroArchetypes, teamArchetypes } from '../../src/core/systems/archetype.ts'
import { createHeroState } from '../../src/core/systems/growth.ts'
import { createNewSave } from '../../src/core/save/schema.ts'
import { buildAllyUnits, runBattle, simulateBattle } from '../../src/core/systems/battle.ts'
import type { BattleUnit, SkillDef, SkillEffect } from '../../src/core/model/types.ts'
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
const maker = (id: string, extra: Partial<BattleUnit> = {}) => {
  const unit = makeBattleUnit({ id, skills: [designate], ...extra })
  unit.stats.spd = 300
  return unit
}
const user = (id: string, extra: Partial<BattleUnit> = {}) =>
  makeBattleUnit({ id, slot: 1, skills: [attack], detonates: ['designate'], ...extra })
const foe = (id: string, slot: number, extra: Partial<BattleUnit> = {}) =>
  makeBattleUnit({ id, slot, side: 'enemy', skills: [], hp: 1e6, maxHp: 1e6, ...extra })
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
    expect(buildAllyUnits(heroes, arenaContext(1)).every((u) => !u.detonates)).toBe(true)
    expect(buildAllyUnits(heroes, ctx)[1].detonates).toEqual(['designate'])
  })
  it('真实名册在真实关卡里打得出来', () => {
    const allies = ['zhangfei', 'zhenghe', 'xuxiake', 'suqin'].map((id, slot) => makeHero(id, { level: 24 }, slot))
    const stage = getStage(31)
    const { log } = runBattle({ allies, ...stageEncounter(stage), enemyScale: stage.enemyScale, ctx })
    expect(blasts(log).length).toBeGreaterThan(1)
  })
})

describe('标定的名单', () => {
  const role = (id: string) => heroArchetypes(getHero(id))
  it('十名制造者、八名利用者，互不重叠', () => {
    const makers = HEROES.filter((h) => role(h.id).makes.length).map((h) => h.id).sort()
    expect(makers).toEqual([
      'banchao', 'galileo', 'shangyang', 'shenkuo', 'sunbin', 'suqin', 'turing', 'xuxiake', 'zhangheng', 'zhangliang',
    ])
    expect(ARCHETYPES.designate.users).toHaveLength(8)
    for (const id of ARCHETYPES.designate.users) {
      expect(role(id)).toEqual({ makes: [], uses: ['designate'] })
      const partner = PARTNERS.find((p) => p.members.includes(id))!.members.find((m) => m !== id)!
      expect(role(partner).makes).toEqual(['designate'])
    }
  })
  it('队伍进度写明差哪种人', () => {
    const need = (...ids: string[]) => teamArchetypes(ids.map(getHero))[0]
    expect(need('libai')).toMatchObject({ formed: false, need: undefined })
    expect(need('zhangliang')).toMatchObject({ formed: false, need: 'user' })
    expect(need('zhangfei', 'libai')).toMatchObject({ formed: false, need: 'maker' })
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
      expect(plan.contacts.get(cue.hit)?.blast).toBe(true)
      expect(collectEffects(tl, cue.hit).some((fx) => fx.kind === 'float-blast')).toBe(true)
      // 高倍速只留重音，引爆仍然听得见
      expect(soundCues(plan, cue.hit, cue.hit + 1, 8, true).some((s) => s.heavy)).toBe(true)
    }
  })
  it('结算写明次数和总伤害', () => {
    const hits = blasts(battle.log)
    const total = hits.reduce((sum, e) => sum + e.amount, 0)
    expect(battle.tacticalHighlight).toBe(`引爆 ${hits.length} 次，共打出 ${formatNumber(total)} 点伤害`)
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
    expect(staged.contacts.get(absorbed.at)).toMatchObject({ blast: true, combo: 1 })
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
    expect(hint(save(['libai'])).title).toBe('还没有流派')
  })
  it('名单与引擎的分工一致，已上阵的排在前面', () => {
    const list = archetypeMembers(save(['zhangfei'], ['hanxin']), 'designate', 'user')
    expect(list.slice(0, 2).map((m) => [m.id, m.state])).toEqual([['zhangfei', 'team'], ['hanxin', 'owned']])
    expect(list.map((m) => m.id).sort()).toEqual([...ARCHETYPES.designate.users].sort())
    expect(archetypeTags('zhangfei')).toEqual(['标定利用'])
    expect(archetypeTags('suqin')).toEqual(['标定制造'])
    expect(archetypeTags('libai')).toEqual([])
  })
})
