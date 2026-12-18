import { HEROES } from '../config/heroes/index.ts'
import { ITEM_IDS, type ItemId } from '../config/items.ts'
import { MAIL } from '../config/economy.ts'
import type { RewardBundle, SaveData } from '../model/types.ts'

export const MAIL_SCOPES = { existing: '全服已有玩家', future: '全服含新玩家', player: '指定玩家' } as const
export type MailDraft = {
  title: string
  body: string
  scope: keyof typeof MAIL_SCOPES
  targetId: number | null
  days: (typeof MAIL.DAYS)[number]
  rewards: RewardBundle
}
export type MailStats = { delivered: number; read: number; claimed: number; pending: number; expired: number }
export interface MailBatch {
  id: number
  revision: number
  draft: MailDraft
  operator: string
  updatedAt: number
  sentAt: number | null
  expiresAt: number | null
  targetName: string | null
  stats: MailStats
}
export interface AdminPlayer {
  id: number
  username: string
  stage: number | null
  createdAt: number
  lastLogin: number | null
}
export interface AdminSnapshot {
  registered: number
  active: number
  saves: number
  batches: MailBatch[]
  audit: { id: number; operator: string; at: number; event: string; batchId: number | null; detail: string }[]
}
export interface MailPreview {
  batch: MailBatch
  count: number
  target: AdminPlayer | null
  confirmation: string
}
export type MailEdit = { id: number | null; revision: number; draft: MailDraft }
export type MailConfirmation = { id: number; confirmation: string }
export type MailAttachment = { key: string; amount: number }
export interface Letter {
  id: number
  title: string
  body: string
  rewards: RewardBundle
  sentAt: number
  deliveredAt: number
  expiresAt: number | null
  readAt: number | null
  claimedAt: number | null
}
export interface Inbox {
  now: number
  claimVersion: number
  letters: Letter[]
}
export interface MailBadge {
  pending: number
  claimVersion: number
}
export type MailOperation = { type: 'read' | 'delete'; id: number } | { type: 'clean' }
export interface MailReceipt {
  ids: number[]
  rewards: RewardBundle
  balances: Record<string, number>
}

export function mailState(letter: Letter, now: number) {
  if (letter.claimedAt !== null) return 'claimed'
  if (letter.expiresAt !== null && letter.expiresAt <= now) return 'expired'
  return attachments(letter.rewards).length ? 'pending' : 'announcement'
}
export function mailVisible(letter: Letter, now: number) {
  if (letter.claimedAt !== null) return now < letter.claimedAt + MAIL.CLAIMED_DAYS * MAIL.DAY_MS
  return letter.expiresAt === null || now < letter.expiresAt + MAIL.EXPIRED_DAYS * MAIL.DAY_MS
}
export function canCleanMail(letter: Letter, now: number) {
  if (mailState(letter, now) === 'pending') return false
  return letter.readAt !== null || attachments(letter.rewards).length > 0
}
export const MAIL_KEYS = ['silver', 'crystals', ...ITEM_IDS, ...HEROES.map((h) => 'shard/' + h.id)]
export function attachments(rewards: RewardBundle): MailAttachment[] {
  const result: MailAttachment[] = []
  for (const key of ['silver', 'crystals'] as const)
    if (rewards[key] !== undefined) result.push({ key, amount: rewards[key] })
  for (const [key, amount] of Object.entries(rewards.items ?? {})) result.push({ key, amount })
  for (const [id, amount] of Object.entries(rewards.shards ?? {})) result.push({ key: 'shard/' + id, amount })
  return result
}
export function mailRewards(parts: MailAttachment[]): RewardBundle {
  const result: RewardBundle = {}
  for (const { key, amount } of parts) {
    if (key === 'silver' || key === 'crystals') result[key] = (result[key] ?? 0) + amount
    else if (key.startsWith('shard/')) {
      const id = key.slice(6)
      result.shards ??= {}
      result.shards[id] = (result.shards[id] ?? 0) + amount
    } else {
      const id = key as ItemId
      result.items ??= {}
      result.items[id] = (result.items[id] ?? 0) + amount
    }
  }
  return result
}
export function mailBalance(save: Pick<SaveData, 'player' | 'items'>, key: string): number {
  if (key === 'silver' || key === 'crystals') return save.player[key]
  return key.startsWith('shard/') ? (save.player.shards[key.slice(6)] ?? 0) : (save.items[key as ItemId] ?? 0)
}
export function positiveId(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0
}
function record(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === 'object' && !Array.isArray(x)
}
export function validMailRewards(value: unknown): value is RewardBundle {
  if (!record(value)) return false
  return Object.entries(value).every(([key, v]) => {
    if (key === 'silver' || key === 'crystals') return positiveId(v)
    if ((key !== 'items' && key !== 'shards') || !record(v)) return false
    return Object.entries(v).every(
      ([id, n]) =>
        positiveId(n) && (key === 'items' ? ITEM_IDS.some((k) => k === id) : HEROES.some((h) => h.id === id)),
    )
  })
}
export function parseDraft(x: unknown): MailDraft | null {
  if (
    !record(x) ||
    typeof x.title !== 'string' ||
    typeof x.body !== 'string' ||
    !x.title.trim() ||
    !x.body.trim() ||
    x.title.length > MAIL.TITLE_MAX ||
    x.body.length > MAIL.BODY_MAX ||
    !validMailRewards(x.rewards) ||
    !MAIL.DAYS.some((d) => d === x.days) ||
    !(x.scope === 'player'
      ? positiveId(x.targetId)
      : (x.scope === 'existing' || x.scope === 'future') && x.targetId === null)
  )
    return null
  return {
    title: x.title.trim(),
    body: x.body.trim(),
    scope: x.scope,
    targetId: x.targetId,
    days: x.days,
    rewards: mailRewards(attachments(x.rewards)),
  } as MailDraft
}
