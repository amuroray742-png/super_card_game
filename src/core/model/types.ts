/**
 * 全局类型契约 —— 本文件是所有模块的唯一接口来源。
 * 新增系统只在此扩展类型，业务代码不得自行发明结构。
 */

import type { ItemId } from '../config/items.ts'
import type { DungeonKind } from '../config/dungeons.ts'

// ─────────────────────────── 基础标签 ───────────────────────────

/** 五行相性。相克环：金 → 木 → 土 → 水 → 火 → 金 */
export type Element = '金' | '木' | '水' | '火' | '土'

/** 五维定位 */
export type Role = '猛将' | '统帅' | '谋士' | '医者' | '器者'

export type Rarity = 'SSR' | 'SR' | 'R' | 'N'

export const RARITY_ORDER: readonly Rarity[] = ['N', 'R', 'SR', 'SSR'] as const

export const ELEMENTS: readonly Element[] = ['金', '木', '水', '火', '土'] as const
export const ROLES: readonly Role[] = ['猛将', '统帅', '谋士', '医者', '器者'] as const

/** 阵位类型：前排承伤 / 后排输出 */
export type SlotKind = 'front' | 'back'

// ─────────────────────────── 属性 ───────────────────────────

/** 基础六维 */
export interface Stats {
  atk: number
  def: number
  hp: number
  spd: number
  crit: number
  cdmg: number
}

/** 衍生三性（由基础值换算，不占养成位） */
export interface DerivedStats {
  dodge: number
  hit: number
  res: number
}

export interface FinalStats extends Stats, DerivedStats {}

/**
 * 属性修正。zone 决定归属哪个独立乘区（§5.3 独立乘区原则）。
 * 不同 zone 的加成相乘而非相加，避免数值膨胀失控。
 */
export type MultiplierZone = 'relic' | 'skill' | 'bond' | 'realm' | 'progress'

export type StatKey = keyof Stats

export interface StatMod {
  stat: StatKey
  /** 'pct' 百分比加成（0.15 = +15%）；'flat' 固定加值 */
  kind: 'pct' | 'flat'
  value: number
  zone: MultiplierZone
}

// ─────────────────────────── 技能 ───────────────────────────

export type SkillKind = 'normal' | 'battle' | 'ultimate'

export const CLOSEUP_MODES = ['first', 'all', 'off'] as const
export type CloseupMode = typeof CLOSEUP_MODES[number]
export function isCloseupMode(value: unknown): value is CloseupMode {
  return CLOSEUP_MODES.some(mode => mode === value)
}

export type SkillTarget =
  | 'enemy'
  | 'allEnemies'
  | 'alternatingColumn' | 'sniper' | 'sniped' | 'frontUnshielded' | 'lostShield'
  | 'attacker' | 'repeatCaster' | 'column' | 'middleColumn' | 'rear' | 'weak' | 'shielded' | 'charging' | 'exposed'
  | 'allyColumn' | 'frontAllies' | 'rearAllies' | 'otherColumn' | 'endangered' | 'threatened' | 'openLane' | 'flank' | 'pressuredColumn' | 'woundedColumn' | 'poisoned' | 'controlled'
  | 'ally'
  | 'allAllies'
  | 'self'

/**
 * **技能效果**。
 *
 * ⚠ 每个效果**自己声明目标与范围**（`target`）——
 *   技能级的 `SkillDef.target` 只是**展示口径**，复合技必须逐效果选人。
 *   历史教训：目标选择函数完全忽略 `target` ⇒ 声明「横扫全体敌人」的技能
 *   实际只打中一个（见 `core/systems/battle.ts` 的 `selectTargets`）。
 */
export type SkillEffect =
  | { type: 'designate' | 'cleanse' | 'renew' | 'extend' | 'cover' | 'coverWounded' | 'volley'; target: SkillTarget }
  | { type: 'damage'; ratio: number; target: SkillTarget; shieldBonus?: boolean }
  | { type: 'heal'; ratio: number; target: SkillTarget }
  | { type: 'shield'; ratio: number; target: SkillTarget }
  | { type: 'buff'; stat: StatKey; value: number; turns: number; target: SkillTarget }
  | { type: 'debuff'; stat: StatKey; value: number; turns: number; target: SkillTarget }
  | { type: 'control'; kind: 'stun' | 'silence'; turns: number; target: SkillTarget }
  | { type: 'dot'; kind: 'poison' | 'burn'; ratio: number; turns: number; target: SkillTarget }

/** 流派：队友制造状态，另一人引爆。依次为标定、灼毒、震慑、护盾 */
export type ArchetypeId = 'designate' | 'dot' | 'stun' | 'shield'

/** 群英合击：鸿门宴、赤壁、漠北之战、蜀汉名将、希腊师承、天文历算 */
export type TrioId = 'hongmen' | 'chibi' | 'mobei' | 'shuhan' | 'xila' | 'tianwen'

export interface SkillDef {
  id: string
  name: string
  kind: SkillKind
  desc: string
  /** 伤害 / 治疗倍率基准（1.0 = 100% atk / hp） */
  ratio: number
  target: SkillTarget
  effects: SkillEffect[]
  /** 冷却回合数，0 表示无冷却 */
  cooldown: number
  /** 解锁所需星级 */
  unlockStar: number
  /** 解锁所需等级 */
  unlockLevel: number
  /**
   * **蓄力回合数**（> 0 时该技能先蓄力 N 回合再发动）。
   *
   * ⚠ 蓄力单位会先发一条 `telegraph` 预告（含作用范围与执行时点），
   *   预告期间被施加控制效果 ⇒ **取消**这次蓄力（`interrupt` 事件）。
   */
  windUp?: number
  /**
   * **同优先级内的偏好**（越大越优先）。
   *
   * ⚠ 用于「蓄力重击」与普通战技共存时的取舍：默认 0，
   *   蓄力技给 1 ⇒ 冷却好了优先蓄力。
   */
  /** 逐效果倍率乘技能等级系数；旧竞技模板沿用技能整体倍率。 */
  perEffectRatio?: boolean
  priority?: number
}

/**
 * **个人特长的种类**（战斗与界面的唯一分派依据）。
 *
 * ⚠ 引擎按 `kind` 分派，**禁止硬编码角色 id**（铁律 #3）。
 */
export type TraitKind =
  /** 项羽：本次直接命中击碎目标护盾时，对同一目标追击一次 */
  | 'shieldBreakFollowup'
  /** 李白：单体直接攻击完成击败后，转击另一名存活敌人（一次行动最多一次） */
  | 'executeRedirect'
  /** 韩信：前排存活时，替同列后排队友承受敌方单体直接攻击（每回合首次） */
  | 'columnGuard'
  /** 拿破仑：「整军」给存活友方加攻并逐个结算相生，已有同源效果时续接 */
  | 'buffRetain'
  /** 诸葛亮：把可打断的控制技留给仍在蓄力的敌人，取消其预告重击 */
  | 'interrupt'
  /** 圣女贞德：治疗低于阈值的最低者；面对已预告群攻提前上盾 */
  | 'healThreshold'
  /** 毕昇：本体墨印在被标记单位召出的援军入场时扩散 */
  | 'markSpread'

/** 个人特长定义（数值参数一律走 `params`，不写死在引擎里） */
export interface TraitDef {
  kind: TraitKind
  name: string
  desc: string
  params: Record<string, number>
}

