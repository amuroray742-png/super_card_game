import type { SkillDef, SkillEffect, SkillTarget } from '../model/types.ts'
import { chargeHintOf } from '../utils/charge.ts'
import { ARCHETYPE, PVE_TACTICS as P } from './economy.ts'
import { ARCHETYPE_LIST } from './archetypes.ts'
import { PARTNERS } from './partners.ts'
import { normalDesc } from './skills.ts'

export const TARGET_NAMES: Record<SkillTarget, string> = {
  alternatingColumn: '同列轮换的一位友方',
  sniper: '优先预告越阵的敌方',
  sniped: '越阵点名的友方',
  frontUnshielded: '优先无盾的前排友方',
  lostShield: '最近失盾的友方',
  attacker: '上次直接攻击自己的敌人',
  repeatCaster: '优先重复蓄力的敌人',
  enemy: '正面单体敌人',
  allEnemies: '全体敌人',
  ally: '生命比例最低的友方',
  allAllies: '全体友方',
  self: '自身',
  column: '正面有敌列',
  middleColumn: '固定中列',
  rear: '敌方后排单体',
  weak: '残血敌人',
  shielded: '优先持盾敌人',
  charging: '优先蓄力敌人',
  exposed: '优先已标定或削防的敌人',
  allyColumn: '自身所在列友方',
  frontAllies: '前排友方',
  rearAllies: '后排友方',
  otherColumn: '异列血量最低友方',
  endangered: '同列血量最低友方',
  threatened: '预告范围内血量最低友方',
  poisoned: '优先中毒友方',
  controlled: '优先受控友方',
  openLane: '优先失去前排的后排敌人',
  flank: '邻列敌人',
  pressuredColumn: '预告危险列友方',
  woundedColumn: '最低血友方所在列',
}
type Target = SkillTarget
const hit = (target: Target = 'enemy', shieldBonus = target === 'shielded'): SkillEffect => ({
  type: 'damage',
  target,
  ratio: P.strike,
  shieldBonus,
})
const shield = (target: Target): SkillEffect => ({ type: 'shield', target, ratio: P.shield })
const heal = (target: Target): SkillEffect => ({ type: 'heal', target, ratio: P.heal })
const boost = (target: Target): SkillEffect => ({
  type: 'buff',
  stat: 'atk',
  value: P.buff,
  turns: P.buffTurns,
  target,
})
const weaken = (target: Target, stat: 'atk' | 'def' = 'def'): SkillEffect => ({
  type: 'debuff',
  stat,
  value: P.buff,
  turns: P.turns,
  target,
})
const mark = (target: Target): SkillEffect => ({ type: 'designate', target })
const stun = (target: Target): SkillEffect => ({ type: 'control', target, kind: 'stun', turns: 1 })
const dot = (target: Target, kind: 'burn' | 'poison' = 'poison', turns: number = P.turns): SkillEffect => ({
  type: 'dot',
  kind,
  ratio: P.dot,
  turns,
  target,
})
const special = (
  type: 'cover' | 'coverWounded' | 'volley' | 'extend' | 'renew' | 'cleanse',
  target: Target,
): SkillEffect => ({ type, target })

