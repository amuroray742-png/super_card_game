/**
 * 新手引导配置：开场三步和分模块引导。新增一条只改这张表，表现层和规则都按表遍历。
 * 气泡只显示 instruction，narrative 只在引导回看页出现。
 */
import type { GameActionType } from '../systems/actions.ts'
import type { OpeningStep, TutorialEventType } from '../model/types.ts'

/** 引导没做完时先拦住的动作。只放做了就收不回来的，其他功能一律不锁。 */
export type RestrictableActionType = Extract<
  GameActionType,
  'relic.decompose' | 'relic.decomposeBatch' | 'relic.decomposeByFilter' | 'rebirth.do'
>

// ─────────────────────────── 模块引导 ───────────────────────────

export const TUTORIAL_MODULE_IDS = [
  'main_idle',
  'team_preset',
  'tactic_prefs',
  'hero_train',
  'hero_star',
  'skill_upgrade',
  'realm_break',
  'dungeon_supply',
  'relic_equip',
  'relic_upgrade',
  'daily_signin',
  'daily_tasks',
  'arena_mirror',
  'ladder',
  'rebirth',
  'camp',
] as const

export type TutorialModuleId = (typeof TUTORIAL_MODULE_IDS)[number]

/** 路由带参数、光有路由名跳不过去的模块，说明参数从哪来（解析在 `guide-entry.ts`） */
export type TutorialModuleEntry =
  /** 第一个已拥有队员的详情页 */
  | { kind: 'firstHero' }
  /** 背包的遗物仓库 */
  | { kind: 'relicWarehouse' }

export interface TutorialModuleDef {
  /** 模块 id（存档里用它记进度） */
  id: TutorialModuleId
  title: string
  /** 叙事句，只在引导回看页显示，30 字以内 */
  narrative: string
  /** 气泡里的一句操作，16 字以内 */
  instruction: string
  /** 目标候选（`data-guide-anchor` 或 `data-testid`），取第一个看得见的 */
  anchors: readonly string[]
  /** 入口路由名 */
  route: string
  entry?: TutorialModuleEntry
  /** 完成这条引导的事件 */
  completeOn: TutorialEventType
  /** 没有对应业务动作的引导，由玩家点「看过了」（`tutorial.ack`）产生这个事件 */
  ack?: 'rebirth.explained'
  /** 做完前先拦住的动作，以及给玩家的解释 */
  lock?: { actions: readonly RestrictableActionType[]; hint: string }
}