/**
 * **个人面板偏向**。
 *
 * - `base` / `growth` 是相对**稀有度档位基准**的倍率（1 = 沿用基准）；
 * - `critFlat` / `cdmgFlat` 是暴击率 / 暴击伤害的**绝对增量**。
 *
 * ⚠ 竞技模式**不吃**面板偏向（竞技走定位模板归一化，见 `resolveStats`）。
 */
export interface HeroPanelBias {
  base: Partial<Stats>
  growth: Partial<{ atk: number; def: number; hp: number; spd: number }>
  critFlat?: number
  cdmgFlat?: number
}

/** 群攻释放时机 */
export type AoeTiming = 'ready' | 'atLeastTwo'

/** 战术偏好（玩家可切换的施法决策项） */
export interface TacticPrefs {
  /** 群攻释放时机：就绪即放 / 至少两名敌人时放 */
  aoe?: AoeTiming
  /** 是否为打断而保留控制技 */
  interrupt?: boolean
}

/** 星级被动。每条被动归属一个乘区。 */
export interface PassiveDef {
  id: string
  name: string
  desc: string
  unlockStar: number
  mods: StatMod[]
}

// ─────────────────────────── 英灵 ───────────────────────────

export interface HeroDef {
  id: string
  name: string
  pinyin: string
  era: string
  region: string
  rarity: Rarity
  role: Role
  element: Element
  baseStats: Stats
  growth: { atk: number; def: number; hp: number; spd: number }
  skills: SkillDef[]
  arenaSkills?: SkillDef[]
  passives: PassiveDef[]
  /**
   * **个人特长**（战斗系统按 `kind` 独家执行，界面只渲染 `name` / `desc`）。
   *
   * ⚠ 没有特长的英灵走「按定位共用」的行为——但那会让同定位的英灵打法完全一致，
   *   所以原型卡必须逐张声明（设计稿 §4）。
   */
  trait?: TraitDef
  /** 能引爆哪些流派的状态 */
  detonates?: ArchetypeId[]
  /** 个人面板偏向（相对档位基准的倍率），用于界面展示「面板倾向」 */
  panel?: HeroPanelBias
  relicAffinity: string[]
  bio: string[]
  portrait: string
  accent: string
  preferredSlots: SlotKind[]
}

/** 玩家持有的英灵实例 */
export interface HeroState {
  id: string
  level: number
  exp: number
  star: number
  /** 3 个技能等级，长度与 def.skills 对齐 */
  skillLevels: number[]
  shards: number
  /** 核心是否觉醒（觉醒后解锁终极技强化） */
  coreAwakened: boolean
  obtainedAt: number
}

/** 战斗/养成用的英灵运行时对象 */
export interface HeroRuntime {
  def: HeroDef
  state: HeroState
  /** 6 个遗物槽，与部位对应 */
  relics: (RelicInstance | null)[]
  /**
   * 编队槽位号（0-5）：**0-2 = 前排（近战位），3-5 = 后排（远程位）**。
   *
   * 这不是装饰字段，两处都依赖它：
   * - 战斗目标选择的并列判定（并列时按槽位序 → 前排先挨打）
   * - 战斗回放的站位（决定谁画在前、谁画在后）
   *
   * ⚠ 必须是**真实槽位号**，不能用「队伍里的第几个」。
   * 队伍会跳过空槽位，用紧凑序号会让后排的人被当成前排。
   */
  slot: number
}

// ─────────────────────────── 遗物 ───────────────────────────

export interface RelicDef {
  id: string
  name: string
  setId: string
  rarity: Rarity
  mainStats: StatMod[]
  /** 副词条池，生成时从中随机抽取 */
  subStatPool: StatMod[]
  desc: string
}

export interface RelicSetBonus {
  pieces: number
  desc: string
  mods: StatMod[]
}

export interface RelicSetDef {
  id: string
  name: string
  desc: string
  bonuses: RelicSetBonus[]
}

export interface RelicInstance {
  uid: string
  defId: string
  level: number
  /** 随机生成的副词条（数值已定） */
  subStats: StatMod[]
  locked: boolean
}

// ─────────────────────────── 羁绊 ───────────────────────────

export type BondCondition =
  | { type: 'pair'; members: [string, string]; count: 2 }
  | { type: 'role'; role: Role; count: number }
  | { type: 'element'; element: Element; count: number }
  | { type: 'distinctElements'; count: number }
  | { type: 'rarity'; rarity: Rarity; count: number }

export interface BondEffect {
  desc: string
  mods: StatMod[]
  /** 额外战斗规则修正（非属性） */
  extra?:
    | { type: 'healingBonus'; value: number }
    | { type: 'dotDamage'; value: number }
    | { type: 'cooldownReduction'; value: number }
}

export interface BondDef {
  id: string
  name: string
  desc: string
  condition: BondCondition
  effects: BondEffect[]
}

// ─────────────────────────── 敌人 / 关卡 ───────────────────────────

/** counter 是克制它的流派，引爆后机制减弱或失效几回合。 */
export type BossMechanic = { counter?: ArchetypeId } & (
  | { type: 'shieldPhase'; threshold: number }
  | { type: 'enrage'; threshold: number; atkBonus: number }
  /** guard：援军在场时，首领减免的伤害 */
  | { type: 'summon'; everyTurns: number; enemyId: string; count: number; guard: number }
  | { type: 'armor'; name: string; ratio: number }
  | { type: 'thorns'; ratio: number }
  | { type: 'regen'; ratio: number }
)

export interface EnemyDef {
  id: string
  /** 敌人一律为非历史人物：灵体 / 妖异 / 幻想体 / 器械造物 */
  name: string
  element: Element
  role: Role
  baseStats: Stats
  skills: SkillDef[]
  bossMechanic?: BossMechanic
  /**
   * **敌方特长**（与英灵的个人特长同一套机制）。
   *
   * ⚠ 敌人也会援护（`columnGuard`）：默认布局把敌人都放在前排 ⇒ 敌方无法互相援护，
   *   「合围：封住它的下一次援护」这条羁绊的机制后果永远不会被消费
   *   （实测 930 场真实战斗，敌方援护条目 = 0）。
   */
  trait?: TraitDef
}

export interface ChapterDef {
  id: number
  name: string
  /** 环境氛围主题（不指向真实历史人物或族群） */
  theme: string
  intro: string
  stageCount: number
  bossEnemyId: string
}

export interface StageDef {
  /** 全局序号 1..310 */
  id: number
  chapter: number
  /** 章内序号 1..30 */
  index: number
  isBoss: boolean
  name: string
  enemyIds: string[]
  /** 敌人属性缩放倍率（与关卡难度同曲线） */
  enemyScale: number
  /** 关卡战力门槛 */
  powerRequired: number
  expReward: number
  silverReward: number
  dropTableId: string
}

// ─────────────────────────── 卡池 ───────────────────────────

export interface PoolSelection {
  rarity?: Rarity[]
  region?: string[]
}

export interface PoolDef {
  id: string
  name: string
  desc: string
  /** 显式指定英灵；为空时按 selection 规则动态选取 */
  heroIds: string[]
  selection?: PoolSelection
  /** 基础概率（百分比，和为 100） */
  rates: Record<Rarity, number>
  /** 新手池指定保底角色 */
  guaranteedHeroId?: string
  /** 仅新手可见 */
  newbieOnly?: boolean
}