// 同一行定义首轮招牌和终结技的主题；优先目标失效时仍可使用基础动作。
const SIGNATURES: Record<string, [string, ...SkillEffect[]]> = {
  xiangyu: ['举鼎碎盾', hit('enemy', true)],
  fankuai: ['撞盾开路', hit('enemy', true), weaken('shielded')],
  yuefei: ['护军突击', shield('endangered'), hit()],
  yuchigong: ['夺槊迎锋', weaken('shielded', 'atk'), hit('shielded')],
  fuhao: ['前锋重击', hit(), weaken('enemy')],
  yuanchonghuan: ['定列炮击', hit('middleColumn', true), weaken('middleColumn')],
  hanxin: ['背水列阵', shield('allyColumn'), hit()],
  zhangliang: ['定策主攻', mark('enemy'), hit()],
  hannibal: ['侧翼合击', hit('flank')],
  sunbin: ['减灶诱敌', mark('flank'), weaken('flank')],
  lijing: ['夜袭后阵', hit('rear'), weaken('rear', 'atk')],
  banchao: ['探明后阵', mark('rear'), hit('rear')],
  zuchongzhi: ['密率校准', hit('exposed')],
  zhangheng: ['候风观象', mark('charging'), hit('charging')],
  galileo: ['远镜定标', mark('rear')],
  huangzhong: ['穿杨远射', hit('enemy')],
  shenkuo: ['辨甲定标', mark('shielded'), hit('shielded')],
  liguang: ['飞矢逐隙', hit('exposed')],
  bisheng: ['活字墨印', dot('enemy', 'poison', P.inkTurns)],
  cailun: ['纸上留痕', dot('enemy'), hit()],
  luban: ['机括伏发', hit('enemy'), dot('enemy')],
  davinci: ['飞翼投械', hit('rear'), dot('rear')],
  tesla: ['同列感应', dot('column', 'burn'), hit('column')],
  zhouyu: ['列阵引火', dot('column', 'burn')],
  nangdengel: ['提灯救急', heal('ally')],
  jeannedarc: ['圣旗救护', heal('ally'), shield('threatened')],
  huatuo: ['青囊排毒', special('cleanse', 'poisoned'), heal('ally')],
  lishizhen: ['留方敷药', special('renew', 'poisoned'), heal('poisoned')],
  bianque: ['望诊先护', shield('ally'), heal('ally')],
  taoyuanming: ['归园休养', special('renew', 'allyColumn'), heal('endangered')],
  napoleon: ['整军', boost('allAllies')],
  qijiguang: ['鸳鸯交盾', shield('alternatingColumn'), boost('allyColumn')],
  sunwu: ['知势设防', shield('threatened'), hit()],
  mengtian: ['筑垒前阵', shield('frontAllies')],
  caocao: ['主阵号令', boost('allyColumn'), shield('self')],
  guoziyi: ['护持伤兵', heal('lostShield'), shield('lostShield')],
  weiqing: ['正面压阵', weaken('enemy', 'atk'), hit()],
  huoqingbing: ['轻骑绝后', hit('openLane'), hit('rear')],
  alexander: ['楔阵破盾', hit('shielded'), shield('self')],
  chengjisihan: ['骑射火矢', hit('rear'), dot('rear', 'burn')],
  zhaoyun: ['回马护卫', special('coverWounded', 'self'), shield('endangered'), hit()],
  mayuan: ['逐空长驱', hit('openLane')],
  zhugeliang: ['八阵扰敌', weaken('allEnemies')],
  turing: ['停机推演', stun('repeatCaster'), mark('repeatCaster')],
  sugeliadi: ['诘问起势', stun('charging')],
  aristotle: ['观势设防', shield('threatened'), boost('threatened')],
  hanfei: ['执法禁令', stun('charging'), weaken('charging')],
  direnjie: ['识破奇袭', shield('sniped'), hit('sniper')],
  libing: ['分水布堰', shield('otherColumn'), shield('self')],
  archimedes: ['杠杆支撑', shield('frontAllies'), hit()],
  newton: ['引力牵制', weaken('charging', 'atk'), hit('charging')],
  curie: ['辐流溯源', dot('charging')],
  zhenghe: ['船队炮击', hit(), special('cover', 'self')],
  xuxiake: ['踏勘险路', mark('enemy'), hit()],
  caesar: ['前列推进', boost('frontAllies'), hit()],
  octave: ['轮替执盾', shield('frontUnshielded'), boost('frontAllies')],
  shangyang: ['主攻令', mark('enemy'), boost('allyColumn')],
  likui: ['调粮济阵', heal('woundedColumn')],
  elizabeth: ['后列齐射', boost('rearAllies'), special('volley', 'rearAllies')],
  zhangqian: ['通使异列', boost('otherColumn'), heal('otherColumn')],
  libai: ['逐影收锋', hit('weak')],
  caiwenji: ['悲歌摧阵', weaken('weak')],
  zhangfei: ['当阳震击', hit('column')],
  suqin: ['纵横破绽', weaken('enemy'), mark('enemy')],
  tiandan: ['火牛冲列', hit('column'), dot('column', 'burn')],
  wentianxiang: ['丹心反制', shield('self'), weaken('attacker')],
  fanli: ['散财济列', heal('woundedColumn'), shield('ally')],
  xianfuren: ['安民护众', shield('ally'), heal('endangered')],
  xuanzang: ['同列祛疾', heal('endangered'), special('cleanse', 'allyColumn')],
  banzhao: ['续书承志', special('extend', 'ally'), heal('ally')],
  wangzhaojun: ['抚弦安后', shield('rearAllies'), heal('ally')],
  xuanwenjun: ['授书护持', shield('controlled'), heal('controlled')],
}

