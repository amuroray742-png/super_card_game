/**
 * 卡面图资源登记表（Phase 8b · AI 生图）。
 *
 * 只登记已由 AI 生图产出卡面的英灵 id；未登记的英灵自动回落到程序化 SVG 占位头像。
 * core 是纯逻辑层，不访问文件系统，因此「某张图是否已产出」在构建期登记于此。
 *
 * AI_CARD_IDS 数组由 `tools/artgen/save-results.ts` 依据生成回执自动回写，请勿手工编辑；
 * 其余部分（资源扩展名、路径函数）手工维护，是 core 与流水线共用的唯一口径。
 */

import { dungeonStageById, type DungeonVariantId } from './dungeons.ts'
import { BATTLE, STAGE } from './economy.ts'

/**
 * AI 卡面资源扩展名。
 *
 * 流水线产物统一为 WebP（体积约为同画质 JPEG 的 1/3），
 * `tools/artgen/transcode.ts` 与 `save-results.ts` 都从这里取扩展名，避免各写一套。
 */
export const AI_CARD_EXT = '.webp'
export const MAIL_BANNER = '/mail-pigeon.webp'
export const CAMP_ART = '/expedition-pass.webp'
/** 首登与引导回看使用同一份本地样片，不依赖可灵的临时链接。 */
export const OPENING_VIDEO = '/opening/daidan-hero-preview.mp4'
/** 开场用三幅三联画，每幅从左到右是三个独立场景。人物沿用已有卡面。 */
export const OPENING_ART = {
  well: '/opening/well.webp',
  camp: '/opening/camp.webp',
  river: '/opening/river.webp',
} as const
/** 剧情选角，不影响卡池或实际招募结果。 */
export const OPENING_CAST = { surveyor: 'libing', nurse: 'nangdengel', escort: 'xiangyu' } as const

/** 聚落山城，与叠在上面的等大透明图层（建筑、陈设），由 `npm run art:camp` 产出 */
export function campCityArt(look: number): string {
  return `/camp/city_${look}.webp`
}
export function campBuildingArt(buildingId: string, look: number): string {
  return `/camp/${buildingId}_${look}.webp`
}
/** 陈设的单独图标，用在剧情完成弹窗 */
export function campDecorArt(decorId: string): string {
  return `/camp/${decorId}.webp`
}
/** 陈设在聚落里的图层 */
export function campDecorLayer(decorId: string): string {
  return `/camp/${decorId}_layer.webp`
}
/** 居民头像，以其剧情陈设的 id 命名 */
export function campResidentArt(decorId: string): string {
  return `/camp/resident_${decorId}.webp`
}

/** 像素战场资源。基础帧序为待机、蓄势、出手、受击，按行优先排列。 */
export const GATE_ART = {
  arena: '/battle/arena.webp',
  ladder: '/battle/ladder.webp',
  gate: '/battle/gate.webp',
  party: '/battle/party.webp',
  guards: '/battle/guards.webp',
  courts: '/battle/courts.webp',
  guild: '/battle/guild.webp',
  voyagers: '/battle/voyagers.webp',
  leap: '/battle/leap.webp',
  techniques: '/battle/techniques.webp',
  foes: '/battle/foes.webp',
  colossus: '/battle/colossus.webp',
  fracture: '/battle/fracture.webp',
  thunder: '/battle/thunder.webp',
  ravine: '/battle/ravine.webp',
  dunes: '/battle/dunes.webp',
  harbor: '/battle/harbor.webp',
  echoes: '/battle/echoes.webp',
  mirage: '/battle/mirage.webp',
  sovereign: '/battle/sovereign.webp',
  grove: '/battle/grove.webp',
  guardian: '/battle/guardian.webp',
  wilds: '/battle/wilds.webp',
  foundry: '/battle/foundry.webp',
  snowfield: '/battle/snowfield.webp',
  frontier: '/battle/frontier.webp',
  molten: '/battle/molten.webp',
  rime: '/battle/rime.webp',
  reverie: '/battle/reverie.webp',
  chasm: '/battle/chasm.webp',
  phantoms: '/battle/phantoms.webp',
  weaver: '/battle/weaver.webp',
  watcher: '/battle/watcher.webp',
  starfall: '/battle/starfall.webp',
  empyrean: '/battle/empyrean.webp',
  stardust: '/battle/stardust.webp',
} as const

