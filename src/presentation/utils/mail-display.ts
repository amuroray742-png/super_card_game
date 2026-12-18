import { portraitPath, resourceIconPath, type ResourceIconKey } from '../../core/config/art.ts'
import { getHero } from '../../core/config/heroes/index.ts'
import { resourceDesc, resourceName } from '../../core/config/resources.ts'
import { attachments } from '../../core/systems/mail.ts'
import type { RewardBundle } from '../../core/model/types.ts'

export function attachmentInfo(key: string) {
  if (key.startsWith('shard/')) {
    const hero = getHero(key.slice(6))
    return {
      key,
      name: hero.name + ' · ' + resourceName('shards'),
      src: portraitPath(hero.id),
      desc: resourceDesc('shards').replaceAll('**', ''),
    }
  }
  const id = key as ResourceIconKey
  return { key, name: resourceName(id), src: resourceIconPath(id), desc: resourceDesc(id).replaceAll('**', '') }
}
export function mailIcons(rewards: RewardBundle) {
  return attachments(rewards).map(({ key, amount }) => ({ ...attachmentInfo(key), amount }))
}
export const mailNumber = (n: number) => n.toLocaleString('zh-CN')
export const mailDate = (at: number | null) =>
  at === null ? '永久有效' : new Date(at).toLocaleString('zh-CN', { hour12: false })
