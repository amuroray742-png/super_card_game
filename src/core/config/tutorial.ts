/**
 * **新手引导配置表**（细化稿 §4.5 / §6 / §8）。
 *
 * ## 这张表是什么
 *
 * 开场任务「荒原之息」三步 + 20 条分模块强制引导的**纯数据**：
 * 展示名、叙事引子、功能说明、锚点、入口路由、受限项、完成事件。
 *
 * ⚠ **数据驱动**（AGENTS.md 铁律 #3）：新增一条模块教学只加这张表，
 *   不改逻辑代码。系统逻辑一律遍历本表，**禁止硬编码模块 id**。
 *
 * ⚠ **文案只有这一份**（铁律 #4）：叙事引子与功能说明写在表里，
 *   表现层只负责画。同一句话不在别处再写一遍。
 *
 * ## 为什么「受限项」分两栏
 *
 * `restricted` 收**服务端动作类型**——它们能被 core 真正拦住（动作层拒收）。
 * `restrictedUi` 收**纯界面能力**（搜索框、筛选抽屉、批量按钮……）——
 * 它们没有对应动作，只能由表现层置灰。
 *
 * ⚠ 混在一起会写出「把完成教学的那个动作也锁了」的死路
 *   （例：队员训练靠 `hero.feedBooks` 完成，若把它锁了玩家永远学不会）。
 *   ⇒ 两栏分开写，编译期保证 `restricted` 里不会出现 `never` 的动作。
 *
 * ## 术语
 *
 * 一律使用 `artifacts/plan.md` §玩家用语（裂隙结晶 / 队员 / 招募 / 远征 /
 * 主线补给 / 训练手册 / 训练进阶 / 遗物 / 首领 / 远征营地）。
 * 旧称（圣杯结晶 / 召唤 / 英灵 / 推征 / 圣殿）**禁止**出现在本表里。
 */
import type { GameActionType } from '../systems/actions.ts'
import type { OpeningStep, TutorialEventType } from '../model/types.ts'

// ─────────────────────────── 动作限制策略 ───────────────────────────

/**
 * **每个动作类型必须被显式归类**。
 *
 * ⚠ 写成 `satisfies Record<GameActionType, ...>` ⇒ **新增动作类型时编译不过**
 *   （除非显式决定它能不能被教学限制）。这是「受限集合与动作表一致」的编译期护栏。
 *
 * - `never` = 永不被教学限制。含三类：
 *   ① **开场必需动作**（`gacha.openPack` / `campaign.challenge` / `team.setSlot(s)`）
 *      —— 锁了玩家就永远走不完开场；
 *   ② **基础设施动作**（心跳 / 存档 / 兑换码 / 设置……）—— 与教学无关，锁了只会坏体验；
 *   ③ **教学自身的通道**（`tutorial.ack`）—— 锁了玩家就永远确认不了教学。
 * - `restrictable` = 允许被某条模块教学限制。
 */
export const ACTION_RESTRICTION_POLICY = {
  // ── 开场必需：永不受限 ──
  'gacha.openPack': 'never',
  'campaign.challenge': 'never',
  'team.setSlot': 'never',
  'team.setSlots': 'never',
  // ── 基础设施：永不受限 ──
  'idle.tick': 'never',
  'idle.heartbeat': 'never',
  'settings.update': 'never',
  'code.redeem': 'never',
  'legacy.allocateMaterials': 'never',
  'save.create': 'never',
  'save.reset': 'never',
  'save.import': 'never',
  // ── 教学自身的确认通道：永不受限（锁了就是死路）──
  'tutorial.ack': 'never',
  // ── 完成教学自身的动作：永不受限（锁了就是死路）──
  'idle.claimOffline': 'never',
  'hero.feedExp': 'never',
  'hero.feedBooks': 'never',
  'hero.upgradeStar': 'never',
  'hero.upgradeSkill': 'never',
  'hero.breakRealm': 'never',
  'team.savePreset': 'never',
  'team.setTactics': 'never',
  'dungeon.challenge': 'never',
  'relic.equip': 'never',
  'relic.upgrade': 'never',
  'daily.signIn': 'never',
  'daily.claimTask': 'never',
  'arena.settle': 'never',
  'arena.ladderSaveSquads': 'never',
  'arena.ladderClaimReturn': 'never',
  // ── 可被限制 ──
  'idle.setChannel': 'restrictable',
  'team.applyPreset': 'restrictable',
  'team.removePreset': 'restrictable',
  'relic.autoEquip': 'restrictable',
  'relic.decompose': 'restrictable',
  'relic.decomposeBatch': 'restrictable',
  'relic.decomposeByFilter': 'restrictable',
  'relic.upgradeBatch': 'restrictable',
  'rebirth.do': 'restrictable',
  'arena.ladderChallenge': 'restrictable',
  // ── 与教学无关的常规操作：永不受限 ──
  'relic.lock': 'never',
} as const satisfies Record<GameActionType, 'restrictable' | 'never'>

