/**
 * 卡面图资源登记表（Phase 8b · AI 生图）。
 *
 * 只登记已由 AI 生图产出卡面的英灵 id；未登记的英灵自动回落到程序化 SVG 占位头像。
 * core 是纯逻辑层，不访问文件系统，因此「某张图是否已产出」在构建期登记于此。
 *
 * AI_CARD_IDS 数组由 `tools/artgen/save-results.ts` 依据生成回执自动回写，请勿手工编辑；
 * 其余部分（资源扩展名、路径函数）手工维护，是 core 与流水线共用的唯一口径。
 */

/**
 * AI 卡面资源扩展名。
 *
 * 流水线产物统一为 WebP（体积约为同画质 JPEG 的 1/3），
 * `tools/artgen/transcode.ts` 与 `save-results.ts` 都从这里取扩展名，避免各写一套。
 */
export const AI_CARD_EXT = '.webp'

/** 闸口样板资源。帧序为待机、蓄势、出手、受击，按行优先排列。 */
export const GATE_ART = {
  gate: '/battle/gate.webp',
  party: '/battle/party.webp',
  leap: '/battle/leap.webp',
  foes: '/battle/foes.webp',
  colossus: '/battle/colossus.webp',
} as const

export const GATE_SHOWCASE_STAGE = 31
export const GATE_STAGES = [30, GATE_SHOWCASE_STAGE] as const
export function hasGateScene(stageId?: number): boolean {
  return GATE_STAGES.some(id => id === stageId)
}

export type GateStyle = 'quake' | 'standard' | 'ink' | 'coil' | 'leaf' | 'scroll'

/** 终结技立绘与卡面分开。每张图包含两个独立角色，裁掉中缝，保留原图透明度。 */
const vanguard = '/battle/vanguard.webp'
const tempest = '/battle/tempest.webp'
const wisdom = '/battle/wisdom.webp'
export const GATE_ULTIMATE_ART = {
  quake:    { path: vanguard, x: 10,  width: 738, height: 1016 },
  standard: { path: vanguard, x: 774, width: 752, height: 1016 },
  ink:      { path: tempest,  x: 10,  width: 749, height: 1014 },
  coil:     { path: tempest,  x: 778, width: 748, height: 1014 },
  leaf:     { path: wisdom,   x: 0,   width: 747, height: 1024 },
  scroll:   { path: wisdom,   x: 753, width: 774, height: 1024 },
} satisfies Record<GateStyle, { path: string; x: number; width: number; height: number }>
export type MeleeStyle = 'cleave' | 'thrust' | 'crescent'
export interface GateSprite {
  atlas: Exclude<keyof typeof GATE_ART, 'gate' | 'leap'>
  row: number
  style: GateStyle
  /** 仅有近身动作的造型配置。一次施法里只有对敌直接命中才会接敌。 */
  melee?: MeleeStyle
}
const gateEnemies: Record<string, GateSprite> = {
  boss_wasteland: { atlas: 'colossus', row: 0, style: 'quake' },
  wanderer: { atlas: 'foes', row: 0, style: 'ink' },
  dust_shade: { atlas: 'foes', row: 1, style: 'scroll' },
}
const gateParty: Record<string, GateSprite> = {
  xiangyu: { atlas: 'party', row: 0, style: 'quake', melee: 'cleave' },
  hanxin: { atlas: 'party', row: 1, style: 'standard', melee: 'thrust' },
  libai: { atlas: 'party', row: 2, style: 'ink', melee: 'crescent' },
  tesla: { atlas: 'party', row: 3, style: 'coil' },
  huatuo: { atlas: 'party', row: 4, style: 'leaf' },
  zhangliang: { atlas: 'party', row: 5, style: 'scroll' },
}

type Combatant = import('../model/types.ts').BattleUnitRosterEntry
export function gateSprite(unit: Combatant): GateSprite | undefined {
  return unit.side === 'ally' ? gateParty[unit.defId] : gateEnemies[unit.defId]
}
export function gateFrame(sprite: GateSprite, frame: number) {
  const [w, h, columns] = sprite.atlas === 'colossus' ? [288, 192, 2]
    // 64 × 64 逻辑画布使用 2× 源图，窄屏与特写共用同一套帧。
    : sprite.atlas === 'party' ? [128, 128, 4] : [160, 160, 4]
  return { x: frame % columns * w, y: (sprite.row + Math.floor(frame / columns)) * h, w, h }
}

/** 近战补帧图集，按列依次为压身、腾空、出招、落地。 */
const leapRow: Record<MeleeStyle, number> = { cleave: 0, thrust: 1, crescent: 2 }
export function gateLeapFrame(style: MeleeStyle, frame: number) {
  return { x: frame * 128, y: leapRow[style] * 128, w: 128, h: 128 }
}