// ─────────────────────────── 卡包 ───────────────────────────

/**
 * 卡包封面定义（程序化 SVG 的唯一口径）。
 *
 * ⚠ 配色**同时**是开包时光爆 / 光束 / 镭射的主色 ⇒
 *   每个卡包有己的仪式色调（等价于参考站「不同包不同质感」）。
 */
export interface PackArtDef {
  id: string
  /** 封面色 / 描边色 / 徽记色 */
  palette: { base: string; edge: string; seal: string }
  /** 封口徽记（单字，程序化绘制） */
  sigil: string
}

/**
 * 卡包 = 卡池的实体化（卡包 = 卡池 + 张数 + 封面）。
 *
 * ⚠ **付费入口只有卡包一个**（铁律 #4）：表现层不得自选卡池或自算张数，
 *   一律由服务端按 `packId` 反查本表。
 */
export interface PackDef {
  id: string
  /** 绑定的卡池 */
  poolId: string
  /** 包内卡数（1 或 10） */
  count: 1 | 10
  /** 封面 id（同一封面可被多种规格共用） */
  artId: string
  /** 货架排序 */
  order: number
  /** 新手包：仅在新手保底资格未用时可见 */
  newbieOnly?: boolean
}

export interface DrawRecord {
  poolId: string
  heroId: string
  rarity: Rarity
  isNew: boolean
  at: number
}

// ─────────────────────────── 战斗 ───────────────────────────

export type BattleMode = 'pve' | 'arena' | 'tower'

/**
 * 竞技归一化配置（§6.8）。
 * 竞技模式下所有数值贡献只经由本文件的封顶系数进入，不存在其他路径。
 */
export interface ArenaProfile {
  /** 战术铭文槽位数量上限（硬上限 3） */
  runeSlots: number
  /** 星级被动系数 */
  passiveScale: number
  /** 技能等级 / 宝具系数上限 */
  skillScale: number
  /** 遗物套装效果系数 */
  setScale: number
  /** 羁绊系数 */
  bondScale: number
  /** 各定位的竞技模板属性 */
  templates: Record<Role, Stats>
  /**
   * **同时结算**（竞技专用 · §6.9 双方对称）。
   *
   * ⚠ 开启后：伤害在本回合内立即生效，但**死亡延后到回合末统一判定**。
   *   被打倒的单位仍会把本回合的动作打完 ⇒ 「击杀剥夺对方行动」的连带效应
   *   在双方之间**对称**，消除先手方的雪崩优势。
   *
   * ⚠ 为什么必须对称：行动顺序按速度排、同速按 id 排（`a_*` 在 `e_*` 前），
   *   ⇒ **先手方的击杀发生在受害者行动之前（剥夺一次行动）**，后手方的击杀
   *   发生在受害者行动之后（不剥夺）⇒ 先手方每轮白赚对方一次行动，
   *   逐轮放大成雪崩（实测镜像先手值 40pp）。
   */
  simultaneousDeath?: boolean
}

/**
 * 战斗上下文。属性解析的唯一分流依据（§6.7）。
 */
export interface BattleContext {
  mode: BattleMode
  /** 竞技模式下的归一化配置；pve / tower 为 undefined */
  arenaProfile?: ArenaProfile
  seed: number
  /**
   * 编队级修正，由上层系统（team / relic）计算后注入。
   * 竞技模式下 set / bond 会被封顶系数打折，progress 直接忽略。
   */
  teamMods?: {
    bond?: StatMod[]
    set?: StatMod[]
    progress?: StatMod[]
  }
  /**
   * **本局实际先行动的一方**（竞技用；PvE 不设）。
   *
   * ⚠ 由 `simulateBattle` 在开局写入：**第 1 回合第一个行动者所属阵营**，
   *   与结果字段 `BattleResult.initiativeSide` 同一口径。
   */
  initiativeSide?: 'ally' | 'enemy'
}

export interface StatusEffect {
  kind: 'buff' | 'debuff' | 'control' | 'dot' | 'mark' | 'designate' | 'opening' | 'renew'
  stat?: StatKey
  value: number
  turns: number
  /** dot 类型 */
  dotKind?: 'poison' | 'burn'
  /** control 类型 */
  controlKind?: 'stun' | 'silence'
  sourceId: string
  /**
   * **墨印的原始被标记单位**（仅 `kind === 'mark'`）。
   *
   * ⚠ 墨印会随召唤物**继承**：本体被标记后，它召出的援军也带上同源墨印。
   *   `markFrom` 记录继承链的源头，战报据此能看出「这枚墨印是从谁扩散来的」。
   */
  markFrom?: string
}

export interface BattleUnit {
  id: string
  /** 镜像双方的参战编号不同，原始英灵编号由竞技快照保留。 */
  arenaHeroId?: string
  side: 'ally' | 'enemy'
  slot: number
  name: string
  element: Element
  role: Role
  stats: FinalStats
  skills: SkillDef[]
  skillLevels: number[]
  alive: boolean
  /**
   * **本回合已被打倒，但死亡尚未结算**（同时结算模式）。
   *
   * ⚠ 「同时结算」：伤害在本回合内立即生效，但**死亡延后到回合末统一判定**。
   *   这样「打死对方就少一轮输出」的连带效应在**双方之间对称**——
   *   双方都还能把本回合的动作打完，击杀不会单方面剥夺对方的行动。
   */
  pendingDeath?: boolean
  /**
   * **击杀者 id**（`pendingDeath` 为真时有效）。
   *
   * ⚠ 死亡延后到回合末结算时，击杀动作已经发生 ⇒ 击杀者必须记下来，
   *   否则回合末产出的 `death` 事件会丢掉「谁打死的」这条战斗事实。
   */
  pendingDeathBy?: string
  hp: number
  maxHp: number
  shield: number
  statuses: StatusEffect[]
  cooldowns: number[]
  bossMechanic?: BossMechanic
  /** 是否为 BOSS 召唤出来的援军（§6.5） */
  summoned?: boolean
  /** 出场回合（1 起）。召唤的援军 > 1，回放时出场前不应显示。 */
  appearRound?: number
  /**
   * **技能解锁位**（与 `skills` 对齐）。
   *
   * ⚠ 判定口径：**PvE 用英灵星级 + 英灵等级，竞技只用星级**
   *   （竞技把等级归一化掉了，见 `arena.ts` 构造的运行时对象 `level: 1`）。
   *   技能等级**不参与**资格判断，只参与强度计算。
   *
   * ⚠ 在**单位构建时**算好，战斗循环只读它 ⇒ 战斗内部仍不读 `hero.level`
   *   （铁律 #2）。
   */
  unlocked: boolean[]
  /**
   * **个人特长**（随单位带入战斗）。
   *
   * ⚠ 战斗系统按 `trait.kind` 分派，**禁止硬编码角色 id**（铁律 #3）。
   *   竞技单位同样带特长（共享引擎 ⇒ 双方对称）。
   */
  trait?: TraitDef
  /** **宝具蓄力格数**（0..chargeMax）。释放宝具时清零。 */
  charge: number
  /** 蓄力上限（`BATTLE.ULTIMATE_CHARGE_MAX`） */
  chargeMax: number
  /** 蓄力中的待发动技能下标；-1 表示未在蓄力 */
  chargingSkillIndex: number
  /** 蓄力剩余回合数 */
  chargeTurns: number
  /**
   * 本回合是否已触发过同列援护（韩信「每回合首次」）。
   *
   * ⚠ **每回合重置**——「每回合首次」是按**回合**算的，不是整场算一次。
   */
  guardUsedThisRound?: boolean
  lastShieldSlot?: number
  lostShieldAt?: number
  guardWoundedOnly?: boolean
  guardedBySkill?: boolean
  /** 能制造、能引爆哪些流派的状态。竞技不启用 */
  makes?: ArchetypeId[]
  detonates?: ArchetypeId[]
  /** 上次引爆的回合。每人每回合最多一次 */
  detonatedAt?: number
  /** 上次以流派连携跟上一击的回合。全队每回合最多一次 */
  chainedAt?: number
  /** 同队的指定搭档。竞技不启用 */
  partnerId?: string
  /** 身上的护盾是哪名队友给的。盾破或引爆后清空 */
  shieldFrom?: string
  /** 首领被震慑跳过行动后，到这一回合为止不会再跳过 */
  steadyUntil?: number
  /** 首领机制被流派克制到这一回合为止 */
  easedUntil?: number
  lockedColumn?: number
  windUpCount?: number
  lastAttackerId?: string
  /**
   * 护盾阶段是否已经发过盾（§6.5）。
   *
   * ⚠ 护盾**只挂一次**：破盾后不再回复。
   *   历史教训：原实现每次伤害都检查「盾为空且血量 > 阈值」→ 盾被打掉后
   *   下一发伤害又补一面，血量永远打不下去 → BOSS 实际无敌，
   *   且「单次伤害必须大于盾值」使难度对缩放极度敏感
   *   （实测第 10 章 BOSS 在缩放 733 → 1500 之间通关率从 83% 掉到 0%）。
   */
  shieldPhaseUsed?: boolean
  /** 竞技模式下的铭文 */
  runes?: string[]
}

