/**
 * 卡面编码。
 *
 * 本机出图为 768×1024 PNG，发布为 648×864 WebP。英灵详情页的卡面约 255 CSS px 宽，
 * 点开大图接近整屏，这个宽度在 2.5 倍屏上仍然清晰，同时控制整包体积。
 *
 * `run-local-cards.ts`、`save-results.ts` 与 `transcode.ts` 共用同一个函数。
 */
import sharp from 'sharp'

/** 输出宽度（px）。3:4 源图对应高度 864。 */
export const CARD_WIDTH = 648

/** WebP 有损质量。q82 在 72 张实测中肉眼无损（AI 卡面细节多，再低会糊）。 */
export const CARD_QUALITY = 82

/** 编码 effort，取 6（最高）——离线批处理，一次性成本换更小体积。 */
export const CARD_EFFORT = 6

/**
 * 把原始卡面编码为发布用 WebP。
 * @param input 原始图（生成器下载的 JPEG 字节）
 * @returns WebP 字节
 */
export async function encodeCard(input: Buffer): Promise<Buffer> {
  return sharp(input)
    .resize({ width: CARD_WIDTH })
    .webp({ quality: CARD_QUALITY, effort: CARD_EFFORT })
    .toBuffer()
}