// 场景按关卡选择，独立于敌人的出场顺序和召唤数量。
const battlefields = ['gate', 'dunes', 'harbor', 'ravine', 'grove', 'foundry', 'snowfield', 'reverie', 'chasm', 'starfall'] as const
export type GateLandscape = typeof battlefields[number]
/** 首章使用横向城关画卷，其余章节展示对应像素战场的远景。 */
export function expeditionArt(stageId: number) {
  const landscape = gateLandscape(stageId)
  return !landscape || landscape === 'gate' ? CAMP_ART : GATE_ART[landscape]
}
export const GATE_SHOWCASE_STAGE = STAGE.STAGES_PER_CHAPTER + 1
export const GATE_FIELD_DEMOS = BATTLE.GATE_FIELD_DEMOS.map((demo) => ({
  ...demo, stage: demo.chapter * GATE_SHOWCASE_STAGE - 1,
}))
export const GATE_DEMO_STAGES = [
  STAGE.STAGES_PER_CHAPTER, GATE_SHOWCASE_STAGE, ...GATE_FIELD_DEMOS.map((demo) => demo.stage),
]
export const GATE_BOSS_DEMOS = BATTLE.GATE_BOSS_DEMOS.map((demo) => ({
  ...demo, stage: demo.chapter * GATE_SHOWCASE_STAGE,
}))
export function gateLandscape(stageId?: number): GateLandscape | undefined {
  if (stageId === undefined || !Number.isInteger(stageId) || stageId < 1) return
  const chapter = Math.ceil(stageId / GATE_SHOWCASE_STAGE)
  return battlefields[chapter - 1]
}
// 主线按章节，副本按登记过的变体取景。同一敌人组合可以出现在不同的副本。
const dungeonArt = {
  skillGold: { path: '/battle/dungeons/aurum.webp', tint: '#ffda78', weather: 'glint' },
  skillWood: { path: '/battle/dungeons/canopy.webp', tint: '#96ed98', weather: 'leaf' },
  skillWater: { path: '/battle/dungeons/undertow.webp', tint: '#69e4ff', weather: 'drop' },
  skillFire: { path: '/battle/dungeons/caldera.webp', tint: '#ff925c', weather: 'ember' },
  skillEarth: { path: '/battle/dungeons/mesa.webp', tint: '#ffc282', weather: 'dust' },
  enhanceTier1: { path: '/battle/dungeons/kiln.webp', tint: '#ffb052', weather: 'ember' },
  enhanceTier2: { path: '/battle/dungeons/glacier.webp', tint: '#b2e7ff', weather: 'snow' },
  enhanceTier3: { path: '/battle/dungeons/meteor.webp', tint: '#d4a0ff', weather: 'star' },
  relicZhanTan: { path: '/battle/dungeons/shards.webp', tint: '#ffab7e', weather: 'glint' },
  relicJiYing: { path: '/battle/dungeons/wind.webp', tint: '#78f4ec', weather: 'wind' },
  relicJianBi: { path: '/battle/dungeons/bastion.webp', tint: '#9acbff', weather: 'rain' },
  relicShengXi: { path: '/battle/dungeons/spring.webp', tint: '#ffaacc', weather: 'petal' },
  relicLingDong: { path: '/battle/dungeons/clockwork.webp', tint: '#ffcf79', weather: 'gear' },
  relicJunHeng: { path: '/battle/dungeons/equinox.webp', tint: '#ffebae', weather: 'star' },
} as const satisfies Record<DungeonVariantId, { path: string; tint: string; weather: string }>

export type BattleStageId = number | string
export type DuelField = 'arena' | 'ladder'
export function duelField(id?: BattleStageId): DuelField | undefined {
  return id === 'arena' || id === 'ladder' ? id : undefined
}
export function gateDungeon(stageId?: BattleStageId) {
  if (typeof stageId !== 'string') return
  const stage = dungeonStageById(stageId)
  if (stage) return { ...dungeonArt[stage.variantId], stage }
}
export function hasGateScene(stageId?: BattleStageId): boolean {
  return typeof stageId === 'string' ? !!duelField(stageId) || !!gateDungeon(stageId) : gateLandscape(stageId) !== undefined
}