export type BattleLogKind =
  | 'damage'
  | 'heal'
  | 'shield'
  | 'buff'
  | 'debuff'
  | 'control'
  | 'dot'
  | 'skill'
  /** 单位被击败（§6.3 战斗演出） */
  | 'death'
  /** BOSS 召唤援军（§6.5） */
  | 'summon'
  | 'round'
  | 'end'
  /** **蓄力预告**：单位开始蓄力，含作用范围与执行时点 */
  | 'telegraph'
  /** **打断成功**：蓄力中的单位被取消 */
  | 'interrupt'
  /** **战术决策**：保留满格宝具、放弃治疗等 */
  | 'tactic'
  /** **追击 / 转击**（项羽、李白） */
  | 'followup'
  /** **援护改判**（韩信同列援护） */
  | 'guard'

/**
 * **同一次施法下的受益者明细**。
 *
 * ⚠ 战报要能还原「这一次施法到底给谁、给了多少」——
 *   只看 `BattleLogEntry.text`（一串拼接的中文）无法核对玩家的战术决策。
 */
export interface BattleBeneficiary {
  /** 受益者单位 id */
  id: string
  /** **标称**效果量（未乘相生、未被满血截断） */
  baseAmount: number
  /** **实际**效果量（已乘相生、已按满血截断） */
  amount: number
  /** 相生系数（1 或 1.2）；未参与相生时为 undefined */
  generateFactor?: number
  /** 口径：点数（伤害 / 治疗 / 护盾）或百分比（加攻 / 加防） */
  unit: 'point' | 'percent'
}

export type BattleCondition = NonNullable<StatusEffect['controlKind'] | StatusEffect['dotKind']> | 'mark' | 'designate' | 'opening'
export interface BattleLogEntry {
  round: number
  kind: BattleLogKind
  actorId: string
  targetId: string
  amount: number
  crit?: boolean
  /**
   * 本次伤害被**护盾吸收**（伤害未落到血量上）。
   *
   * 战斗演出据此把飘字显示成「吸收」样式（§6.3）；
   * 表现层不得靠文案猜测。
   */
  absorbed?: boolean
  /** 本次施加、阻止行动或结算的异常。旧战报缺失时不从文案反推。 */
  condition?: BattleCondition
  /** 只携带状态集合发生变化的单位。空数组表示最后一项已移除。 */
  conditionChanges?: { id: string; active: BattleCondition[] }[]
  text: string
  /**
   * **同一次施法的受益者明细**（只有 `'skill'` 条目带）。
   *
   * ⚠ 展开一次施法就能看到「来源 → 受益者 → 标称量 → 实际量 → 相生系数」。
   */
  beneficiaries?: BattleBeneficiary[]
  /**
   * 行动后的蓄力状态（`{ cur, max }`），用于「蓄力 2/3」这类提示。
   *
   * ⚠ `spent` = 本次**释放了终结技** ⇒ 蓄力被清零。
   *   表现层据此**不显示**该条目的蓄力角标：此时 `cur` 是 0，
   *   显示「蓄力 0/3」会让玩家误以为「终结技放不出来」。
   *   ⚠ **不能**用 `cur === 0` 反推「刚放完」——0 既可能是「刚释放」，
   *     也可能是「还没开始」⇒ 那是表现层在推导战斗事实（铁律 #16）。
   */
  charge?: { cur: number; max: number; spent?: boolean }
  /** 搭档额外给的蓄力。技能条目写不到搭档身上，单独带出 */
  chargeGain?: { id: string; cur: number; max: number }
  /** 战术类技能实际施加的效果。与选敌说明、保留宝具和搭档触发区分。 */
  skillStatus?: 'designate' | 'cleanse' | 'extend' | 'cover' | 'coverWounded' | 'renew'
  /** **保留满格宝具的原因**（`kind === 'tactic'` 时给出） */
  held?: string
  /** **预告的作用范围与执行时点**（`kind === 'telegraph'` 时给出） */
  hits?: NonNullable<BattleLogEntry['impact']>[]
  actionId?: number
  /** 演出标识随施法记录下发，不从战报文字反解。 */
  skill?: Pick<SkillDef, 'id' | 'kind' | 'name'>
  /** 只标记实际触发的首领机制。回放不按血条、技能名或预告反推。 */
  bossCue?: 'enrage' | 'release' | 'regen' | 'thorns' | 'eased' | 'restored'
  /** 重甲、冰甲或援军庇护替首领减掉的伤害 */
  guarded?: number
  /** 这一击/支援结算后的真实盾量，含溢出伤害时的吸收。 */
  shieldState?: { remaining: number; absorbed?: number; raised?: boolean; broken?: boolean }
  bond?: { name: string; initiator: string; partner: string }
  /**
   * 引爆流派状态。宣告条目与随后的伤害都带，maker 是制造状态的人。
   * splash 是灼毒波及的邻列敌人，shieldLeft 是利用者消耗后剩下的护盾。
   */
  detonate?: { archetype: ArchetypeId; maker: string; splash?: boolean; shieldLeft?: number }
  /** 流派连携：引爆之后，同流派队友跟上的一击。宣告条目与那一击都带 */
  chain?: ArchetypeId
  /** 群英合击。宣告条目与随后三人打出的伤害都带 */
  trio?: TrioId
  impact?: { scope: SkillTarget; intended: string[]; actual: string[]; slots: number[] }
  telegraph?: { scope: SkillTarget; executeAtRound: number; column?: number }
}

