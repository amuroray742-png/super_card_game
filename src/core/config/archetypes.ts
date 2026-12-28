import type { ArchetypeId, SkillEffect } from '../model/types.ts'
import { ARCHETYPE } from './economy.ts'

export interface ArchetypeDef {
  id: ArchetypeId
  name: string
  /** 制造者一句话 */
  make: string
  /** 利用者一句话 */
  use: string
  /** 引爆那一击的攻击倍率，随出手技能的等级提高 */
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
    ratio: ARCHETYPE.DESIGNATE_RATIO,
    madeBy: (effect) => effect.type === 'designate',
    users: ['hanxin', 'hannibal', 'zuchongzhi', 'liguang', 'huangzhong', 'lijing', 'zhangfei', 'zhenghe'],
  },
}

export const ARCHETYPE_LIST: readonly ArchetypeDef[] = Object.values(ARCHETYPES)

export function archetypesUsedBy(heroId: string): ArchetypeId[] {
  return ARCHETYPE_LIST.filter((a) => a.users.includes(heroId)).map((a) => a.id)
}