export type GateStyle = 'quake' | 'standard' | 'ink' | 'coil' | 'leaf' | 'scroll'
const techniqueRows = { dragon: 0, roar: 1, falcon: 2, woodbird: 3, trigram: 4, lute: 5 } as const
/** 新造型单独打包。站姿按名册加载，出招与双人特写按事件选择素材。 */
const signatures = [
  'dune', 'spur', 'quill', 'edict', 'statute', 'reform', 'ox', 'hawkeye',
  'wall', 'banquet', 'night', 'mace', 'pact', 'wealth', 'mirror', 'truce',
  'codex', 'lodestone', 'type', 'paper', 'cosmos', 'pilgrimage', 'bronze', 'elegy',
  'annals', 'academy', 'jade', 'harvest', 'sails', 'heart', 'fortress', 'herbal', 'peaks',
  'orbit', 'manual', 'solar', 'salvo', 'laurel', 'pincer', 'fulcrum', 'banner',
  'lamp', 'cipher', 'volley', 'flood', 'route', 'fleet', 'scope', 'glider',
  'guard', 'fire', 'gravity', 'radium', 'decoy', 'rush', 'senate', 'logic',
  'pulse', 'rampart', 'dialogue',
] as const
export type GateSignature = typeof signatures[number]
export type GateTechnique = keyof typeof techniqueRows | GateSignature
export function isSignature(key: GateTechnique): key is GateSignature {
  return !Object.hasOwn(techniqueRows, key)
}
const signatureArt = Object.fromEntries(signatures.map(key =>
  [key, { path: `/battle/skills/${key}.webp`, x: 0, width: 576, height: 768 }],
)) as Record<GateSignature, { path: string; x: number; width: number; height: number }>