function effectText(effect: SkillEffect): string {
  const target = TARGET_NAMES[effect.target]
  switch (effect.type) {
    case 'damage':
      return (
        `攻击${target}（${Math.round(effect.ratio * 100)}% 攻击）` +
        (effect.shieldBonus ? `，对盾额外造成 ${Math.round((P.shieldStrike - 1) * 100)}% 伤害` : '')
      )
    case 'heal':
      return `治疗${target}（施术者生命的 ${Math.round(effect.ratio * 100)}%）`
    case 'shield':
      return `为${target}加盾（施术者生命的 ${Math.round(effect.ratio * 100)}%）`
    case 'buff':
      return `${target}攻击提升 ${Math.round(effect.value * 100)}%，持续 ${effect.turns} 回合`
    case 'debuff':
      return `${target}${effect.stat === 'atk' ? '攻击' : '防御'}降低 ${Math.round(effect.value * 100)}%，持续 ${effect.turns} 回合`
    case 'dot':
      return `${target}受到${effect.kind === 'burn' ? '灼烧' : '持续伤害'}，每回合 ${Math.round(effect.ratio * 100)}% 攻击，持续 ${effect.turns} 回合`
    case 'control':
      return `震慑${target} ${effect.turns} 回合，可打断预告`
    case 'cleanse':
      return `解除${target}最早的一项持续伤害`
    case 'renew':
      return `${target}持续回血 ${P.turns} 回合`
    case 'extend':
      return `延长${target}最早的一项增益一回合`
    case 'designate':
      return `标定${target} ${P.turns} 回合`
    case 'coverWounded':
      return '在前排时，替同列半血以下队友挡一次单体攻击'
    case 'volley':
      return '指挥存活后排各向敌方后排齐射一次'
    case 'cover':
      return '在前排时，为同列后排挡下一次单体攻击'
  }
}

export function buildPveSkills(id: string, original: SkillDef[]): SkillDef[] {
  const definition = SIGNATURES[id]
  if (!definition) throw new Error('缺少队员 PvE 战技配置：' + id)
  const [name, ...signature] = definition
  const power = ARCHETYPE_LIST.some((a) => signature.some(a.madeBy)) ? ARCHETYPE.MAKER_DAMAGE : 1
  return original.map((base) => {
    if (base.kind === 'normal') {
      if (power === 1) return base
      const ratio = base.ratio * power
      return { ...base, ratio, desc: normalDesc(ratio) + chargeHintOf(base.kind) }
    }
    const ultimate = base.kind === 'ultimate'
    const effects = signature.map((effect): SkillEffect => {
      if (effect.type === 'damage') {
        const area = ['column', 'middleColumn', 'allEnemies'].includes(effect.target)
        const hits = signature.filter((e) => e.type === 'damage').length
        return {
          ...effect,
          ratio: ((ultimate ? P.finisher : P.strike) * (area ? P.columnRatio : 1) * power) / hits,
        }
      }
      if ('ratio' in effect) return { ...effect, ratio: effect.ratio * (ultimate ? P.supportUltimate : 1) }
      if ('value' in effect) return { ...effect, value: effect.value * (ultimate ? P.supportUltimate : 1) }
      return { ...effect }
    })
    if (ultimate && effects.every((e) => e.type === 'designate' || e.type === 'control')) {
      effects.push({ type: 'damage', target: effects[0].target, ratio: P.finisher * power })
    }
    // 保留原型的打断、全队救护与炮阵释放窗口。
    if (
      ultimate &&
      base.effects.some((e) => e.type === 'control') &&
      !effects.some((e) => e.type === 'control')
    )
      effects.push(stun('charging'))
    if (ultimate && base.target === 'allAllies' && base.effects.some((e) => e.type === 'heal'))
      effects.push(heal('allAllies'))
    if (
      ultimate &&
      base.target === 'allEnemies' &&
      base.effects.some((e) => e.type === 'damage') &&
      !effects.some((e) => e.type === 'damage')
    )
      effects.push({ type: 'damage', target: 'allEnemies', ratio: P.finisher * P.columnRatio * power })
    return {
      ...base,
      perEffectRatio: true,
      cooldown: ultimate ? base.cooldown : battleCooldownOf(id),
      name: ultimate ? base.name : name,
      ratio: 1,
      effects,
      target: effects[0].target,
      desc: effects.map(effectText).join('；') + '。' + chargeHintOf(base.kind),
    }
  })
}

/**
 * **传令搭档的英灵 id 集合**（从 `partners.ts` 的 `command` 配对表推导）。
 *
 * ⚠ 名单**只能从配置来**（铁律 #3：禁止硬编码角色 id）——
 *   往 `partners.ts` 加一对传令搭档，这里自动跟上。
 */
const COMMAND_PARTNER_IDS: ReadonlySet<string> = new Set(
  PARTNERS.filter((pair) => pair.rule === 'command').flatMap((pair) => [...pair.members]),
)

/**
 * **战技冷却**：传令搭档用更长的冷却（`P.commandCooldown`），其余走通用值。
 *
 * ⚠ 原因见 `economy.ts` 的 `commandCooldown` 注释：通用冷却 3 会让
 *   「传令：搭档下次主动战技可忽略剩余冷却」永远没有冷却可忽略。
 */
function battleCooldownOf(id: string): number {
  return COMMAND_PARTNER_IDS.has(id) ? P.commandCooldown : P.cooldown
}