/**
 * 可被教学限制的动作类型（从策略表推出来的，`never` 的动作写进来会编译不过）。
 *
 * ⚠ 用「先映射再取值」的过滤写法：`[K in GameActionType]: Policy[K] extends 'restrictable' ? K : never`
 *   之后再取值 —— 这样 key 的过滤确实**逐键**生效。
 */
export type RestrictableActionType = {
  [K in GameActionType]: (typeof ACTION_RESTRICTION_POLICY)[K] extends 'restrictable' ? K : never
}[GameActionType]

// ─────────────────────────── 表现层受限项 ───────────────────────────

/**
 * **纯界面能力**的受限项（没有对应服务端动作，只能由表现层置灰）。
 *
 * ⚠ id 是**共享词表**（铁律 #4）：表现层按 id 找控件，
 *   不得自己另写一套「哪些入口要锁」的判断。
 */
export type TutorialUiRestriction =
  | 'temple.search'
  | 'temple.filter'
  | 'backpack.filter'
  | 'backpack.use'
  | 'backpack.batchFeed'
  | 'codex.filter'
  | 'codex.switch'
  | 'team.preset.apply'
  | 'team.preset.delete'
  | 'tactic.customEdit'
  | 'dungeon.challenge.locked'
  | 'dungeon.setChannel'
  | 'relic.autoEquip'
  | 'relic.decompose'
  | 'relic.batchUpgrade'
  | 'arena.challenge.extra'
  | 'ladder.challenge'
  | 'rebirth.confirm'

// ─────────────────────────── 模块教学 ───────────────────────────

/** 分模块教学 id */
export const TUTORIAL_MODULE_IDS = [
  'main_idle',
  'temple_roster',
  'team_preset',
  'tactic_prefs',
  'backpack_items',
  'hero_train',
  'hero_star',
  'skill_upgrade',
  'realm_break',
  'dungeon_skill',
  'dungeon_relic',
  'dungeon_enhance',
  'relic_equip',
  'relic_upgrade',
  'daily_signin',
  'daily_tasks',
  'codex',
  'arena_mirror',
  'ladder',
  'rebirth',
] as const

export type TutorialModuleId = (typeof TUTORIAL_MODULE_IDS)[number]

/**
 * **纯查看型事件**（服务端**没有**对应动作的那几种）。
 *
 * ⚠ 这四种事件的完成凭证只能由客户端发一条 `tutorial.ack` 动作上来，
 *   服务端校验目标确实属于玩家后落库（否则刷新即丢）。
 */
export type TutorialAckEventType =
  | 'item.viewed'
  | 'temple.rosterViewed'
  | 'codex.viewed'
  | 'rebirth.explained'

/**
 * 「确认落库」通道的规格（**纯查看型教学专用**）。
 */
export interface TutorialAckDef {
  /**
   * 确认时必须指明的目标（**服务端的校验口径**，不是文案）。
   *
   * - `'hero'`：必须指明一名**已拥有**的队员；
   * - `'item'`：必须指明一件**已拥有**的物资；
   * - `'none'`：不需要目标（服务端只校验前置条件成立）。
   */
  target: 'hero' | 'item' | 'none'
  /** 确认落库时记录的事件类型（写进 `doneBy`，供回看与排障） */
  event: TutorialAckEventType
}