/** 终结技立绘独立于卡面。早期双人图集按裁切框取图，新立绘按角色加载。 */
const vanguard = '/battle/vanguard.webp'
const tempest = '/battle/tempest.webp'
const wisdom = '/battle/wisdom.webp'
const fury = '/battle/fury.webp'
const wings = '/battle/wings.webp'
const harmony = '/battle/harmony.webp'
export const GATE_ULTIMATE_ART = {
  ...signatureArt,
  quake:    { path: vanguard, x: 10,  width: 738, height: 1016 },
  standard: { path: vanguard, x: 774, width: 752, height: 1016 },
  ink:      { path: tempest,  x: 10,  width: 749, height: 1014 },
  coil:     { path: tempest,  x: 778, width: 748, height: 1014 },
  leaf:     { path: wisdom,   x: 0,   width: 747, height: 1024 },
  scroll:   { path: wisdom,   x: 753, width: 774, height: 1024 },
  dragon:   { path: fury,    x: 0,   width: 768, height: 1024 },
  roar:     { path: fury,    x: 778, width: 758, height: 1024 },
  falcon:   { path: wings,   x: 0,   width: 760, height: 1024 },
  woodbird: { path: wings,   x: 766, width: 770, height: 1024 },
  trigram:  { path: harmony, x: 0,   width: 766, height: 1024 },
  lute:     { path: harmony, x: 770, width: 766, height: 1024 },
} satisfies Record<GateStyle | GateTechnique, { path: string; x: number; width: number; height: number }>
/** 脸在专属立绘里的横向位置，三人合击特写按它把脸摆到窄框正中 */
export const GATE_FACE_X: Partial<Record<GateStyle | GateTechnique, number>> = {
  banquet: 0.62, scroll: 0.36, quake: 0.69,
  fire: 0.6, trigram: 0.57, edict: 0.55,
  dune: 0.48, falcon: 0.58, rush: 0.61,
  dragon: 0.66, roar: 0.53, hawkeye: 0.33,
  dialogue: 0.65, logic: 0.63, solar: 0.42,
  cosmos: 0.71, lodestone: 0.54, orbit: 0.63,
}
export type MeleeStyle = 'cleave' | 'thrust' | 'crescent'
export interface GateSprite {
  atlas: Exclude<keyof typeof GATE_ART, GateLandscape | 'leap' | 'techniques' | 'fracture'>
  row: number
  style: GateStyle
  /** 仅有近身动作的造型配置。一次施法里只有对敌直接命中才会接敌。 */
  melee?: MeleeStyle
  /** 普攻近战、终结技在阵位施放。 */
  rangedUltimate?: boolean
  /** 同一动作底稿的服装色相差，按参战名册在载入时应用一次。 */
  hue?: number
  projectile?: 'arrow' | 'gear'
  /** 有专属立绘的造型按图集裁切，其余造型使用自己的完整卡面。 */
  splash?: keyof typeof GATE_ULTIMATE_ART
  leapSheet?: boolean
}
const gateEnemies: Record<string, GateSprite> = {
  boss_wasteland: { atlas: 'colossus', row: 0, style: 'quake' },
  boss_storm: { atlas: 'thunder', row: 0, style: 'coil' },
  boss_grove: { atlas: 'guardian', row: 0, style: 'leaf' },
  boss_magma: { atlas: 'molten', row: 0, style: 'quake' },
  boss_frost: { atlas: 'rime', row: 0, style: 'coil' },
  boss_dream: { atlas: 'weaver', row: 0, style: 'leaf' },
  boss_star: { atlas: 'empyrean', row: 0, style: 'quake' },
  star_shard: { atlas: 'stardust', row: 0, style: 'coil' },
  void_mirror: { atlas: 'stardust', row: 1, style: 'scroll' },
  boss_abyss: { atlas: 'watcher', row: 0, style: 'coil' },
  dream_weaver: { atlas: 'phantoms', row: 0, style: 'leaf' },
  illusion: { atlas: 'phantoms', row: 1, style: 'ink' },
  abyss_lurker: { atlas: 'phantoms', row: 2, style: 'quake' },
  void_echo: { atlas: 'phantoms', row: 3, style: 'coil' },
  magma_hound: { atlas: 'frontier', row: 0, style: 'quake' },
  forge_sprite: { atlas: 'frontier', row: 1, style: 'coil' },
  frost_wraith: { atlas: 'frontier', row: 2, style: 'ink' },
  ice_guard: { atlas: 'frontier', row: 3, style: 'quake' },
  spark_wisp: { atlas: 'wilds', row: 0, style: 'coil' },
  storm_golem: { atlas: 'wilds', row: 1, style: 'quake' },
  thorn_beast: { atlas: 'wilds', row: 2, style: 'leaf' },
  spore_drake: { atlas: 'wilds', row: 3, style: 'ink' },
  boss_mirage: { atlas: 'mirage', row: 0, style: 'scroll' },
  boss_tide: { atlas: 'sovereign', row: 0, style: 'coil' },
  sand_mirage: { atlas: 'echoes', row: 0, style: 'scroll' },
  burrower: { atlas: 'echoes', row: 1, style: 'quake' },
  tide_construct: { atlas: 'echoes', row: 2, style: 'coil' },
  brine_wisp: { atlas: 'echoes', row: 3, style: 'ink' },
  wanderer: { atlas: 'foes', row: 0, style: 'ink' },
  dust_shade: { atlas: 'foes', row: 1, style: 'scroll' },
}
function figure(
  atlas: 'guards' | 'courts' | 'guild' | 'voyagers' | 'party', row: number, style: GateStyle,
  hue = 0, action?: MeleeStyle | GateSprite['projectile'],
): GateSprite {
  const base = { atlas, row, style, hue }
  return action === 'arrow' || action === 'gear' ? { ...base, projectile: action } : { ...base, melee: action }
}

