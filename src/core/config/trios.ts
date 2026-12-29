import type { SkillEffect, SkillTarget, TrioId } from '../model/types.ts'
import { TRIO } from './economy.ts'

export interface TrioDef {
  id: TrioId
  name: string
  /** 出手顺序，附加效果算在第一人头上 */
  members: readonly [string, string, string]
  /** 三人攻击谁 */
  target: SkillTarget
  /** 每一击的攻击倍率 */
  ratio: number
  /** 三人打完之后的附加效果 */
  effect?: SkillEffect
  desc: string
}

const percent = (n: number) => Math.round(n * 100) + '%'
const { TURNS, STRIKE } = TRIO

function trio(
  id: TrioId,
  name: string,
  members: TrioDef['members'],
  target: SkillTarget,
  strike: string,
  effect?: SkillEffect,
  then?: string,
): TrioDef {
  const ratio = STRIKE[id]
  return {
    id, name, members, target, ratio, effect,
    desc: `${strike}，每击 ${percent(ratio)} 攻击${then ? '，随后' + then : ''}。`,
  }
}

/** 群英合击。每人最多属于一组，规则见 artifacts/archetype-design.md。 */
export const TRIOS: Record<TrioId, TrioDef> = {
  hongmen: trio(
    'hongmen', '鸿门宴', ['fankuai', 'zhangliang', 'xiangyu'], 'enemy', '三人轮流重击同一名敌人',
    { type: 'control', kind: 'stun', turns: 1, target: 'enemy' },
    '震慑正面的敌人',
  ),
  chibi: trio(
    'chibi', '赤壁', ['zhouyu', 'zhugeliang', 'caocao'], 'allEnemies', '三人合攻全体敌人',
    { type: 'dot', kind: 'burn', ratio: TRIO.BURN, turns: TURNS, target: 'allEnemies' },
    `灼烧全体敌人 ${TURNS} 回合`,
  ),
  mobei: trio(
    'mobei', '漠北之战', ['weiqing', 'liguang', 'huoqingbing'], 'rear', '三人直取敌方后排',
    { type: 'debuff', stat: 'def', value: TRIO.CORRODE, turns: TURNS, target: 'allEnemies' },
    `全体敌人防御降低 ${percent(TRIO.CORRODE)}，持续 ${TURNS} 回合`,
  ),
  shuhan: trio(
    'shuhan', '蜀汉名将', ['zhaoyun', 'zhangfei', 'huangzhong'], 'enemy', '三人连续重击同一名敌人，伤害是各组合击里最高的',
  ),
  xila: trio(
    'xila', '希腊师承', ['sugeliadi', 'aristotle', 'alexander'], 'enemy', '三人轮流攻击同一名敌人',
    { type: 'buff', stat: 'atk', value: TRIO.HEARTEN, turns: TURNS, target: 'allAllies' },
    `全队攻击提升 ${percent(TRIO.HEARTEN)}，持续 ${TURNS} 回合`,
  ),
  tianwen: trio(
    'tianwen', '天文历算', ['zhangheng', 'shenkuo', 'zuchongzhi'], 'enemy', '三人轮流攻击同一名敌人',
    { type: 'debuff', stat: 'atk', value: TRIO.WEAKEN, turns: TURNS, target: 'enemy' },
    `正面的敌人攻击降低 ${percent(TRIO.WEAKEN)}，持续 ${TURNS} 回合`,
  ),
}

export const TRIO_LIST: readonly TrioDef[] = Object.values(TRIOS)
export const TRIO_BY_HERO = new Map(TRIO_LIST.flatMap((t) => t.members.map((id) => [id, t] as const)))

export const TRIO_RULE = `指定的三人同时上阵且存活时，从第 ${TRIO.ROUND} 回合起，在回合开始时放一次合击，每场一次。两组都齐时分两回合放。`
