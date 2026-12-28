import type { ArchetypeId, BondDef } from '../model/types.ts'
import { ARCHETYPE_PARTNER as A } from './economy.ts'
import { ROSTER } from './heroes/roster.ts'

/** 搭档规则：每个流派一条，其余七对共用通用辅助这一条。 */
export type PartnerRule = ArchetypeId | 'support'

const percent = (n: number) => Math.round(n * 100) + '%'

export const PARTNER_RULES: Record<PartnerRule, string> = {
  designate: `一人引爆另一人的标定后，立刻再补一击（${percent(A.STRIKE)} 攻击）。`,
  dot: `一人引爆另一人留下的灼毒后，敌人防御降低 ${percent(A.CORRODE)}，持续 ${A.TURNS} 回合。`,
  stun: `一人引爆另一人留下的破绽后，两人各得 ${A.CHARGE} 格蓄力。`,
  shield: `一人引爆另一人给的护盾后，加盾的人立刻为他补盾（自身生命的 ${percent(A.SHIELD)}）。`,
  support: `一人用战技或终结技帮助队友后，搭档鼓舞攻击最高的队友，攻击提升 ${percent(A.HEARTEN)}，持续 ${A.TURNS} 回合。`,
}

/** 羁绊名与联动演出的纹样，和规则无关 */
const NAMES = {
  break: '破阵',
  encircle: '合围',
  sight: '校射',
  print: '拓印',
  triage: '接诊',
  defend: '交防',
  ride: '接骑',
  interrupt: '截势',
  divert: '分流',
  command: '传令',
  exploit: '乘隙',
  aid: '相济',
} as const
export type PartnerMotif = keyof typeof NAMES

/** 流派搭档必须一人制造、一人利用，由 validate-config 检查。 */
const PAIRS: [PartnerMotif, PartnerRule, string, string, '史实关系'?][] = [
  ['break', 'stun', 'xiangyu', 'fankuai', '史实关系'],
  ['break', 'shield', 'yuefei', 'yuchigong'],
  ['break', 'stun', 'fuhao', 'yuanchonghuan'],
  ['encircle', 'designate', 'hanxin', 'zhangliang', '史实关系'],
  ['encircle', 'designate', 'hannibal', 'sunbin'],
  ['encircle', 'designate', 'lijing', 'banchao'],
  ['sight', 'designate', 'zuchongzhi', 'zhangheng'],
  ['sight', 'designate', 'galileo', 'huangzhong'],
  ['sight', 'designate', 'shenkuo', 'liguang'],
  ['print', 'dot', 'bisheng', 'cailun'],
  ['print', 'dot', 'luban', 'davinci'],
  ['print', 'dot', 'tesla', 'zhouyu'],
  ['triage', 'support', 'nangdengel', 'jeannedarc'],
  ['triage', 'support', 'huatuo', 'lishizhen'],
  ['triage', 'support', 'bianque', 'taoyuanming'],
  ['defend', 'shield', 'napoleon', 'qijiguang'],
  ['defend', 'shield', 'sunwu', 'mengtian'],
  ['defend', 'shield', 'caocao', 'guoziyi'],
  ['ride', 'stun', 'weiqing', 'huoqingbing', '史实关系'],
  ['ride', 'dot', 'alexander', 'chengjisihan'],
  ['ride', 'shield', 'zhaoyun', 'mayuan'],
  ['interrupt', 'stun', 'zhugeliang', 'turing'],
  ['interrupt', 'stun', 'sugeliadi', 'aristotle'],
  ['interrupt', 'stun', 'hanfei', 'direnjie'],
  ['divert', 'shield', 'libing', 'archimedes'],
  ['divert', 'dot', 'newton', 'curie'],
  ['divert', 'designate', 'zhenghe', 'xuxiake'],
  ['command', 'shield', 'caesar', 'octave', '史实关系'],
  ['command', 'support', 'shangyang', 'likui'],
  ['command', 'support', 'elizabeth', 'zhangqian'],
  ['exploit', 'stun', 'libai', 'caiwenji'],
  ['exploit', 'designate', 'zhangfei', 'suqin'],
  ['exploit', 'dot', 'tiandan', 'wentianxiang'],
  ['aid', 'shield', 'fanli', 'xianfuren'],
  ['aid', 'support', 'xuanzang', 'banzhao'],
  ['aid', 'support', 'wangzhaojun', 'xuanwenjun'],
]

export interface PartnerDef extends BondDef {
  rule: PartnerRule
  motif: PartnerMotif
  members: [string, string]
  origin: string
}
const names = new Map(ROSTER.map((hero) => [hero.id, hero.name]))
export const PARTNERS: PartnerDef[] = PAIRS.map(
  ([motif, rule, a, b, origin = '战术主题']): PartnerDef => ({
    id: a + '_' + b,
    name: NAMES[motif],
    rule,
    motif,
    members: [a, b],
    origin,
    condition: { type: 'pair', count: 2, members: [a, b] },
    desc: `${names.get(a)} × ${names.get(b)} · ${origin}`,
    effects: [{ desc: PARTNER_RULES[rule], mods: [] }],
  }),
)
export const PARTNER_BY_HERO = new Map(
  PARTNERS.flatMap((pair) => pair.members.map((id) => [id, pair] as const)),
)
