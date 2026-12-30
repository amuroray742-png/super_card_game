/** 游戏音频的素材路径、选曲和选音规则。来源与许可见 artifacts/audio-credits.md。 */
import { duelField, GATE_SHOWCASE_STAGE, type BattleStageId, type GateSprite, type GateWeapon } from './art.ts'
import type { BGM_LOOP, GACHA_SPRITE, SFX_SPRITE, UI_SPRITE } from './audio-sprite.ts'
import type { ActionResultMap, GameActionType } from '../systems/actions.ts'

export type SfxName = keyof typeof SFX_SPRITE
export type UiSound = keyof typeof UI_SPRITE
export type GachaSound = keyof typeof GACHA_SPRITE
export type BgmTrack = keyof typeof BGM_LOOP
export type StrikeSound = 'blade' | 'pole' | 'bow' | 'blunt' | 'magic'

export const SFX_PATH = '/audio/battle-sfx.mp3'
export const UI_SFX_PATH = '/audio/ui-sfx.mp3'
export const GACHA_SFX_PATH = '/audio/gacha-sfx.mp3'
export const OPENING_AUDIO = { music: '/audio/opening-v3-music.mp3', sfx: '/audio/opening-v3-sfx.mp3' } as const
export function bgmPath(track: BgmTrack) {
  return `/audio/bgm-${track}.mp3`
}

/** 竞技场和天梯共用一首，主线章末首领单独一首，其余主线和副本共用一首。 */
export function bgmTrack(stageId?: BattleStageId): BgmTrack {
  if (duelField(stageId)) return 'duel'
  return typeof stageId === 'number' && stageId > 0 && stageId % GATE_SHOWCASE_STAGE === 0 ? 'boss' : 'battle'
}

/** 页面背景音乐。招募页单独一首，其余页面共用一首。 */
export function ambientTrack(route: unknown): BgmTrack {
  return route === 'gacha' || route === 'gacha-pool' ? 'gacha' : 'lobby'
}

const actionSounds: Partial<Record<GameActionType, UiSound>> = {
  'hero.feedBooks': 'levelup',
  'hero.upgradeSkill': 'levelup',
  'hero.upgradeStar': 'starup',
  'hero.breakRealm': 'breakthrough',
  'relic.upgrade': 'enhance',
  'relic.upgradeBatch': 'enhance',
  'daily.signIn': 'claim',
  'daily.claimTask': 'claim',
  'mail.claim': 'claim',
  'camp.collect': 'claim',
  'camp.deliver': 'claim',
  'mail.claimAll': 'claimbig',
  'code.redeem': 'claimbig',
  'arena.ladderClaimReturn': 'claimbig',
  'idle.tick': 'claimbig',
}
/** 操作成功后的声音。经验没够升级、挂机还没攒够一次时不出声。 */
export function actionSound<T extends GameActionType>(type: T, result: ActionResultMap[T] | undefined): UiSound | undefined {
  if (type === 'hero.feedBooks' && !(result as ActionResultMap['hero.feedBooks'] | undefined)?.levelsGained) return
  if (type === 'idle.tick' && !(result as ActionResultMap['idle.tick'] | undefined)?.rolls) return
  return actionSounds[type]
}

const weaponSounds: Record<GateWeapon, StrikeSound> = {
  crescent: 'blade',
  thrust: 'pole', lance: 'pole', serpent: 'pole',
  arrow: 'bow', bird: 'bow',
  cleave: 'blunt', pistol: 'blunt', gear: 'blunt',
  arc: 'magic', vial: 'magic', fan: 'magic', music: 'magic', seal: 'magic',
}
/** 按造型实际使用的武器选出手和命中音。没有武器图集的敌人看近战方式，其余按钝击。 */
export function strikeSound(sprite: GateSprite | undefined, weapon?: GateWeapon): StrikeSound {
  const kind = weapon ?? sprite?.melee ?? sprite?.projectile
  return kind ? weaponSounds[kind] : 'blunt'
}
