/**
 * 把存档里已更换的英灵 id 换成现行 id（对照表见 `HERO_ID_ALIASES`）。
 *
 * 放在 `normalizeSave` 入口：服务端读档、导入与客户端离线缓存都经过这里，
 * 其中离线缓存不走迁移链。重复执行结果不变，存档结构也没有变化，所以不升存档版本。
 */
import { HERO_ID_ALIASES } from '../config/heroes/roster.ts'
import type { SaveData } from '../model/types.ts'

/** 裸 id、竞技单位 `a_id` / `e_id`、装备槽 `id#槽位` */
const REF = new RegExp(`^([ae]_)?(${Object.keys(HERO_ID_ALIASES).join('|')})(#\\d+)?$`)

const renameId = (text: string): string =>
  text.replace(REF, (_, side = '', id: string, slot = '') => `${side}${HERO_ID_ALIASES[id]}${slot}`)

function rename<T>(value: T): T {
  if (typeof value === 'string') return renameId(value) as T
  if (Array.isArray(value)) return value.map(rename) as T
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [key, child] of Object.entries(value)) {
    const next = renameId(key)
    const renamed = rename(child)
    // 新旧 id 同时存在时：数量（碎片）相加，其余以现行 id 的内容为准
    if (next !== key && Object.hasOwn(value, next)) {
      const current = (value as Record<string, unknown>)[next]
      if (typeof current === 'number' && typeof renamed === 'number') out[next] = current + renamed
      continue
    }
    if (!Object.hasOwn(out, next)) out[next] = renamed
  }
  return out as T
}

/** 只处理会引用英灵的字段，不遍历遗物仓库；不修改传入的存档。 */
export function renameRetiredHeroes(save: Partial<SaveData>): Partial<SaveData> {
  const out = { ...save }
  if (save.heroes) out.heroes = rename(save.heroes)
  if (save.equipped) out.equipped = rename(save.equipped)
  if (save.team) out.team = rename(save.team)
  if (save.arena) out.arena = rename(save.arena)
  if (save.player?.shards) out.player = { ...save.player, shards: rename(save.player.shards) }
  if (save.gacha?.history) out.gacha = { ...save.gacha, history: rename(save.gacha.history) }
  return out
}