export interface BattleResult {
  tacticalHighlight?: string
  win: boolean
  rounds: number
  log: BattleLogEntry[]
  damageById: Record<string, number>
  healById: Record<string, number>
  /** 每个单位掉的血，不含护盾挡下的。旧的竞技凭据里没有 */
  takenById?: Record<string, number>
  /**
   * 每个单位的**剩余血量**（按单位 id）。
   *
   * ⚠ `survivors` 只含**我方**存活单位（历史口径），
   *   要判断「对方还剩多少血」只能看这里——
   *   回合上限用尽时（双方都没被打空）胜负要按剩余血量比例判，
   *   没有这个字段就只能靠默认值，那会把「打不完」直接算成「输」。
   */
  hpById: Record<string, number>
  /**
   * 本场**先手方**（= 第 1 回合第一个行动者所属阵营）。
   *
   * - PVE：我方恒定先手 → 恒为 `'ally'`；
   * - 竞技：行动顺序按速度排，**速度最快**的一方先动；同速时按对局种子**掷签**
   *   决定（§6.9 双方对称）→ 双方各 50%。
   *
   * ⚠ 口径是「实际先动的那一方」，不是「掷签赢的那一方」——
   *   跨阵容对局里两者可能不是一回事（掷签只决定同速并列）。
   *   公平性判据要量「先手到底值多少」，必须拿到这一项。
   */
  initiativeSide: 'ally' | 'enemy'
  /** 我方伤害最高的英灵。对方打得再多也不算 */
  allyMvpId?: string | null
  survivors: string[]
  /**
   * 参战名单（回放渲染用）。
   *
   * ⚠ `id` 必须与 `log` 里的 `actorId` / `targetId` **完全一致**，
   * 否则表现层查不到单位，血条不会变化。
   *
   * 由 core 产出，表现层不得自行拼接单位 id（AGENTS.md 铁律 #8）。
   */
  roster: BattleUnitRosterEntry[]
}

/** 参战单位名册条目 */
export interface BattleUnitRosterEntry {
  id: string
  /** 竞技镜像使用英灵造型，仍属敌方。 */
  mirror?: boolean
  side: 'ally' | 'enemy'
  /**
   * 站位槽位号：
   * - 我方 = **真实编队槽位**（0-2 前排 / 3-5 后排）
   * - 敌方 = 该阵营内的出场序号（0 起）
   */
  slot: number
  name: string
  /** 血条分母：满血生命 */
  maxHp: number
  /** 出场回合（1 起）。召唤援军 > 1，回放时出场前不应显示该单位。 */
  appearRound: number
  /**
   * 基础定义 id（§6.3 战斗演出）。
   *
   * ⚠ 敌人 `id` 形如 `boss_abyss#0`（`#序号` 是同一模板的第几个），
   *   **表现层不得自行剥这个后缀**——美术路径必须由 core 按 `defId` 给出。
   *   我方 `id` 即英灵 id，此时 `defId === id`。
   */
  defId: string
  /** 定位（角色色标） */
  role: Role
  /** 五行（元素色） */
  element: Element
  /**
   * BOSS 机制类型；存在即 BOSS。
   *
   * 战斗演出据此加 BOSS 描边与分段血条（§6.3）。
   */
  mechanic?: BossMechanic['type']
}

// ─────────────────────────── 掉落 ───────────────────────────

export interface DropTable {
  id: string
  /** 掉落物 id → 数量区间 [min, max] */
  items: Record<string, [number, number]>
  /** 权重池：每项带权重，命中后按区间给数量 */
  weighted?: { id: string; weight: number; min: number; max: number }[]
}

// ─────────────────────────── 养成 / 收益 ───────────────────────────

export interface RewardBundle {
  silver?: number
  crystals?: number
  /** 堆叠道具（经验书 / 五行技能材料 / 强化石等） */
  items?: Partial<Record<ItemId, number>>
  /** 同名英灵碎片（按英灵 id 分堆） */
  shards?: Record<string, number>
  relics?: string[]
  heroes?: string[]
}

/** 离线结算明细 */
export interface IdleSettlement {
  seconds: number
  battles: number
  efficiency: number
  rewards: RewardBundle
  stagesAdvanced: number
  blockedAtStage: number | null
}

// ─────────────────────────── 竞技场 ───────────────────────────

export type Tier = '黑铁' | '青铜' | '白银' | '黄金' | '铂金' | '钻石' | '大师' | '王者'

/**
 * 竞技阵容快照。
 *
 * 只保留**策略性**信息：英灵 id、星级、技能等级、遗物所属套装、铭文、竞技等级。
 * 不含任何 PVE 数值（等级、遗物强化等级、随机词条、永久加成）——
 * 从类型层面阻断竞技场的数值泄漏（§6.7 / §12.4）。
 */
export interface ArenaLoadout {
  /** 6 槽英灵 id */
  heroes: (string | null)[]
  /** 与 heroes 对齐的星级 */
  stars: number[]
  /** 与 heroes 对齐的技能等级（3 个） */
  skills: number[][]
  /** 与 heroes 对齐；每名英雄保留全部遗物槽的套装 id（重复项即件数） */
  relicSets: (string | null)[][]
  /** 已装备的战术铭文（最多 3） */
  runes: string[]
  arenaLevel: number
}

export interface ArenaMatch {
  challengeId: string
  opponentId: string
  opponentName: string
  opponentLoadout: ArenaLoadout
  result: BattleResult
  pointsDelta: number
  /**
   * 回合上限用尽时的判定方式。
   *
   * - `'hp-ratio'`：双方都没被打空，按**剩余血量比例**判胜（竞技场专属规则）；
   * - 不存在：正常分出胜负。
   *
   * 界面要写清这条规则——玩家看到「打满回合」却分出胜负时，
   * 得知道是靠什么分的（AGENTS.md 铁律 #27：规则必须在玩家眼前）。
   */
  tiebreak?: 'hp-ratio'
}

// ─────────────────────────── 存档 ───────────────────────────

export interface TeamPreset {
  id: string
  name: string
  slots: (string | null)[]
  /**
   * **战术偏好快照**（存档 v13 起）。
   *
   * ⚠ 权威副本在 `SaveData.team.tactics`（**当前队伍**）；预设只是快照，
   *   形状与 `slots` 完全同构 —— 不产生第二份真相。
   *
   * ⚠ 旧档 / 旧预设没有这个字段 ⇒ 缺省时按**卡牌默认**
   *   （`core/config/tactics.ts` 的 `HERO_TACTIC_DEFAULTS`）。
   */
  tactics?: Record<string, TacticPrefs>
}

export interface PoolState {
  /** 各池独立的保底计数镜像；实际以 gacha.pitySSR 为准 */
  totalPulls: number
}

/**
 * **挂机通道种类**（挂机改版 v11；存档 v12 增加遗物通道）。
 *
 * ⚠ 四条通道**各自独立**计量同一段墙钟时间、各自记账，产出互不干扰——
 *   玩家可以同时挂四条（主线 / 技能副本 / 强化副本 / **遗物副本**）。
 */
export type IdleChannelKind = 'main' | 'skill' | 'enhance' | 'relic'

/**
 * 四条通道的**固定顺序**（遍历顺序 = 界面展示顺序 = 锚点表顺序）。
 *
 * ⚠ 唯一出处：系统逻辑一律遍历这张表，禁止在别处另写一份通道列表。
 */
export const IDLE_CHANNEL_KINDS: readonly IdleChannelKind[] = [
  'main',
  'skill',
  'enhance',
  'relic',
] as const

