import type { BattleTimeline } from './battle-timeline.ts'

/** 裁取播放区间，完整战报仍供血量、蓄力和镜头投影使用。 */
export function ultimateClip(timeline: BattleTimeline, actorId: string) {
  const events = timeline.events
  const index = events.findIndex((e) => e.entry.actorId === actorId && e.entry.charge?.spent)
  if (index < 0) return null
  const event = events[index]
  const next = events.slice(index + 1).find((e) => ['skill', 'end', 'round'].includes(e.entry.kind))
  return {
    start: Math.max(0, event.at - 80),
    end: Math.min(timeline.duration, (next?.at ?? timeline.duration) - 1),
    name: event.entry.skill?.name,
  }
}