/** 已产出 AI 卡面的英灵 id */
export const AI_CARD_IDS: readonly string[] = [
  'alexander',
  'archimedes',
  'aristotle',
  'banchao',
  'banzhao',
  'bianque',
  'bisheng',
  'caesar',
  'cailun',
  'caiwenji',
  'caocao',
  'caodajia',
  'chengjisihan',
  'curie',
  'davinci',
  'direnjie',
  'elizabeth',
  'fankuai',
  'fanli',
  'fuhao',
  'galileo',
  'guoziyi',
  'hanfei',
  'hannibal',
  'hanxin',
  'huangzhong',
  'huatuo',
  'huoqingbing',
  'jeannedarc',
  'libai',
  'libing',
  'liguang',
  'lijing',
  'likui',
  'lishizhen',
  'luban',
  'mayuan',
  'mengtian',
  'nangdengel',
  'napoleon',
  'newton',
  'octave',
  'qijiguang',
  'shangyang',
  'shenkuo',
  'sugeliadi',
  'sunbin',
  'sunwu',
  'suqin',
  'taoyuanming',
  'tesla',
  'tiandan',
  'turing',
  'wangzhaojun',
  'weiqing',
  'wentianxiang',
  'xianfuren',
  'xiangyu',
  'xuanzang',
  'xuxiake',
  'yuanchonghuan',
  'yuchigong',
  'yuefei',
  'zhangfei',
  'zhangheng',
  'zhangliang',
  'zhangqian',
  'zhaoyun',
  'zhenghe',
  'zhouyu',
  'zhugeliang',
  'zuchongzhi',
]

/** 英灵 id 集合，便于 O(1) 查询 */
const AI_CARD_SET = new Set(AI_CARD_IDS)

/**
 * 取英灵立绘路径。
 * @param heroId 英灵 id
 * @returns AI 卡面（WebP）路径；未产出时回落占位头像（SVG）
 */
export function portraitPath(heroId: string): string {
  return AI_CARD_SET.has(heroId)
    ? `/portraits/${heroId}${AI_CARD_EXT}`
    : `/portraits/${heroId}.svg`
}

/**
 * 取敌人立绘路径。
 *
 * 敌人素材按敌人 id 命名（`public/enemies/<id>.svg`），与英灵卡面共用
 * 「路径由 core 给出」的唯一口径（AGENTS.md 铁律 #8）——
 * 表现层不得自行拼接 `/enemies/xxx`。
 *
 * @param defId 敌人**基础定义 id**（名册里的 `defId`，不含 `#序号` 后缀）
 */
export function enemyArtPath(defId: string): string {
  return `/enemies/${defId}.svg`
}

/**
 * 遗物图标资源扩展名。
 *
 * ⚠ 已由程序化 SVG 徽章切换为 **AI 生图 WebP**（`tools/artgen/run-local-icons.ts` 产出）。
 *   - 此前是确定性 SVG 徽章（60 张），只靠「稀有度配色 + 套装几何符号 + 主词条小徽」区分，
 *     **60 件遗物在仓库里长得几乎一样**，玩家认不出哪件是哪件（只能靠解谜反推套装）。
 *   - 现改为 AI 生图：每件遗物按「套装主题 × 器形 × 稀有度」出独立的实物立绘，
 *     认物靠画面本身，不再靠解谜。
 *   - 切换只需改这一处，界面与逻辑都不用动（与英灵卡面同一套路）。
 *
 * 素材由 `npm run art:icons` → `npm run art:icons:run` → `npm run art:icons:publish` 产出，
 * 提示词口径见 `tools/artgen/icon-prompt.ts`（铁律 #45）。
 */
export const RELIC_ICON_EXT = '.webp'

/**
 * 取遗物图标路径。
 *
 * 遗物素材按遗物**基础定义 id** 命名（`public/relics/<defId>.webp`），
 * 与英灵卡面 / 敌人立绘共用「路径由 core 给出」的唯一口径（AGENTS.md 铁律 #8）——
 * 表现层不得自行拼接 `/relics/xxx.webp`。
 *
 * @param defId 遗物定义 id（如 `set_zhanshen_1`）
 */
export function relicIconPath(defId: string): string {
  return `/relics/${defId}${RELIC_ICON_EXT}`
}

/**
 * 资源 / 货币图标资源扩展名。
 *
 * 与卡面（`AI_CARD_EXT`）同走 WebP：体积约为同画质 PNG 的 1/4，
 * 而资源条在每个页面顶部常驻，流量敏感。
 */