/**
 * 单条通道的随机序列状态（挂机改版 v11）。
 *
 * ⚠ 形状与 `Rng.snapshot()` 一致（**初始种子 + 已消耗个数**）——
 *   返回内部状态无法复原（铁律 #24）。
 */
export interface ChannelRngState {
  seed: number
  counter: number
}

/**
 * **单条通道的目标**（挂机改版 v11；存档 v12 增加遗物通道）。
 *
 * - 主线：`stageId = null` = **跟随最新通关的关卡**（`campaign.clearedStage`）。
 * - 技能 / 强化 / 遗物：目标 = **已通关**的副本关卡 id（`dgn_<变体>_<难度>`）。
 *
 * ⚠ 目标必须**已通关**：挂机只挂已通关内容，永不卡关（设计 §3.1）。
 */
export type IdleChannelTarget =
  | { kind: 'main'; stageId: number | null }
  | { kind: 'skill'; dungeonStageId: string }
  | { kind: 'enhance'; dungeonStageId: string }
  | { kind: 'relic'; dungeonStageId: string }

/**
 * **单条通道的独立时间账本**（挂机改版 v11）。
 *
 * ⚠ 每条通道**各有一份** `measuredAt` / `effectiveMs` / `offlineElapsedMs`——
 *   四条通道同时开着时，各自在同一段墙钟时间上独立计量、分别产出。
 */
export interface IdleChannelState {
  /** 目标（`null` = 通道关闭，不计量） */
  target: IdleChannelTarget | null
  /** 已计量到的时刻（服务端权威水位） */
  measuredAt: number
  /** 待结算有效预算（毫秒），含不足一次的余数 */
  effectiveMs: number
  /** 连续离线累计时长（衰减曲线用） */
  offlineElapsedMs: number
  /** 待下次成功结算报告的实际离线时长（毫秒） */
  pendingOfflineMs: number
}

// ─────────────────────────── 新手引导 ───────────────────────────

/**
 * 开场任务「荒原之息」的步骤。
 *
 * 0 = 未开始 / 1 = 招募远征队 / 2 = 编队出发 / 3 = 打通营地外沿 / 4 = 开场完成。
 *
 * ⚠ 步骤**单调前进**：完成状态不会因为任何重置类操作（每日 / 每周 / 赛季 /
 *   队伍重整）被清零（AGENTS.md 铁律 #11：完成记录与业务结果一同提交）。
 */
export type OpeningStep = 0 | 1 | 2 | 3 | 4

/**
 * 单条模块教学的进度。
 *
 * ⚠ `done` 是**账号级**记录：跨设备、跨会话都在。
 */
export interface TutorialModuleProgress {
  /** 玩家已进入过该模块（教学被触发过） */
  started: boolean
  /** 已完成（教学闭环） */
  done: boolean
  /** 完成时的业务证据（事件类型），供回看与排障 */
  doneBy?: string
  /** 完成时间戳（服务端时钟） */
  doneAt?: number
}

/**
 * 新手引导状态（存档 v15 起）。
 *
 * ⚠ **只有服务端能写**（AGENTS.md 铁律 #11）：客户端只是读这份状态的镜像。
 *   它与业务结果**同一事务**落库 ⇒ 「操作成功了但教学没推进」不可能发生。
 */
export interface TutorialState {
  /** 开场任务当前步骤 */
  openingStep: OpeningStep
  /** 开场完成时间戳 */
  openingDoneAt?: number
  /** 各模块教学进度，key = 模块 id */
  modules: Record<string, TutorialModuleProgress>
}

/**
 * 教学事件的**类型名**。
 *
 * ⚠ 事件名是**语义名**，不是动作名 —— 一个事件可能由多个动作产生
 *   （例：`hero.fed` 由 `hero.feedBooks` 与 `hero.feedExp` 共同产生）。
 */
export type TutorialEventType =
  | 'gacha.opened'
  | 'team.saved'
  | 'stage.cleared'
  | 'idle.claimed'
  | 'item.viewed'
  | 'hero.fed'
  | 'hero.starred'
  | 'hero.realmBroken'
  | 'skill.upgraded'
  | 'preset.saved'
  | 'tactics.set'
  | 'dungeon.cleared'
  | 'relic.equipped'
  | 'relic.upgraded'
  | 'daily.signed'
  | 'task.claimed'
  | 'temple.rosterViewed'
  | 'codex.viewed'
  | 'arena.settled'
  | 'ladder.squadsSaved'
  | 'rebirth.explained'
  | 'camp.delivered'
  /** 评审 §14 · B8：玩家明确表示「这条教学不用教我」⇒ 教学被跳过（并记为完成） */
  | 'tutorial.skipped'

/**
 * 教学事件（业务动作成功后由动作层抛出）。
 *
 * ⚠ 负载只放**判定需要的事实**：守卫（`guard`）据此决定这次事件是否算数。
 *   载荷字段随事件类型而异 ⇒ 联合类型而不是 `Record<string, unknown>`。
 */
export type TutorialEvent =
  | { type: 'gacha.opened' }
  | { type: 'team.saved' }
  | { type: 'stage.cleared'; stageId: number }
  | { type: 'idle.claimed'; channels: readonly IdleChannelKind[] }
  | { type: 'item.viewed'; itemId: string }
  | { type: 'hero.fed'; heroId: string }
  | { type: 'hero.starred'; heroId: string }
  | { type: 'hero.realmBroken'; heroId: string }
  | { type: 'skill.upgraded'; heroId: string; index: number }
  | { type: 'preset.saved' }
  | { type: 'tactics.set' }
  | { type: 'dungeon.cleared'; stageId: string; kind: DungeonKind }
  | { type: 'relic.equipped'; heroId: string; slot: number }
  | { type: 'relic.upgraded'; uid: string }
  | { type: 'daily.signed' }
  | { type: 'task.claimed'; taskId: string }
  | { type: 'temple.rosterViewed'; heroId: string }
  | { type: 'codex.viewed'; heroId: string }
  | { type: 'arena.settled' }
  | { type: 'ladder.squadsSaved' }
  | { type: 'rebirth.explained' }
  | { type: 'camp.delivered' }
  /**
   * **跳过事件**（评审 §14 · B8）。
   *
   * ⚠ 带 `moduleId` ⇒ 守卫据此**精确匹配**：
   *   跳过「卡牌收藏」不会连带完成图鉴 / 背包 / 重整（否则一次跳过清掉四条）。
   */
  | { type: 'tutorial.skipped'; moduleId: string }

/** 营地物资（只在营地内使用，不进背包） */
export type CampGoodId = 'campGrain' | 'campWood' | 'campRation' | 'campHotMeal'

/** 营地建筑 */
export type CampBuildingId = 'farm' | 'woodlot' | 'kitchen'

export interface CampBuildingState {
  level: number
  /** 派驻队员，长度固定为岗位上限，未开放的岗位恒为 null */
  posts: (string | null)[]
  /** 产出结算到的时刻 */
  measuredAt: number
  /** 原料建筑：待收产量。加工建筑：队首当前一份的进度。整数，单位见 systems/camp.ts */
  progress: number
  /** 原料建筑：自上次收取起已累计的时长 */
  filledMs: number
  /** 加工队列 */
  queue: { recipeId: CampGoodId; count: number }[]
  /** 加工完成待收的成品，单位为百分之一份 */
  ready: Partial<Record<CampGoodId, number>>
}

