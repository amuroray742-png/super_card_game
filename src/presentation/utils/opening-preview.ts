/** 《收帆》游戏版时间码（秒），以剪辑后的画面为准。 */
export const OPENING_TITLE = '收帆'
export const OPENING_DURATION_SECONDS = 60
export const PREVIEW_SHOTS = [
  [0, 'ladder'], [2.5, 'sails'], [4.21, 'wring'], [7.54, 'bowl'],
  [11.04, 'canal'], [14.58, 'cart'], [17.08, 'guard'], [21.625, 'rift'],
  [25.04, 'answer'], [26.125, 'winch'], [27, 'clear'], [29.71, 'hero'],
  [34.5, 'armor'], [36.21, 'archer'], [38.54, 'arrow'], [40.125, 'pierce'],
  [43.04, 'flag'], [46.08, 'fire'], [47.21, 'rescue'], [49.5, 'charge'],
  [52.21, 'sweep'], [55.5, 'advance'], [57.97, 'title'],
] as const

export function previewShotAt(time: number) {
  let i = PREVIEW_SHOTS.length - 1
  while (i && time < PREVIEW_SHOTS[i][0]) i--
  return PREVIEW_SHOTS[i][1]
}