/** 动作取自造型配置，与定位、槽位独立。同一套帧可以给同类装束使用。 */
const gateParty: Record<string, GateSprite & { splash: keyof typeof GATE_ULTIMATE_ART }> = {
  xiangyu: { atlas: 'party', row: 0, style: 'quake', melee: 'cleave', splash: 'quake', leapSheet: true },
  hanxin: { atlas: 'party', row: 1, style: 'standard', melee: 'thrust', splash: 'standard', leapSheet: true },
  libai: { atlas: 'party', row: 2, style: 'ink', melee: 'crescent', splash: 'ink', leapSheet: true },
  tesla: { atlas: 'party', row: 3, style: 'coil', splash: 'coil' },
  huatuo: { atlas: 'party', row: 4, style: 'leaf', splash: 'leaf' },
  zhangliang: { atlas: 'party', row: 5, style: 'scroll', splash: 'scroll' },
  turing: { ...figure('party', 3, 'coil', -155, 'gear'), splash: 'cipher' },

  zhaoyun: { ...figure('guards', 0, 'standard', 0, 'thrust'), splash: 'dragon' },
  huoqingbing: { ...figure('guards', 0, 'ink', 135, 'thrust'), splash: 'rush' },
  yuefei: { ...figure('guards', 1, 'standard', -17, 'thrust'), splash: 'rampart' },
  zhangfei: { ...figure('guards', 1, 'quake', 0, 'thrust'), splash: 'roar' },
  mengtian: { ...figure('guards', 1, 'standard', 28, 'thrust'), splash: 'wall' },
  fankuai: { ...figure('guards', 2, 'quake', 0, 'cleave'), splash: 'banquet' },
  yuchigong: { ...figure('guards', 2, 'quake', 95, 'cleave'), splash: 'mace' },
  weiqing: { ...figure('guards', 3, 'standard', 0, 'cleave'), splash: 'dune' },
  mayuan: { ...figure('guards', 3, 'quake', -152, 'cleave'), splash: 'spur' },
  lijing: { ...figure('guards', 3, 'ink', 155, 'cleave'), splash: 'night' },
  guoziyi: { ...figure('guards', 3, 'standard', 99, 'cleave'), splash: 'truce' },
  qijiguang: { ...figure('guards', 3, 'standard', -178, 'cleave'), splash: 'guard' },
  tiandan: { ...figure('guards', 3, 'quake', -165, 'cleave'), splash: 'ox' },
  fuhao: { ...figure('guards', 4, 'quake', 0, 'cleave'), splash: 'bronze' },
  chengjisihan: { ...figure('guards', 5, 'standard', -15, 'arrow'), splash: 'volley' },
  liguang: { ...figure('guards', 5, 'ink', 0, 'arrow'), splash: 'falcon' },
  huangzhong: { ...figure('guards', 5, 'standard', 19, 'arrow'), splash: 'hawkeye' },

  zhugeliang: { ...figure('courts', 0, 'scroll'), splash: 'trigram' },
  zhouyu: { ...figure('courts', 0, 'ink', -45), splash: 'fire' },
  direnjie: { ...figure('courts', 1, 'scroll'), splash: 'mirror' },
  zhenghe: { ...figure('courts', 1, 'standard', -138), splash: 'sails' },
  yuanchonghuan: { ...figure('courts', 1, 'quake', 25), splash: 'fortress' },
  cailun: { ...figure('courts', 1, 'ink', -67), splash: 'paper' },
  caocao: { ...figure('courts', 2, 'standard'), splash: 'edict' },
  hanfei: { ...figure('courts', 2, 'scroll', -54), splash: 'statute' },
  shangyang: { ...figure('courts', 2, 'standard', 80), splash: 'reform' },
  sunwu: { ...figure('courts', 2, 'standard', -112), splash: 'manual' },
  sunbin: { ...figure('courts', 2, 'scroll', 120), splash: 'decoy' },
  banzhao: { ...figure('courts', 3, 'leaf'), splash: 'annals' },
  xuanwenjun: { ...figure('courts', 3, 'leaf', 57), splash: 'academy' },
  xianfuren: { ...figure('courts', 3, 'leaf', -95), splash: 'jade' },
  wangzhaojun: { ...figure('courts', 4, 'leaf'), splash: 'lute' },
  caiwenji: { ...figure('courts', 4, 'scroll', -86), splash: 'elegy' },
  suqin: { ...figure('courts', 5, 'scroll'), splash: 'pact' },
  libing: { ...figure('courts', 5, 'standard', 42), splash: 'flood' },
  banchao: { ...figure('courts', 5, 'scroll', 69), splash: 'quill' },
  xuxiake: { ...figure('courts', 5, 'standard', -66), splash: 'peaks' },
  fanli: { ...figure('courts', 5, 'leaf', -134), splash: 'wealth' },

  luban: { ...figure('guild', 0, 'coil', 0, 'gear'), splash: 'woodbird' },
  bisheng: { ...figure('guild', 0, 'ink', -37), splash: 'type' },
  likui: { ...figure('guild', 0, 'leaf', 145), splash: 'codex' },
  zhangheng: { ...figure('guild', 1, 'scroll', 0, 'gear'), splash: 'cosmos' },
  zuchongzhi: { ...figure('guild', 1, 'coil', 49, 'gear'), splash: 'orbit' },
  shenkuo: { ...figure('guild', 1, 'scroll', -51, 'gear'), splash: 'lodestone' },
  zhangqian: { ...figure('guild', 1, 'leaf', -95), splash: 'route' },
  bianque: { ...figure('guild', 2, 'leaf'), splash: 'pulse' },
  lishizhen: { ...figure('guild', 2, 'leaf', 55), splash: 'herbal' },
  taoyuanming: { ...figure('guild', 2, 'leaf', -83), splash: 'harvest' },
  wentianxiang: { ...figure('guild', 2, 'standard', 154), splash: 'heart' },
  xuanzang: { ...figure('guild', 3, 'leaf'), splash: 'pilgrimage' },
  nangdengel: { ...figure('guild', 4, 'leaf'), splash: 'lamp' },
  curie: { ...figure('guild', 4, 'coil', -53), splash: 'radium' },
  davinci: { ...figure('guild', 5, 'coil', 0, 'gear'), splash: 'glider' },
  galileo: { ...figure('guild', 5, 'scroll', -95), splash: 'scope' },
  newton: { ...figure('guild', 5, 'coil', -49), splash: 'gravity' },

  alexander: { ...figure('voyagers', 0, 'standard', 0, 'thrust'), splash: 'solar' },
  caesar: { ...figure('voyagers', 1, 'standard', 0, 'cleave'), splash: 'laurel' },
  hannibal: { ...figure('voyagers', 1, 'quake', -37, 'cleave'), splash: 'pincer' },
  archimedes: { ...figure('voyagers', 2, 'coil', 0, 'gear'), splash: 'fulcrum' },
  aristotle: { ...figure('voyagers', 2, 'scroll', 133), splash: 'logic' },
  sugeliadi: { ...figure('voyagers', 2, 'scroll', -88), splash: 'dialogue' },
  octave: { ...figure('voyagers', 2, 'standard', 51), splash: 'senate' },
  jeannedarc: { ...figure('voyagers', 3, 'leaf'), splash: 'banner' },
  napoleon: { ...figure('voyagers', 4, 'quake'), splash: 'salvo' },
  elizabeth: { ...figure('voyagers', 5, 'standard'), splash: 'fleet' },
}