export const TUTORIAL_MODULES: readonly TutorialModuleDef[] = [
  {
    id: 'main_idle',
    title: '主线补给',
    narrative: '补给队回来了，第一趟车上有货。你歇着，营地照样攒。',
    instruction: '点这里领取挂机补给',
    anchors: ['idle-claim-all'],
    route: 'expedition',
    completeOn: 'idle.claimed',
  },
  {
    id: 'team_preset',
    title: '编队预设',
    narrative: '换阵是常事，先把现在这套存下来。存好了，换阵时一键切回。',
    instruction: '存下这套阵容，以后一键切回',
    anchors: ['team-preset-save', 'formation-preset-open', 'formation-more'],
    route: 'formation',
    completeOn: 'preset.saved',
  },
  {
    id: 'tactic_prefs',
    title: '战术偏好',
    narrative: '自动战斗也得有人做决断。战术调好，出手才有章法。',
    instruction: '选一种出手方式试试',
    anchors: ['team-tactics'],
    route: 'formation',
    completeOn: 'tactics.set',
  },
  {
    id: 'hero_train',
    title: '队员训练',
    narrative: '新兵上手要时间，训练手册管这个。手册喂下去，等级就往上走。',
    instruction: '用训练手册升级',
    anchors: ['feed-books'],
    route: 'hero',
    completeOn: 'hero.fed',
    entry: { kind: 'firstHero' },
  },
  {
    id: 'hero_star',
    title: '队员升星',
    narrative: '同名碎片是他留下的记录，攒够就能提位次，越高越强。',
    instruction: '碎片够了，升一颗星',
    anchors: ['upgrade-star'],
    route: 'hero',
    completeOn: 'hero.starred',
    entry: { kind: 'firstHero' },
  },
  {
    id: 'skill_upgrade',
    title: '技能升级',
    narrative: '五行材料要落到刀刃上。升一级，战技就重一分。',
    instruction: '材料够了，升一级技能',
    anchors: ['hero-skill-upgrade'],
    route: 'hero',
    completeOn: 'skill.upgraded',
    entry: { kind: 'firstHero' },
  },
  {
    id: 'realm_break',
    title: '训练进阶',
    narrative: '到了门槛，再练就得换一档。进阶一档，上限就更高。',
    instruction: '进阶后才能继续升级',
    anchors: ['break-realm'],
    route: 'hero',
    completeOn: 'hero.realmBroken',
    entry: { kind: 'firstHero' },
  },
  {
    id: 'dungeon_supply',
    title: '补给线',
    narrative: '材料不在营地里，在补给线那头。打通了，它就自己到账。',
    instruction: '打赢这一关就能拿到材料',
    anchors: ['dungeon-challenge-skill', 'dungeon-challenge-relic', 'dungeon-challenge-enhance'],
    route: 'dungeon',
    completeOn: 'dungeon.cleared',
  },
  {
    id: 'relic_equip',
    title: '遗物装备与仓库',
    narrative: '东西有了，得挂到人身上。挂对了，队里的战力才涨。',
    instruction: '打开一件遗物，给队员装上',
    anchors: ['guide-relic-equip-slot', 'relic-open'],
    route: 'forge',
    completeOn: 'relic.equipped',
    lock: {
      actions: ['relic.decompose', 'relic.decomposeBatch', 'relic.decomposeByFilter'],
      hint: '先给队员装上一件遗物，再来分解',
    },
  },
  {
    id: 'relic_upgrade',
    title: '遗物强化',
    narrative: '强化一次贵一次，价目得看明白。等级越高，戴的人越强。',
    instruction: '打开一件遗物，强化一次',
    anchors: ['relic-upgrade', 'relic-open'],
    route: 'relic',
    completeOn: 'relic.upgraded',
    entry: { kind: 'relicWarehouse' },
  },
  {
    id: 'daily_signin',
    title: '每日签到',
    narrative: '每天来一趟，营地记着你的名字。断一天，就从头再记。',
    instruction: '签到领今天的奖励',
    anchors: ['daily-signin'],
    route: 'daily',
    completeOn: 'daily.signed',
  },
  {
    id: 'daily_tasks',
    title: '任务与周目标',
    narrative: '做过的事都记在本子上。做完一项，就能换一份奖。',
    instruction: '有任务完成了，来领奖励',
    anchors: ['task-claim'],
    route: 'daily',
    completeOn: 'task.claimed',
  },
  {
    id: 'arena_mirror',
    title: '竞技场 · 镜像试炼',
    narrative: '想知道自己站得稳不稳，先跟影子打一场。赢一把，段位分往上走。',
    instruction: '和自己的影子打一场',
    anchors: ['arena-challenge'],
    route: 'arena',
    completeOn: 'arena.settled',
  },
  {
    id: 'ladder',
    title: '演武场 · 三队天梯',
    narrative: '三支队伍，一周一轮，轮流上去见真章。段位是打上去的。',
    instruction: '排好队伍，在这里保存',
    anchors: ['ladder-save'],
    route: 'ladder',
    completeOn: 'ladder.squadsSaved',
  },
  {
    id: 'rebirth',
    title: '队伍重整',
    narrative: '重整会清掉一些东西，先看清楚再决定。永久加成，会一直跟着你。',
    instruction: '点开看清会清掉什么',
    anchors: ['legacy-rebirth'],
    route: 'legacy',
    completeOn: 'rebirth.explained',
    ack: 'rebirth.explained',
    lock: { actions: ['rebirth.do'], hint: '先读完说明，点「看过了」再重整' },
  },
  {
    id: 'camp',
    title: '聚落委托',
    narrative: '水到了，活也多了。先看看谁家等着用东西。',
    instruction: '物资够了，交付一份委托',
    anchors: ['camp-deliver-one', 'camp-orders-open'],
    route: 'camp',
    completeOn: 'camp.delivered',
  },
]

/** 模块 id → 定义 */
export const TUTORIAL_MODULE_INDEX: ReadonlyMap<TutorialModuleId, TutorialModuleDef> = new Map(
  TUTORIAL_MODULES.map((m) => [m.id, m]),
)

/** 旧模块 id → 合并后的 id。旧档里任一条做完，合并后的这条也算做完。 */
export const TUTORIAL_MODULE_ALIASES: Readonly<Record<string, TutorialModuleId>> = {
  dungeon_skill: 'dungeon_supply',
  dungeon_relic: 'dungeon_supply',
  dungeon_enhance: 'dungeon_supply',
}

