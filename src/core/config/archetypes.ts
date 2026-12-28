import type { ArchetypeId, SkillEffect } from '../model/types.ts'
import { ARCHETYPE } from './economy.ts'

export interface ArchetypeDef {
  id: ArchetypeId
  name: string
  /** 制造者一句话 */
  make: string
  /** 利用者一句话 */
  use: string
  /** 战报里接在制造者名字后面的说法，例如“引爆苏秦的标定” */
  left: string
  /** 引爆倍率。标定、震慑、护盾是重击的攻击倍率，灼毒是剩余持续伤害的放大倍数 */
  ratio: number
  /** 战技带这种效果的就是制造者，不另列名单 */
  madeBy: (effect: SkillEffect) => boolean
  /** 利用者。不得与制造者重叠，由 validate-config 检查 */
  users: readonly string[]
}

const percent = (n: number) => Math.round(n * 100) + '%'

/** 流派。规则与名单见 artifacts/archetype-design.md。 */
export const ARCHETYPES: Record<ArchetypeId, ArchetypeDef> = {
  designate: {
    id: 'designate',
    name: '标定',
    make: '用战技和终结技标定敌人，供队友引爆。',
    use: `命中队友标定的敌人时引爆标定，追加一次 ${percent(ARCHETYPE.DESIGNATE_RATIO)} 攻击的重击，每回合一次。单体攻击优先找已标定的敌人。`,
    left: '的标定',
    ratio: ARCHETYPE.DESIGNATE_RATIO,
    madeBy: (effect) => effect.type === 'designate',
    users: ['hanxin', 'hannibal', 'zuchongzhi', 'liguang', 'huangzhong', 'lijing', 'zhangfei', 'zhenghe'],
  },
  dot: {
    id: 'dot',
    name: '灼毒',
    make: '用战技和终结技让敌人中毒或灼烧，供队友引爆。',
    use: `命中队友下毒或灼烧的敌人时引爆，把剩余的持续伤害放大到 ${ARCHETYPE.DOT_RATIO} 倍一次结清，同列和邻列的敌人受到其中 ${percent(ARCHETYPE.DOT_SPLASH)}，每回合一次。单体攻击优先找这样的敌人。`,
    left: '留下的灼毒',
    ratio: ARCHETYPE.DOT_RATIO,
    madeBy: (effect) => effect.type === 'dot',
    users: ['davinci', 'tesla', 'newton', 'alexander', 'cailun', 'wentianxiang', 'zhugeliang', 'archimedes'],
  },
  stun: {
    id: 'stun',
    name: '震慑',
    make: `用战技和终结技震慑敌人，留下 ${ARCHETYPE.OPENING_TURNS} 回合破绽，供队友引爆。首领跳过一次行动后，${ARCHETYPE.STEADY_ROUNDS} 回合内不会再跳过，但照样留下破绽。`,
    use: `命中有破绽的敌人时引爆破绽，追加一次 ${percent(ARCHETYPE.STUN_RATIO)} 攻击的重击，每回合一次。单体攻击优先找有破绽的敌人。`,
    left: '留下的破绽',
    ratio: ARCHETYPE.STUN_RATIO,
    madeBy: (effect) => effect.type === 'control' && effect.kind === 'stun',
    users: ['xiangyu', 'fuhao', 'huoqingbing', 'zhugeliang', 'aristotle', 'direnjie', 'libai'],
  },
  shield: {
    id: 'shield',
    name: '护盾',
    make: '用战技和终结技给队友加盾，供队友引爆。单体护盾优先给护盾流的利用者，除非有人生命不到一半。',
    use: `带着队友给的护盾命中敌人时引爆护盾，用掉全部护盾，追加一次 ${percent(ARCHETYPE.SHIELD_RATIO)} 攻击的重击，每回合一次。`,
    left: '给的护盾',
    ratio: ARCHETYPE.SHIELD_RATIO,
    // 狄仁杰只护被越阵点名的人，盾来得太少，不算制造者
    madeBy: (effect) => effect.type === 'shield' && effect.target !== 'self' && effect.target !== 'sniped',
    users: ['sunwu', 'napoleon', 'caesar', 'archimedes', 'yuefei', 'caocao', 'mayuan', 'xianfuren'],
  },
}

/** 流派连携的规则文案，羁绊抽屉用 */
export const CHAIN_RULE = `同一流派上阵满 ${ARCHETYPE.CHAIN_SIZE} 人，且制造者和利用者都在，引爆后由另一名同流派队友跟上一击（${percent(ARCHETYPE.CHAIN_RATIO)} 攻击），全队每回合一次。`

export const ARCHETYPE_LIST: readonly ArchetypeDef[] = Object.values(ARCHETYPES)

export function archetypesUsedBy(heroId: string): ArchetypeId[] {
  return ARCHETYPE_LIST.filter((a) => a.users.includes(heroId)).map((a) => a.id)
}