export interface CampOrder {
  id: number
  templateId: string
}

export interface CampState {
  /** 开放时刻，0 = 尚未开放 */
  openedAt: number
  /** 委托抽取的种子，与招募等序列无关，随存档公开 */
  seed: number
  goods: Record<CampGoodId, number>
  buildings: Record<CampBuildingId, CampBuildingState>
  orders: CampOrder[]
  /** 已生成的委托总数，也是最近一份委托的编号 */
  orderSeq: number
  /** 委托、更换次数和超额手册上次刷新的自然日 */
  day: number
  swapsUsed: number
  extraToday: number
  /** 结晶额度所属的自然周 */
  week: number
  weekDelivered: number
  /** 累计交付数 */
  delivered: number
  /** 已完成的剧情委托 */
  stories: string[]
}

export interface SaveData {
  version: number
  createdAt: number
  lastTickAt: number
  /**
   * 本存档最后一次成功写入存储的时间戳（毫秒）。
   *
   * 用途：多上下文（多标签页 / 多实例）并发写入时做冲突检测。
   * 旧档没有该字段时按 0 处理（= 永远「不比别人新」）。
   */
  savedAt: number
  /**
   * 随机数状态快照（初始种子 + 已消耗个数）。
   *
   * **必须随存档持久化**：抽卡序列若不落盘，刷新页面就会从头复现——
   * 玩家可以「刷新重抽」，且所有玩家的抽卡序列完全相同，
   * 概率公示宣称的 SSR 0.60% 在实际游戏里会退化成固定脚本（铁律 #24）。
   *
   * ⚠ **挂机改版 v11**：`channels` 是**四条挂机通道各自的随机序列**
   *   （主线 / 技能副本 / 强化副本 / **遗物副本**，后者是存档 v12 加的）。
   *   四条序列互不相同、互不干扰：
   *   开一条通道不会改变另外三条的掉落，「分批领取 == 一次领取」在
   *   **每条通道各自**成立（设计稿 §3.3 / §3.6）。
   *
   * ⚠ 整个 `rng` 块属于**私有随机状态**：公开快照 / 缓存 / 导出串一律省略
   *   （`serializePublicSave` / `serializePublicSaveFull`），绝不下发客户端。
   */
  rng: {
    seed: number
    counter: number
    /** 四条挂机通道各自的随机序列（私有，随存档落盘） */
    channels: Record<IdleChannelKind, ChannelRngState>
  }
  player: {
    silver: number
    crystals: number
    /**
     * 同名英灵碎片（英灵 id → 数量）。
     *
     * ⚠ **实施修正（资源/背包版本 v10）**：它不进 `items`——
     *   碎片是「按英灵分堆」，形状与普通堆叠物不同（键是英灵 id，不是道具 id）。
     */
    shards: Record<string, number>
    permBoost: number
    rebirthCount: number
  }
  /**
   * **背包堆叠物**（道具 id → 数量）。
   *
   * ⚠ **实施修正（资源/背包版本 v10）**：新增通用堆叠道具系统。
   *   玩家经验池 / 术式结晶 / 遗物强化石 / 抽卡券 / 英灵印记全部退役，
   *   统一由这里承载（道具定义见 `core/config/items.ts`）。
   *
   * ⚠ 它是**顶层字段**而不是 `player` 上的字段：`player` 只留钱包
   *   （银两 + 圣杯结晶），背包是另一回事（设计稿 §1「钱包只有银两和圣杯结晶」）。
   */
  items: Record<ItemId, number>
  /**
   * 旧档的一次性分配权益（v9 → v10 迁移产物）。
   *
   * ⚠ 术式结晶 / 遗物强化石**不自动折算**：玩家自己选一个五行 / 一个石档，
   *   分配后立即核销（避免强塞无用材料或按件数放大高阶价值，实现文档 §2）。
   */
  legacy: {
    /** 旧术式结晶待分配额 */
    skillStones: number
    /** 旧遗物强化石待分配额 */
    relicStones: number
    /** 是否已分配（一次性） */
    allocated: boolean
  }
  heroes: Record<string, HeroState>
  relics: RelicInstance[]
  /**
   * 遗物实例 uid 自增序号。
   *
   * ⚠ uid 必须由**存档内**的计数器派生（`r` + 序号的 36 进制）。
   *   早前用「模块级全局计数器 + Math.random()」生成：进程重启后计数器归零，
   *   会与存档里已有的 uid 重复 → `find(uid)` 命中**错误遗物**（强化/分解错件）；
   *   且 core 里出现 Math.random() 违反铁律 #1。
   */
  relicSeq: number
  equipped: Record<string, { heroId: string; relicId: string }>
  /**
   * **当前队伍**（编队槽位 + 预设 + 战术偏好）。
   *
   * ⚠ `tactics` 是**当前队伍的权威副本**；预设里的 `tactics` 只是快照
   *   （与 `slots` 同构：当前是权威，预设是快照）。
   */
  team: {
    slots: (string | null)[]
    presets: TeamPreset[]
    /** 战术偏好（英灵 id → 偏好）。缺省 `{}` ⇒ 按卡牌默认。 */
    tactics: Record<string, TacticPrefs>
  }
  gacha: {
    pitySSR: number
    pity10: number
    history: DrawRecord[]
    pools: Record<string, PoolState>
    /** 新手保底资格是否已使用（首次十连保底 1 个 SSR，§7.3） */
    newbieUsed: boolean
  }
  campaign: {
    clearedStage: number
    stageStars: Record<string, number>
    chapterProgress: number
    /**
     * **已发放首通结晶的关卡数**（账号级首通记录）。
     *
     * ⚠ **实施修正（资源/背包版本 v10）**：主线首通首次通关奖励圣杯结晶
     *   （设计稿 §3）。判定依据是 `clearedStage` 这个**单调高水位**的增量：
     *   `clearedStage` 从 N 涨到 M 时，第 N+1..M 关就是本次首次通关。
     *
     * ⚠ 圣杯重启**不重置**它（`performRebirth` 从不碰 `campaign`）→
     *   它天然是**账号级**记录，跨设备、跨重启都在（实现文档 §2）。
     */
    creditedStages: number
  }
  idle: {
    /**
     * **四条挂机通道，各自独立账本**（挂机改版 v11；存档 v12 加遗物通道）。
     *
     * ⚠ 主线 / 技能副本 / 强化副本 / 遗物副本**各自计量**同一段墙钟时间、各自记账，
     *   产出互不干扰——玩家可以同时挂四条（设计 §3.1）。
     *
     * ⚠ 四条通道**共用同一份在线租约** `activeUntil`：
     *   租约是「玩家此刻在线」的证明，与挂哪条通道无关。
     */
    channels: {
      main: IdleChannelState
      skill: IdleChannelState
      enhance: IdleChannelState
      relic: IdleChannelState
    }
    /** 在线租约（服务端向未来续约，四通道共用同一份时间轴） */
    activeUntil: number
    /** 已消费的有效时长总和（秒），四通道分别累计后相加 */
    totalIdleSeconds: number
  }
  /**
   * **遗物副本的保底计数**（存档 v12）。
   *
   * ⚠ key = 副本关卡 id，值 = **连续未出 SSR 的次数**。
   *   达到 `RELIC_DROP.PITY_SSR` 时，下一次胜利必出 SSR。
   *
   * ⚠ 必须随存档落盘：否则刷新页面就重置 ⇒ 保底形同虚设，
   *   玩家可以无限「刷新重抽」（铁律 #24 的同款坑）。
   */
  relicPity: Record<string, number>
  /**
   * **遗物每日产出计数**（存档 v12 · 防通胀闸门）。
   *
   * ⚠ 遗物是**零成本**产出，而仓库溢出时会被自动分解并折算成银两
   *   ⇒ 没有每日上限，挂机遗物通道就是印钞机。
   *
   * ⚠ `date` 用 **UTC** 日期键（`relicDailyKey`）：客户端与服务端时区可能不同，
   *   「哪一天」的判定必须处处一致。
   */
  relicDaily: { date: string; count: number }
  /**
   * **副本进度**（与主线**分开记账**）。
   *
   * ⚠ 副本是**独立关卡**（挂机改版 v11）：`(变体 × 难度) = 1 关`，共 42 关，
   *   打赢一次即通关。副本**不写** `campaign`（`clearedStage` / `stageStars` /
   *   `creditedStages` 全不动）。
   */
  dungeons: {
    /** 已通关副本关卡：key = **副本关卡 id**（`dgn_<变体>_<难度>`），值恒为 true */
    cleared: Record<string, true>
  }
  codes: string[]
  settings: { speed: number; sfx: boolean; music: boolean; skipAnim: boolean; closeup?: CloseupMode }
  stats: { firstStartAt: number; totalPulls: number; totalPower: number }
  /** 竞技场（Phase 11；首发仅为 PVE 天梯段位数据） */
  arena: {
    tierPoints: number
    pvpPoints: number
    medals: number
    /** 竞技专属材料（仅用于竞技铭文；不回流 PVE 经济） */
    arenaMaterials: number
    /** 本周已获得的竞技勋章（用于周上限封顶，跨会话累计） */
    weeklyMedals: number
    /** 本周已获得的竞技专属材料（与勋章共用周预算口径，跨会话累计） */
    weeklyMaterials: number
    /** 本周已兑换的竞技抽卡券（用于周上限封顶，跨会话累计） */
    weeklyTickets: number
    /** 北京时间周一零点起的奖励周期编号 */
    rewardWeek: number
    arenaLevel: number
    runes: string[]
    defenseLoadout: ArenaLoadout | null
    snapshotHash: string | null
    /**
     * **上一次竞技结算**（幂等凭据，存档 v14 起）。
     *
     * 同一个挑战号只结算一次：重放同一挑战号时直接回放这里的结果，
     * 不再跑第二场战斗、不再重复加对战分。
     */
    lastChallenge: ArenaLastChallenge | null
    /** PVE 长线挑战 · 三队天梯（§9.1） */
    ladder: LadderState
  }
  daily: DailyState
  /**
   * **新手引导状态**（存档 v15 起）。
   *
   * ⚠ 只存**进度**，不存任何玩法数值：教学不给资源、不改战力。
   *   完成状态是**账号级**的，不随每日 / 每周 / 赛季 / 队伍重整清除。
   */
  tutorial: TutorialState
  /** 营地经营（存档 v16 起）。规则见 core/systems/camp.ts，队伍重整不重置 */
  camp: CampState
}