export const RESOURCE_ICON_EXT = '.webp'

/**
 * **需要图标的资源 key 全集**（唯一口径）。
 *
 * key 与存档 / 收益包字段一一对应：
 *   - **钱包**：`player.silver` / `player.crystals`；
 *   - **堆叠道具**：`save.items[<道具 id>]`（见 `config/items.ts`）；
 *   - **历史余额（只读）**：`player.shards` / `arena.medals` / `arena.arenaMaterials`。
 *
 * ⚠ **实施修正（资源/背包版本 v10）**：抽卡券 / 英灵印记 / 玩家经验池 /
 *   术式结晶 / 遗物强化石已随钱包收敛而退役，**从本表移除**
 *   （对应素材文件一并删除）。新增 10 个道具 key。
 *
 * ⚠ 这份清单是**生图侧与表现层的共同契约**：
 *   生图工具（`tools/artgen/icon-prompt.ts`）按它产出素材，
 *   单元测试按它断言「每个 key 都有图标文件」——
 *   新增资源却忘了出图，会被测试直接拦下（铁律 #22「配置齐全 ≠ 资源齐全」）。
 */
export const RESOURCE_ICON_KEYS = [
  'silver',
  'crystals',
  'shards',
  'medals',
  'arenaMaterials',
  'expBookSmall',
  'expBookLarge',
  'skillMatGold',
  'skillMatWood',
  'skillMatWater',
  'skillMatFire',
  'skillMatEarth',
  'relicStoneTier1',
  'relicStoneTier2',
  'relicStoneTier3',
] as const

/** 资源 key 类型 */
export type ResourceIconKey = (typeof RESOURCE_ICON_KEYS)[number]

/**
 * 取资源 / 货币图标路径。
 *
 * key 是**数据口径**，不是展示名——表现层拿字段名换图标，
 * 禁止各页面自己拼字符串（AGENTS.md 铁律 #8）。
 *
 * @param key 资源字段名（如 `crystals`）
 */
export function resourceIconPath(key: string): string {
  const filename = key === 'crystals' ? 'rift-crystal' : key
  return `/resources/${filename}${RESOURCE_ICON_EXT}`
}

/**
 * 头像裁取约定（§6.3 战斗演出）。
 *
 * 源区是**正方形**：边长 = `sizeRatio × 图片宽度`，水平居中，
 * 顶端偏移 = `topRatio × 图片高度`。
 * 渲染时用 `Image.naturalWidth/Height` 换算，不写死像素，换图不破。
 *
 * - `hero`：卡面是 3:4 全身图，头部落在图高 8%~32%，
 *   取「图宽 50% 的顶部方块」能把头部放进圆内上半（已抽查 xiangyu / caiwenji 验证）。
 * - `enemy`：敌人占位图底部一条是名字文字条（y 424~512），
 *   取 82% 见方并去掉底条，徽记圆环仍完整。
 */
export const AVATAR_CROP = {
  hero: { sizeRatio: 0.5, topRatio: 0.02 },
  enemy: { sizeRatio: 0.82, topRatio: 0 },
} as const

// ─────────────────────────── 卡包封面 ───────────────────────────

/**
 * 卡包封面资源扩展名。
 *
 * 与卡面 / 遗物图标同走 WebP（体积约为同画质 PNG 的 1/4）。
 */
export const PACK_COVER_EXT = '.webp'

/**
 * 已产出 AI 卡包封面的**卡包 id**。
 *
 * ⚠ 当前为空：卡包封面默认由**程序化 SVG** 绘制（配色与徽记来自
 *   `core/config/packs.ts` 的 `PACK_ART`，不依赖生图管线）。
 *   将来若接入 AI 出图，把卡包 id 追加到这里即可，
 *   表现层无需改动（路径口径仍只有本文件这一处）。
 */
export const AI_PACK_IDS: readonly string[] = []

const AI_PACK_SET = new Set(AI_PACK_IDS)

/**
 * 取卡包封面路径。
 *
 * ⚠ **表现层禁止自行拼接 `/packs/<id>.webp`**（铁律 #8）——
 *   敌人 id 带 `#序号`、卡包 id 与素材名将来可能不同步，
 *   两处各写一套规则必然取错图。
 *
 * @param packId 卡包 id（如 `pack_standard_ten`）
 * @returns 已产出 AI 封面时返回图片路径；否则返回 `''`
 *          （空串 = 走程序化 SVG 封面，由 `PACK_ART` 的配色绘制）
 */
export function packArtPath(packId: string): string {
  return AI_PACK_SET.has(packId) ? `/packs/${packId}${PACK_COVER_EXT}` : ''
}
