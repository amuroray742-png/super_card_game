/**
 * 英灵卡面提示词。个体设计集中在 `card-design.ts`，本文件只保管整套共用的画风与构图。
 *
 * 不把英灵姓名写进提示词：模型会顺手把名字画成字，形象也容易滑向现成作品。
 * 本机模型以 true_cfg_scale=1 运行，负面提示词不生效，因此要求尽量写成「应该有什么」。
 */
import type { Rarity } from '../../src/core/model/types.ts'
import { ROSTER } from '../../src/core/config/heroes/roster.ts'
import { CARD_DESIGNS } from './card-design.ts'

/** 画风方案键名 */
export type StyleKey = 'cg' | 'ink' | 'cel'

/** 版式键名：完整卡面（竖版）/ 头像（方形） */
export type FormatKey = 'card' | 'avatar'

/** 风格锁定段（72 张共用）。换画风只改这里。 */
export const STYLE_BLOCK: Record<StyleKey, string> = {
  cg: [
    '国风幻想游戏角色立绘，半写实数字厚涂，成熟的商业插画完成度。',
    '五官精致自然，皮肤过渡柔和，眼睛有清晰高光；衣料和背景用概括、流畅的大笔触，表面干净。',
    '主光从前侧方照亮整张脸，脸是画面里最明亮清楚的部分，眼睛有神；身后再加一道细窄的轮廓光。色彩鲜明而高级，主色不超过三种，明暗对比清楚，带幻想史诗感。',
  ].join(''),
  ink: '国风水墨工笔人物画，线条工整，淡彩设色，以留白和云气构成背景。',
  cel: '精致的动画角色立绘，干净线稿，两段式明暗，色彩通透。',
}

/** 头脸位置要适配 core 的 AVATAR_CROP：正方形头像从这张图的上半部居中裁出。 */
const COMPOSITION: Record<FormatKey, string> = {
  card: [
    '竖版 3:4，半身取景，画面下缘落在大腿中部，头顶上方留少量空间。',
    '人物离镜头较近，头部位于画面正中偏上、头顶接近画面上缘，脸在上方四分之一处；即使低头或抬手，下巴也在画面上半部。脸部完整清楚，手、道具和头发都避开眼睛。',
    '身体有明确的扭转和重心，衣摆与发丝形成一条流动的大弧线。',
    '背景虚化、低对比，留出大片干净的空间，人物轮廓一眼可辨。',
  ].join(''),
  avatar: '方形 1:1 胸像，脸位于画面中央偏上，完整清楚，背景简洁虚化。',
}

/** 稀有度只影响光影和场景层次，人物的完成度一致。 */
const RARITY_LOOK: Record<Rarity, string> = {
  SSR: '光影富有戏剧性，前中后景层次分明，空气里有少量细小光尘。',
  SR: '光影鲜明，中景与远景层次清楚。',
  R: '光线自然，场景简练，一处远景即可。',
  N: '光线柔和，场景简练而有意境。',
}

const CLEAN = [
  '画面里只有这一位成年人物，形象原创。',
  '双手结构自然，每只手五根手指。握兵器的手指完全合拢，紧紧包住杆或柄，手腕顺着小臂方向。道具结构完整合理。',
  '服饰和器物表面只有简单的抽象纹样，画面各处干净，没有文字、印章和水印。',
].join('')

/** 组装单个英灵的卡面提示词 */
export function buildCardPrompt(heroId: string, style: StyleKey = 'cg', format: FormatKey = 'card'): string {
  const entry = ROSTER.find((h) => h.id === heroId)
  const design = CARD_DESIGNS[heroId]
  if (!entry || !design) throw new Error(`缺少卡面设计：${heroId}`)
  const period = entry.region === entry.era ? entry.region : `${entry.region}${entry.era}`

  return [
    STYLE_BLOCK[style],
    `人物：${design.look}。`,
    `服装：${design.outfit}。服饰符合${period}时期的式样。`,
    `动作：${design.action}。`,
    `手中只有一件主要道具：${design.prop}。`,
    `场景：${design.scene}。${RARITY_LOOK[entry.rarity]}`,
    `构图：${COMPOSITION[format]}`,
    CLEAN,
  ].join('\n')
}