/**
 * **「直达目标」的登记**（只有**带参数的路由**才需要）。
 *
 * ⚠ `/hero/:id` 与 `/relic/:uid` 这类路由**光有路由名跳不过去**
 *   （vue-router 缺必填参数会报错）⇒ 这几条教学要说明「参数从哪来」。
 * ⚠ 表现层按这个字段解析目标（`presentation/utils/guide-entry.ts`）：
 *   **新增模块只加配置、不改逻辑代码**（铁律 #3）。
 */
export type TutorialModuleEntry =
  /** 队员详情页：参数取「第一个已拥有队员」（教学与锚点都在那一页） */
  | { kind: 'firstHero' }
  /** 遗物仓库：背包页的「遗物」分类（仓库走服务端分页） */
  | { kind: 'relicWarehouse' }

export interface TutorialModuleDef {
  /** 模块 id（存档里用它记进度） */
  id: TutorialModuleId
  /** 展示名（「营地名册」这类） */
  title: string
  /** 叙事引子：守夜人 / 营地口吻，一行，≤ 30 字 */
  narrative: string
  /** 功能说明：纯操作指令，一到两句，≤ 60 字 */
  instruction: string
  /**
   * **引导锚点候选表**（元素上的 `data-guide-anchor`，回退 `data-testid`）。
   *
   * ⚠ **为什么是候选表而不是单个 id**：
   *   同一个模块的「下一步该点哪里」会随界面状态变化——
   *   「编队预设」在抽屉关时该点「预设」入口，在抽屉开时该点「保存当前编队」；
   *   「遗物装备」在没打开遗物时该点「打开遗物」，打开后该点「装备到队员」。
   *   ⇒ 表现层按**候选表顺序取第一个能在页面上找到的**（铁律 #4：仍然只有这一份定义）。
   */
  anchors: readonly string[]
  /** 入口路由名（vue-router 的 name） */
  route: string
  /**
   * **直达目标**（可选）：点「未完成的教学」清单里的这一条 ⇒ 去哪（细化稿 §6.6）。
   *
   * ⚠ 默认跳 `route`（静态路由）；**带参数的路由必须登记这里**，
   *   否则跳不过去（vue-router 缺必填参数会抛错）。
   */
  entry?: TutorialModuleEntry
  /** 完成这条教学所需的事件 */
  completeOn: readonly TutorialEventType[]
  /** 教学未完成时受限的**服务端动作** */
  restricted: readonly RestrictableActionType[]
  /** 教学未完成时受限的**纯界面能力** */
  restrictedUi: readonly TutorialUiRestriction[]
  /**
   * 「确认落库」通道；`undefined` = 完成凭证由业务事件给出，不需要确认。
   *
   * ⚠ **纯查看型**教学（打开说明、查看档案、确认已知悉）在服务端**没有对应动作**，
   *   而教学进度必须落库（否则刷新就丢）⇒ 需要这条确认通道。
   */
  ack?: TutorialAckDef
  /**
   * **限制闸门**是否待开。
   *
   * ⚠ 纯查看型教学的完成凭证来自 `tutorial.ack` 动作，
   *   表现层的引导层还没接线时玩家**发不出**这个确认 ⇒
   *   此时锁住玩家就是死路（AGENTS.md 铁律 #22）。
   *   ⇒ 闸门打开前本模块**不施加任何限制**。
   */
  restrictionPending: boolean
}

/**
 * 20 条分模块强制引导。
 *
 * ⚠ 顺序 = `plan.md` §分模块强制引导 表里的顺序，不要随意调整（文档与实现要对得上）。
 */
