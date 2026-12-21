import type { RelicInstance, SaveData } from '../../core/model/types.ts'
import { buildTeamPower } from '../../core/systems/derive.ts'
import { equipRelic, getEquippedRelics, unequipRelic } from '../../core/systems/loadout.ts'
import { heroPower, heroRuntime } from './hero-view.ts'

/** 只在选择队员时试算。客户端镜像未包含仓库里的散件，补入当前这件即可。 */
export function previewRelicFits(save: SaveData, relic: RelicInstance) {
  const bag = save.relics.some((r) => r.uid === relic.uid) ? save.relics : [...save.relics, relic]
  const base = Math.floor(buildTeamPower(save))
  const fits = new Map<string, { before: number; after: number; delta: number; remove: boolean }>()
  let recommended: string | null = null
  let best = 0
  for (const id of Object.keys(save.heroes)) {
    const current = heroRuntime(save, id)
    if (!current) continue
    const slots = getEquippedRelics(save, id)
    const own = slots.findIndex((r) => r?.uid === relic.uid)
    const slot = own >= 0 ? own : slots.indexOf(null)
    if (slot === -1) continue
    const copy = { ...save, relics: bag, equipped: { ...save.equipped } }
    if (own >= 0) unequipRelic(copy, id, own)
    else equipRelic(copy, id, slot, relic.uid)
    const next = heroRuntime(copy, id)
    if (!next) continue
    // 移交另一名队员时还要计入原持有者的战力和套装变化。
    const delta = Math.floor(buildTeamPower(copy)) - base
    fits.set(id, { before: heroPower(current), after: heroPower(next), delta, remove: own >= 0 })
    if (own < 0 && delta > best && save.team.slots.includes(id)) {
      best = delta
      recommended = id
    }
  }
  return { fits, recommended }
}
