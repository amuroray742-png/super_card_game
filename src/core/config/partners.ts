import type { BondDef } from '../model/types.ts'
import { ROSTER } from './heroes/roster.ts'

const RULES = {
  break: ['破阵', '一人破盾，搭档压制原目标的下一次直接攻击。'],
  encircle: ['合围', '两人从不同列直击同一目标，封住它的下一次援护。'],
  sight: ['校射', '一人标定目标，搭档下一次单体攻击循标越阵。'],
  print: ['拓印', '搭档击中带有本人持续伤害的敌人时，复制一跳给邻列敌人。'],
  triage: ['接诊', '一人有效治疗后，搭档为另一名伤员补血。'],
  defend: ['交防', '一人被敌方直伤打碎护盾时，搭档立即给他补盾。'],
  ride: ['接骑', '一人击败前排，搭档追击该列刚暴露的后排。'],
  interrupt: ['截势', '一人打断预告，搭档给原受威胁者中生命比例最低者加盾。'],
  divert: ['分流', '两人同列承受一次贯列攻击后，为血量比例较低者恢复生命。'],
  command: ['传令', '一人放出终结技，搭档下次主动战技可忽略剩余冷却。'],
  exploit: ['乘隙', '搭档直接命中本人主动削防的目标时，追加一次轻击。'],
  aid: ['相济', '一人支援半血以下队友，搭档清除该队友最早的持续伤害。'],
} as const
export type PartnerRule = keyof typeof RULES
type Pair = [string, string, '史实关系'?]
const PAIRS: Record<PartnerRule, Pair[]> = {
  break: [
    ['xiangyu', 'fankuai', '史实关系'],
    ['yuefei', 'yuchigong'],
    ['fuhao', 'yuanchonghuan'],
  ],
  encircle: [
    ['hanxin', 'zhangliang', '史实关系'],
    ['hannibal', 'sunbin'],
    ['lijing', 'banchao'],
  ],
  sight: [
    ['zuchongzhi', 'zhangheng'],
    ['galileo', 'huangzhong'],
    ['shenkuo', 'liguang'],
  ],
  print: [
    ['bisheng', 'cailun'],
    ['luban', 'davinci'],
    ['tesla', 'zhouyu'],
  ],
  triage: [
    ['nangdengel', 'jeannedarc'],
    ['huatuo', 'lishizhen'],
    ['bianque', 'taoyuanming'],
  ],
  defend: [
    ['napoleon', 'qijiguang'],
    ['sunwu', 'mengtian'],
    ['caocao', 'guoziyi'],
  ],
  ride: [
    ['weiqing', 'huoqingbing', '史实关系'],
    ['alexander', 'chengjisihan'],
    ['zhaoyun', 'mayuan'],
  ],
  interrupt: [
    ['zhugeliang', 'turing'],
    ['sugeliadi', 'aristotle'],
    ['hanfei', 'direnjie'],
  ],
  divert: [
    ['libing', 'archimedes'],
    ['newton', 'curie'],
    ['zhenghe', 'xuxiake'],
  ],
  command: [
    ['caesar', 'octave', '史实关系'],
    ['shangyang', 'likui'],
    ['elizabeth', 'zhangqian'],
  ],
  exploit: [
    ['libai', 'caiwenji'],
    ['zhangfei', 'suqin'],
    ['tiandan', 'wentianxiang'],
  ],
  aid: [
    ['fanli', 'xianfuren'],
    ['xuanzang', 'banzhao'],
    ['wangzhaojun', 'xuanwenjun'],
  ],
}
export interface PartnerDef extends BondDef {
  rule: PartnerRule
  members: [string, string]
  origin: string
}
const names = new Map(ROSTER.map((hero) => [hero.id, hero.name]))
export const PARTNERS: PartnerDef[] = (Object.keys(RULES) as PartnerRule[]).flatMap((rule) =>
  PAIRS[rule].map(
    ([a, b, origin = '战术主题']): PartnerDef => ({
      id: a + '_' + b,
      name: RULES[rule][0],
      rule,
      members: [a, b],
      origin,
      condition: { type: 'pair', count: 2, members: [a, b] },
      desc: `${names.get(a)} × ${names.get(b)} · ${origin}`,
      effects: [{ desc: RULES[rule][1], mods: [] }],
    }),
  ),
)
export const PARTNER_BY_HERO = new Map(
  PARTNERS.flatMap((pair) => pair.members.map((id) => [id, pair] as const)),
)