export const TUTORIAL_MODULES: readonly TutorialModuleDef[] = [
  {
    id: 'main_idle',
    title: '主线补给',
    narrative: '补给队回来了，第一趟车上有货。',
    instruction: '点「全部领取」把运回的物资收下，之后每攒够一趟就能再领一次。',
    anchors: ['idle-claim-all'],
    route: 'expedition',
    completeOn: ['idle.claimed'],
    restricted: ['idle.setChannel'],
    restrictedUi: [],
    restrictionPending: false,
  },
  {
    id: 'temple_roster',
    title: '营地名册',
    narrative: '名册是你自己写的，得认得清上面的人。',
    instruction: '点一名队员查看速览，看他的定位、五行和是否上阵。',
    anchors: ['temple-hero'],
    route: 'temple',
    completeOn: ['temple.rosterViewed'],
    restricted: [],
    restrictedUi: ['temple.search', 'temple.filter'],
    ack: { target: 'hero', event: 'temple.rosterViewed' },
    restrictionPending: false,
  },
  {
    id: 'team_preset',
    title: '编队预设',
    narrative: '换阵是常事，先把现在这套存下来。',
    instruction: '保存一份阵容预设，以后一键切回，不用从头排。',
    anchors: ['team-preset-save', 'formation-preset-open'],
    route: 'formation',
    completeOn: ['preset.saved'],
    restricted: ['team.applyPreset', 'team.removePreset'],
    restrictedUi: ['team.preset.apply', 'team.preset.delete'],
    restrictionPending: false,
  },
  {
    id: 'tactic_prefs',
    title: '战术偏好',
    narrative: '自动战斗也得有人做决断。',
    instruction: '选一名队员，看他有哪些战术可调，决定群攻何时放、要不要留控制技。',
    anchors: ['team-tactics'],
    route: 'formation',
    completeOn: ['tactics.set'],
    restricted: [],
    restrictedUi: ['tactic.customEdit'],
    restrictionPending: false,
  },
  {
    id: 'backpack_items',
    title: '背包物资',
    narrative: '仓库里的东西，各有各的来路。',
    instruction: '点一件物资看它的用途和来源说明，顺着说明就能找到用法或产地。',
    anchors: ['backpack-item'],
    route: 'forge',
    completeOn: ['item.viewed'],
    restricted: [],
    restrictedUi: ['backpack.filter', 'backpack.use'],
    ack: { target: 'item', event: 'item.viewed' },
    restrictionPending: false,
  },
  {
    id: 'hero_train',
    title: '队员训练',
    narrative: '新兵上手要时间，训练手册管这个。',
    instruction: '选一名队员和一本训练手册投进去，确认后手册扣除、队员获得经验。',
    anchors: ['backpack-feed'],
    route: 'forge',
    completeOn: ['hero.fed'],
    restricted: [],
    restrictedUi: ['backpack.batchFeed'],
    restrictionPending: false,
  },
  {
    id: 'hero_star',
    title: '队员升星',
    narrative: '同名碎片是同一个人留下的记录，攒够了就能提他的位次。',
    instruction: '给一名队员升星，确认后扣除同名碎片、星级提高。',
    anchors: ['upgrade-star'],
    route: 'hero',
    entry: { kind: 'firstHero' },
    completeOn: ['hero.starred'],
    restricted: [],
    restrictedUi: [],
    restrictionPending: false,
  },
  {
    id: 'skill_upgrade',
    title: '技能升级',
    narrative: '五行材料要落到刀刃上。',
    instruction: '选一项技能升级，确认后扣除对应材料与银两，技能等级提高。',
    anchors: ['hero-skill-upgrade'],
    route: 'hero',
    entry: { kind: 'firstHero' },
    completeOn: ['skill.upgraded'],
    restricted: [],
    restrictedUi: [],
    restrictionPending: false,
  },
  {
    id: 'realm_break',
    title: '训练进阶',
    narrative: '到了门槛，再练就得换一档。',
    instruction: '确认一次训练进阶，扣除银两，队员进入下一训练阶段，已存的经验同时结算。',
    anchors: ['break-realm'],
    route: 'hero',
    entry: { kind: 'firstHero' },
    completeOn: ['hero.realmBroken'],
    restricted: [],
    restrictedUi: [],
    restrictionPending: false,
  },
  {
    id: 'dungeon_skill',
    title: '技能补给',
    narrative: '五行材料不在这儿，在补给线那头。',
    instruction: '打通一个已解锁的技能补给关卡，对应五行材料就会到账。',
    anchors: ['dungeon-challenge-skill'],
    route: 'dungeon',
    completeOn: ['dungeon.cleared'],
    restricted: [],
    restrictedUi: ['dungeon.challenge.locked', 'dungeon.setChannel'],
    restrictionPending: false,
  },
  {
    id: 'dungeon_relic',
    title: '遗物回收',
    narrative: '废墟里还留着能用的东西，得有人去收。',
    instruction: '打通一个已解锁的遗物回收关卡，回收的遗物就会到账。',
    anchors: ['dungeon-challenge-relic'],
    route: 'dungeon',
    completeOn: ['dungeon.cleared'],
    restricted: [],
    restrictedUi: ['dungeon.challenge.locked', 'dungeon.setChannel'],
    restrictionPending: false,
  },
  {
    id: 'dungeon_enhance',
    title: '强化补给',
    narrative: '强化石来自另一条线。',
    instruction: '打通一个已解锁的强化补给关卡，对应档位的强化石就会到账。',
    anchors: ['dungeon-challenge-enhance'],
    route: 'dungeon',
    completeOn: ['dungeon.cleared'],
    restricted: [],
    restrictedUi: ['dungeon.challenge.locked', 'dungeon.setChannel'],
    restrictionPending: false,
  },
  {
    id: 'relic_equip',
    title: '遗物装备与仓库',
    narrative: '东西有了，得挂到人身上。',
    instruction: '给一名队员装上一件适配的遗物，确认后槽位保存成功。',
    anchors: ['guide-relic-equip-slot', 'relic-open'],
    route: 'forge',
    completeOn: ['relic.equipped'],
    restricted: ['relic.autoEquip', 'relic.decompose', 'relic.decomposeBatch', 'relic.decomposeByFilter'],
    restrictedUi: ['relic.autoEquip', 'relic.decompose'],
    restrictionPending: false,
  },
  {
    id: 'relic_upgrade',
    title: '遗物强化',
    narrative: '强化一次贵一次，价目得看明白。',
    instruction: '确认强化一次，扣除报价里的资源与银两，遗物等级提高。',
    anchors: ['relic-upgrade'],
    route: 'relic',
    entry: { kind: 'relicWarehouse' },
    completeOn: ['relic.upgraded'],
    restricted: ['relic.upgradeBatch'],
    restrictedUi: ['relic.batchUpgrade'],
    restrictionPending: false,
  },
  {
    id: 'daily_signin',
    title: '每日签到',
    narrative: '每天来一趟，营地记着你的名字。',
    instruction: '确认签到，领取当天的签到奖励。',
    anchors: ['daily-signin'],
    route: 'daily',
    completeOn: ['daily.signed'],
    restricted: [],
    restrictedUi: [],
    restrictionPending: false,
  },
  {
    id: 'daily_tasks',
    title: '任务与周目标',
    narrative: '做过的事都记在本子上。',
    instruction: '领取一项已达标的奖励，确认后奖励入账。',
    anchors: ['task-claim'],
    route: 'daily',
    completeOn: ['task.claimed'],
    restricted: [],
    restrictedUi: [],
    restrictionPending: false,
  },
  {
    id: 'codex',
    title: '图鉴',
    narrative: '名册之外，还有一本册子记着见过的人。',
    instruction: '从队员册打开一名已收录队员的档案，看看收录标记和传记入口。',
    anchors: ['codex-hero'],
    route: 'codex',
    completeOn: ['codex.viewed'],
    restricted: [],
    restrictedUi: ['codex.filter', 'codex.switch'],
    ack: { target: 'hero', event: 'codex.viewed' },
    restrictionPending: false,
  },
  {
    id: 'arena_mirror',
    title: '竞技场 · 镜像试炼',
    narrative: '想知道自己站得稳不稳，先跟自己的影子打一场。',
    instruction: '完成一场镜像试炼并查看结算，胜负都算完成。',
    anchors: ['arena-challenge'],
    route: 'arena',
    completeOn: ['arena.settled'],
    restricted: [],
    restrictedUi: ['arena.challenge.extra'],
    restrictionPending: false,
  },
  {
    id: 'ladder',
    title: '演武场 · 三队天梯',
    narrative: '三支队伍，一周一轮，轮流上去见真章。',
    instruction: '保存至少一支合法的天梯阵容，并看完赛制与计分说明。',
    anchors: ['ladder-save'],
    route: 'ladder',
    completeOn: ['ladder.squadsSaved'],
    restricted: ['arena.ladderChallenge'],
    restrictedUi: ['ladder.challenge'],
    restrictionPending: false,
  },
  {
    id: 'rebirth',
    title: '队伍重整',
    narrative: '重整会清掉一些东西，先看清楚再决定。',
    instruction: '查看这次重整的重置项、保留项和预计永久加成，确认你已了解说明。',
    anchors: ['legacy-rebirth'],
    route: 'legacy',
    completeOn: ['rebirth.explained'],
    restricted: ['rebirth.do'],
    restrictedUi: ['rebirth.confirm'],
    ack: { target: 'none', event: 'rebirth.explained' },
    restrictionPending: false,
  },
]

