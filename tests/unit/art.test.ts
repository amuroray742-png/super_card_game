/**
 * 美术资源路径与头像裁取约定（§6.3 战斗演出 · AGENTS.md 铁律 #8）。
 *
 * 这些约定是 core 与表现层的**唯一口径**：表现层不得自行拼 `/enemies/xxx`，
 * 也不得自行剥敌人 id 的 `#序号` 后缀。
 */
import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import {
  portraitPath,
  enemyArtPath,
  relicIconPath,
  RELIC_ICON_EXT,
  resourceIconPath,
  RESOURCE_ICON_KEYS,
  AVATAR_CROP,
} from '../../src/core/config/art.ts'
import { RELICS } from '../../src/core/config/relics.ts'
import { HEROES } from '../../src/core/config/heroes/index.ts'
import { assertResourceIconCoverage } from '../../tools/artgen/icon-prompt.ts'
import { CARD_DESIGNS } from '../../tools/artgen/card-design.ts'
import { buildCardPrompt } from '../../tools/artgen/prompt.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

describe('美术路径约定', () => {
  it('每位英灵都有对应的卡面，正式立绘不再附带旧占位图', () => {
    for (const { id } of HEROES) {
      const file = join(ROOT, 'public', portraitPath(id))
      expect(existsSync(file), id).toBe(true)
      if (!file.endsWith('.svg')) expect(existsSync(file.replace(/\.[^.]+$/, '.svg')), id).toBe(false)
    }
  })

  it('卡面统一为 648×864 的 WebP', async () => {
    for (const { id } of HEROES) {
      const { format, width, height } = await sharp(join(ROOT, 'public', portraitPath(id))).metadata()
      expect({ format, width, height }, id).toEqual({ format: 'webp', width: 648, height: 864 })
    }
  })

  it('英灵：已产出 AI 卡面的走 WebP，其余回落 SVG 占位', () => {
    expect(portraitPath('xiangyu')).toBe('/portraits/xiangyu.webp')
    // 未在 AI_CARD_IDS 里的 id 回落占位头像
    expect(portraitPath('__not_a_hero__')).toBe('/portraits/__not_a_hero__.svg')
  })

  it('敌人：按基础定义 id 取占位头像', () => {
    expect(enemyArtPath('boss_abyss')).toBe('/enemies/boss_abyss.svg')
    expect(enemyArtPath('wanderer')).toBe('/enemies/wanderer.svg')
  })
})

describe('卡面设计表', () => {
  it('与名册一一对应，每位英灵有自己的道具、动作与场景', () => {
    expect(Object.keys(CARD_DESIGNS).sort()).toEqual(HEROES.map((h) => h.id).sort())
    for (const field of ['prop', 'action', 'scene'] as const) {
      expect(new Set(Object.values(CARD_DESIGNS).map((d) => d[field])).size, field).toBe(HEROES.length)
    }
  })

  it('提示词不含英灵姓名，避免模型把名字画进图里', () => {
    for (const { id, name } of HEROES) expect(buildCardPrompt(id), id).not.toContain(name)
  })
})

describe('遗物图标约定', () => {
  it('按遗物定义 id 取图标路径', () => {
    expect(relicIconPath('set_zhanshen_1')).toBe('/relics/set_zhanshen_1.webp')
  })

  it('每一件遗物都有对应的图标文件（配置齐全 ≠ 资源齐全）', () => {
    const dir = join(ROOT, 'public/relics')
    const missing = RELICS.filter((r) => !existsSync(join(dir, `${r.id}${RELIC_ICON_EXT}`)))
    expect(missing.map((r) => r.id)).toEqual([])
  })

  it('图标是有效的 WebP，尺寸覆盖 3x 高刷屏（≥128px）', async () => {
    const dir = join(ROOT, 'public/relics')
    for (const relic of RELICS) {
      const meta = await sharp(join(dir, `${relic.id}${RELIC_ICON_EXT}`)).metadata()
      expect(meta.format, `${relic.id} 格式`).toBe('webp')
      expect(meta.width, `${relic.id} 宽度`).toBeGreaterThanOrEqual(128)
      expect(meta.height, `${relic.id} 高度`).toBeGreaterThanOrEqual(128)
    }
  })
})

describe('资源图标约定', () => {
  it('按资源 key 取图标路径', () => {
    expect(resourceIconPath('crystals')).toBe('/resources/rift-crystal.webp')
    // ⚠ 资源/背包版本 v10：术式结晶退役 → 改用新的堆叠道具 key
    expect(resourceIconPath('skillMatGold')).toBe('/resources/skillMatGold.webp')
  })

  it('每一个资源 key 都有对应的图标文件（配置齐全 ≠ 资源齐全）', () => {
    const missing = RESOURCE_ICON_KEYS.filter((k) => !existsSync(join(ROOT, 'public', resourceIconPath(k).slice(1))))
    expect(missing).toEqual([])
  })

  it('图标是有效的 WebP，尺寸覆盖 3x 高刷屏（≥128px）', async () => {
    for (const key of RESOURCE_ICON_KEYS) {
      const meta = await sharp(join(ROOT, 'public', resourceIconPath(key).slice(1))).metadata()
      expect(meta.format, `${key} 格式`).toBe('webp')
      expect(meta.width, `${key} 宽度`).toBeGreaterThanOrEqual(128)
      expect(meta.height, `${key} 高度`).toBeGreaterThanOrEqual(128)
    }
  })

  it('生图侧清单与 core 的资源 key 完全一致（两侧各写一套就对不上）', () => {
    expect(() => assertResourceIconCoverage()).not.toThrow()
  })
})

describe('头像裁取约定', () => {
  it('比例取值合法（0,1] 且顶偏不越过图底', () => {
    for (const crop of [AVATAR_CROP.hero, AVATAR_CROP.enemy]) {
      expect(crop.sizeRatio).toBeGreaterThan(0)
      expect(crop.sizeRatio).toBeLessThanOrEqual(1)
      expect(crop.topRatio).toBeGreaterThanOrEqual(0)
      expect(crop.topRatio).toBeLessThan(1)
    }
  })

  it('源区是正方形：边长按图宽算，纵向偏移不越界', () => {
    // 英灵卡面 3:4（648×864）：头部在图高 8%~32%，取景区必须罩住这一段
    const hero = AVATAR_CROP.hero
    const heroSide = 648 * hero.sizeRatio
    const heroTop = 864 * hero.topRatio
    expect(heroTop).toBeLessThan(864 * 0.08)
    expect(heroTop + heroSide).toBeGreaterThan(864 * 0.32)
    expect(heroTop + heroSide).toBeLessThanOrEqual(864)

    // 敌人占位图 512×512：徽记中心在 y=250，底部名字条从 y=424 开始
    const enemy = AVATAR_CROP.enemy
    const enemySide = 512 * enemy.sizeRatio
    expect(enemySide).toBeGreaterThan(250)
    expect(enemySide).toBeLessThanOrEqual(424)
  })
})