/** 折算成当前的模块 id，不认识的（含已下线的）返回 null */
export function resolveTutorialModuleId(rawId: string): TutorialModuleId | null {
  const id = TUTORIAL_MODULE_ALIASES[rawId] ?? rawId
  return TUTORIAL_MODULE_INDEX.has(id as TutorialModuleId) ? (id as TutorialModuleId) : null
}

// ─────────────────────────── 开场任务「荒原之息」 ───────────────────────────

export interface TutorialOpeningStepDef {
  /** 步骤号（1 = 招募远征队 / 2 = 编队出发 / 3 = 打通营地外沿） */
  step: Exclude<OpeningStep, 0 | 4>
  /** 展示名 */
  title: string
  /** 叙事引子（守夜人口吻，一行，≤ 30 字） */
  narrative: string
  /** 气泡里的一句操作 */
  instruction: string
  /** 引导锚点 */
  anchor: string
  /** 目标路由名 */
  route: string
  /** 完成这一步所需的事件 */
  completeOn: readonly TutorialEventType[]
  /**
   * **这一步是否劫持浏览器「返回」键**（评审 §14 · B10）。
   *
   * ⚠ **只有第 1 步（首次付费前）劫持**：那时候的担忧是「没看懂概率公示就乱花钱」；
   *   第 2–3 步没有对应的风险收益，而返回键劫持是「被困住」的主要来源 ⇒ **放开**。
   *
   * ⚠ **口径写在配置里**：表现层（路由守卫）只读 core 的口径，
   *   **不许自己写 `step === 1`**（铁律 #3）。
   *
   * ⚠ 未登记 = **不劫持**（新增步骤默认更宽松 ⇒ 不会把玩家关住）。
   */
  blocksBackKey?: boolean
  /** 不在目标页时，气泡上的按钮文案 */
  actionLabel: string
}

export const TUTORIAL_OPENING_STEPS: readonly TutorialOpeningStepDef[] = [
  {
    step: 1,
    title: '招募远征队',
    narrative: '城里快断水了。跨越时代的援军守住了车。领队，招募远征队，把闸板送到上游！',
    instruction: '开启十连，招募第一批队员',
    anchor: 'gacha-buy-pack_newbie_ten',
    route: 'gacha',
    completeOn: ['gacha.opened'],
    actionLabel: '前往招募',
    // ⚠ 评审 §14 · B10：**只有这一步劫持返回键**（首次付费前）
    blocksBackKey: true,
  },
  {
    step: 2,
    title: '编队出发',
    narrative: '人到齐了。桥上的援军还在替我们挡着兽潮，趁现在护送闸板出发！',
    instruction: '点「一键编队」排好队伍',
    anchor: 'formation-autofill',
    route: 'formation',
    completeOn: ['team.saved'],
    actionLabel: '前往阵位',
  },
  {
    step: 3,
    title: '打通营地外沿',
    narrative: '渠首那头有东西挡路。先把营地外沿清出来，补给车才敢出营。',
    instruction: '出发，打通第 1 关',
    anchor: 'campaign-challenge',
    route: 'expedition',
    completeOn: ['stage.cleared'],
    actionLabel: '前往远征',
  },
]

/** 步骤号 → 定义 */
export const TUTORIAL_OPENING_STEP_INDEX: ReadonlyMap<number, TutorialOpeningStepDef> = new Map(
  TUTORIAL_OPENING_STEPS.map((s) => [s.step, s]),
)

// ─────────────────────────── 开场门禁 ───────────────────────────

/**
 * 开场期间**始终可达**的路由名（白名单）。
 *
 * ⚠ 口径来源：`plan.md` 行 2589「概率公示、规则帮助、账号与存档恢复入口可以访问，
 *   返回游戏时接续原步骤」+ 细化稿 §5.0「白名单（始终可达）」。
 *
 * | 路由名 | 为什么放行 |
 * |---|---|
 * | `login` | 登录页（公开页） |
 * | `compliance` | 合规与概率公示（**合规硬要求**：概率必须随时可查） |
 * | `settings` | 设置页（账号与存档恢复入口在这里：导出 / 导入 / 退出） |
 * | `guide` | 引导回看页（**不推进进度**，只是查阅） |
 */
export const OPENING_WHITELIST_ROUTES = ['login', 'compliance', 'settings', 'guide'] as const

/**
 * 开场期间**底栏放行**的两个入口（细化稿 §5.0）。
 *
 * ⚠ 远征 = 开场的落点；卡牌 = 收藏页（新手在开场期间能看的页面很少）。
 *   其余入口**灰掉并给一句说明**（不隐藏、不静默拒绝）。
 */
export const OPENING_SAFE_ROUTES = ['expedition', 'temple'] as const