/** 模块 id → 定义 */
export const TUTORIAL_MODULE_INDEX: ReadonlyMap<TutorialModuleId, TutorialModuleDef> = new Map(
  TUTORIAL_MODULES.map((m) => [m.id, m]),
)

// ─────────────────────────── 开场任务「荒原之息」 ───────────────────────────

export interface TutorialOpeningStepDef {
  /** 步骤号（1 = 发出求援 / 2 = 编队出发 / 3 = 打通营地外沿） */
  step: Exclude<OpeningStep, 0 | 4>
  /** 展示名 */
  title: string
  /** 叙事引子（守夜人口吻，一行，≤ 30 字） */
  narrative: string
  /** 功能说明（纯操作指令，≤ 60 字） */
  instruction: string
  /** 引导锚点 */
  anchor: string
  /** 目标路由名 */
  route: string
  /** 完成这一步所需的事件 */
  completeOn: readonly TutorialEventType[]
  /** 引导层说明卡上的「前往」按钮文案（**只有这一份**，表现层不许自己写） */
  actionLabel: string
}

export const TUTORIAL_OPENING_STEPS: readonly TutorialOpeningStepDef[] = [
  {
    step: 1,
    title: '发出求援',
    narrative: '天还没亮，守夜人把领队叫到车旁。闸板装好了。天一亮就得送上去。村里的井只剩最后一点水了。',
    instruction: '用 3,000 裂隙结晶开启「新手招募」十连包。概率与保底规则在同页公示，随时可查。',
    anchor: 'gacha-buy-pack_newbie_ten',
    route: 'gacha',
    completeOn: ['gacha.opened'],
    actionLabel: '前往招募',
  },
  {
    step: 2,
    title: '编队出发',
    narrative: '信号发出去了，回音比预想的快。可闸口那头的东西不会等我们慢慢挑人。',
    instruction: '把已招到的队员放进前排 3 个与后排 3 个共 6 个槽位。前排挡敌、后排支援。',
    anchor: 'formation-autofill',
    route: 'formation',
    completeOn: ['team.saved'],
    actionLabel: '前往阵位',
  },
  {
    step: 3,
    title: '打通营地外沿',
    narrative: '渠首那头有东西挡路。先把营地外沿清出来，补给车才敢出营。',
    instruction: '手动挑战主线第 1 关「营地外沿」。战斗回放可以跳过。',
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
 * ⚠ 远征 = 开场的落点；营地 = 名册（新手在开场期间能看的页面很少）。
 *   其余入口**灰掉并给一句说明**（不隐藏、不静默拒绝）。
 */
export const OPENING_SAFE_ROUTES = ['expedition', 'temple'] as const