/**
 * 上一次竞技结算（存档）。
 *
 * ⚠ 存的是**轻量**结果：战报 `log` 已清空——战斗回放走响应的 `replay` 字段
 *   一次性回传（同 `splitReplay` 的口径），整份战报进存档会把存档撑大几个数量级。
 */
export interface ArenaLastChallenge {
  /** 挑战号（客户端生成，服务端只当去重键） */
  id: string
  /** 对局结果（战报已清空） */
  match: ArenaMatch
  /**
   * 本次产出。
   *
   * ⚠ 这里**内联**一份形状而不引 `core/systems/arena.ts` 的 `ArenaReward`——
   *   `model` 层不许反向依赖 `systems` 层（会成环）。
   *   两边字段同名同型 ⇒ 结构上可互换。
   */
  reward: { medals: number; arenaMaterials: number }
}

/**
 * 日常状态（签到 + 任务）。
 *
 * 任务计数按 `metric:period` 分开存（见 `core/systems/tasks.ts` 的 `counterKey`）：
 * 同一个行为同时计入每日与每周两个口径，但重置边界不同 → 必须分开。
 */
export interface DailyState {
  /** 连续签到天数（断签归零） */
  signInStreak: number
  /** 最后签到的自然日编号（北京时间） */
  lastSignInDay: number
  /** 任务计数：`metric:period` → 累计次数 */
  taskProgress: Record<string, number>
  /** 本周期已领取的任务 id */
  taskClaimed: string[]
  /** 任务计数所属的自然日（北京时间）；与今天不同 → 每日任务重置 */
  taskDay: number
  /** 任务计数所属的自然周（北京时间）；与本周不同 → 周目标重置 */
  taskWeek: number
}

// ─────────────────────────── PVE 长线挑战 · 三队天梯 ───────────────────────────

/**
 * 天梯状态（存档）。
 *
 * ⚠ 段位分本体存在 `arena.tierPoints`（PVE 天梯段位分，与 `arena.pvpPoints`
 *   独立换算，见 plan.md §9.2）；这里只放**天梯专属**的状态。
 */
export interface LadderState {
  /** 三队阵容：3 队 × 6 槽（存英灵 id，null = 空槽） */
  squads: (string | null)[][]
  /**
   * 本周已结算的周编号（北京时间周一零点）。
   *
   * `null` = 还没结算过（**不用 -1**：存档导入的数值校验要求非负）。
   */
  lastSettledWeek: number | null
  /** 本赛季内累计的段位分（赛季结算时按档位发奖后清零） */
  seasonPoints: number
  /** 当前赛季号（1 起；0 = 尚未初始化） */
  season: number
  /** 当前赛季的起始周编号 */
  seasonStartWeek: number
  /** 已获得的赛季称号 id */
  seasonTitles: string[]
  /** 上次活跃时间（毫秒）；用于回流判定 */
  lastActiveAt: number
  /** 上次领取回流奖励的时间（毫秒） */
  lastReturnAt: number
  /** 回流奖励待领（服务端判定后置位，领取时清零） */
  returnPending: boolean
  /** 本次回流的离线天数（0 = 非回流） */
  returnDays: number
}

/** 天梯产出（**只允许竞技专属资源**） */
export interface LadderReward {
  /** 竞技勋章（竞技专属） */
  medals: number
  /** 竞技专属材料（仅用于竞技铭文） */
  arenaMaterials: number
}

/** 一支队伍挑战一个梯队的结果 */
export interface LadderSquadResult {
  /** 队伍序号（0-2） */
  index: number
  /** 敌方梯队 id */
  enemySquadId: string
  /** 敌方梯队名 */
  enemySquadName: string
  /** 是否胜利 */
  win: boolean
  /** 战斗结果（回放与战报都取自这里） */
  result: BattleResult
}

/** 一轮（3 队）的挑战结果 */
export interface LadderRoundResult {
  /** 梯队层号 */
  tierIndex: number
  /** 梯队层名 */
  tierName: string
  /** 三支队伍的结果 */
  squads: LadderSquadResult[]
  /** 胜场数（0-3） */
  wins: number
  /** 本轮获得的段位分 */
  points: number
  /** 本轮产出 */
  reward: LadderReward
}