type Combatant = import('../model/types.ts').BattleUnitRosterEntry
export function gateSprite(unit: Pick<Combatant, 'side' | 'defId' | 'mirror'>): GateSprite | undefined {
  return unit.side === 'ally' || unit.mirror ? gateParty[unit.defId] : gateEnemies[unit.defId]
}
export function gateUltimateArt(defId: string) {
  const key = gateParty[defId]?.splash
  return key ? GATE_ULTIMATE_ART[key] : { path: portraitPath(defId) }
}
export function gateTechnique(sprite: GateSprite): GateTechnique | undefined {
  const key = sprite.splash
  return key && (Object.hasOwn(techniqueRows, key) || Object.hasOwn(signatureArt, key))
    ? key as GateTechnique : undefined
}
/** 每名英灵各一条独立的落地、起势和两帧待机，使用动作图集的同一格宽。 */
export function gateStancePath(key: GateStyle | GateTechnique) {
  return `/battle/skills/${key}-stance.webp`
}
export function gateStanceFrame(frame: number) {
  return { x: frame * 128, y: 0, w: 128, h: 128 }
}
/** 普攻专用图集只随本场实际出手载入。未配置者使用本人的起势帧和对应武器轨迹。 */
const attackStrips = {
  quake: 'cleave', standard: 'thrust', ink: 'crescent', dragon: 'lance', roar: 'serpent', falcon: 'arrow',
  coil: 'arc', leaf: 'vial', trigram: 'fan', woodbird: 'bird', lute: 'music', salvo: 'pistol',
} as const satisfies Partial<Record<GateStyle | GateTechnique, string>>
export type GateWeapon = typeof attackStrips[keyof typeof attackStrips] | 'gear' | 'seal'
const sharedWeapons: Partial<Record<GateStyle | GateTechnique, GateWeapon>> = {
  fire: 'fan', elegy: 'music', pulse: 'vial', herbal: 'vial', glider: 'bird', radium: 'arc',
  gravity: 'arc', type: 'gear', fortress: 'pistol', fleet: 'pistol',
}
export function gateWeapon(sprite: GateSprite): { kind: GateWeapon; path?: string } | undefined {
  const key = sprite.splash
  if (!key) return
  if (Object.hasOwn(attackStrips, key)) {
    return { kind: attackStrips[key as keyof typeof attackStrips], path: `/battle/attacks/${key}.webp` }
  }
  return { kind: sprite.melee ?? sharedWeapons[key] ?? sprite.projectile ?? 'seal' }
}
export const gateAttackFrame = gateStanceFrame
export const WEAPON_DEMOS = [
  { key: 'blades', name: '跳斩与追射', ids: ['xiangyu', 'zhaoyun', 'zhangfei', 'libai', 'hanxin', 'liguang'] },
  { key: 'ranged', name: '机关与术法', ids: ['napoleon', 'luban', 'tesla', 'zhugeliang', 'wangzhaojun', 'huatuo'] },
] as const
/** 每队凑齐两组群英合击，依次在第二、第三回合放出 */
export const TRIO_DEMOS = [
  { key: 'feast', ids: ['fankuai', 'caocao', 'xiangyu', 'zhangliang', 'zhouyu', 'zhugeliang'] },
  { key: 'steppe', ids: ['zhaoyun', 'zhangfei', 'weiqing', 'huoqingbing', 'huangzhong', 'liguang'] },
  { key: 'sages', ids: ['alexander', 'aristotle', 'zhangheng', 'sugeliadi', 'shenkuo', 'zuchongzhi'] },
] as const
/** 侧身、举手、面向玩家致意。只在胜利时载入。 */
export function gateVictoryPath(key: GateStyle | GateTechnique) {
  return `/battle/victory/${key}.webp`
}
export function gateVictoryFrame(frame: 0 | 1 | 2) {
  return { x: frame * 128, y: 0, w: 128, h: 128 }
}
export function gateMotionPath(key: GateStyle | GateTechnique) {
  return Object.hasOwn(techniqueRows, key) ? GATE_ART.techniques : `/battle/skills/${key}-cast.webp`
}
export function gateTechniqueFrame(key: GateStyle | GateTechnique, frame: number) {
  const row = Object.hasOwn(techniqueRows, key) ? techniqueRows[key as keyof typeof techniqueRows] : 0
  return { x: frame * 128, y: row * 128, w: 128, h: 128 }
}
export function gateFrame(sprite: GateSprite, frame: number) {
  const [w, h, columns] = ['colossus', 'thunder', 'mirage', 'sovereign', 'guardian', 'molten', 'rime', 'weaver', 'watcher', 'empyrean'].includes(sprite.atlas) ? [288, 192, 2]
    // 64 × 64 逻辑画布使用 2× 源图，窄屏与特写共用同一套帧。
    : ['foes', 'echoes', 'wilds', 'frontier', 'phantoms', 'stardust'].includes(sprite.atlas) ? [160, 160, 4] : [128, 128, 4]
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
  'xuanwenjun',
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
  'campGrain',
  'campWood',
  'campRation',
  'campHotMeal',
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
