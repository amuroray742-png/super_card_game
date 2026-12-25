/** 战斗音频的素材路径和选曲规则。来源与许可见 artifacts/audio-credits.md。 */
import { duelField, GATE_SHOWCASE_STAGE, type BattleStageId, type GateSprite, type GateWeapon } from './art.ts'
import { BGM_LOOP, type SFX_SPRITE } from './audio-sprite.ts'

export type SfxName = keyof typeof SFX_SPRITE
export type BgmTrack = keyof typeof BGM_LOOP
export type StrikeSound = 'blade' | 'pole' | 'bow' | 'blunt' | 'magic'

export const SFX_PATH = '/audio/battle-sfx.mp3'
export function bgmPath(track: BgmTrack) {
  return `/audio/bgm-${track}.mp3`
}

/** 竞技场和天梯共用一首，主线章末首领单独一首，其余主线和副本共用一首。 */
export function bgmTrack(stageId?: BattleStageId): BgmTrack {
  if (duelField(stageId)) return 'duel'
  return typeof stageId === 'number' && stageId > 0 && stageId % GATE_SHOWCASE_STAGE === 0 ? 'boss' : 'battle'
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
